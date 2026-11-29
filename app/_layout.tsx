import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import {
  ActivityIndicator,
  Alert,
  AppState,
  DeviceEventEmitter,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, darkTheme, getThemeByMode } from '../src/theme';
import { getDB, initializeDB, useFolderStore, useSettingsStore } from '../src/state';
import {
  consumeNativePendingShare,
  discardShareBatch,
  handleIncomingShareBatch,
  isFileShareUrl,
  normalizeShareItems,
  type IncomingSharePayload,
} from '../src/data/intent-handler';
import { MovePicker } from '../src/components';

export default function RootLayout() {
  const router = useRouter();
  const [dbReady, setDbReady] = useState(false);
  const { theme, loaded, loadSettings } = useSettingsStore();
  const [pendingShare, setPendingShare] = useState<IncomingSharePayload | null>(
    null,
  );
  const processingShareRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    async function init() {
      await initializeDB();
      await loadSettings();
      if (mounted) setDbReady(true);
    }
    void init();
    return () => {
      mounted = false;
    };
  }, [loadSettings]);

  const queueSharePayload = useCallback((payload: IncomingSharePayload | null) => {
    if (!payload) return;
    if (payload.error) {
      Alert.alert('Cannot open file', payload.error);
      return;
    }
    const items = normalizeShareItems(payload);
    if (items.length === 0) return;
    setPendingShare(payload);
  }, []);

  const handleConfirmImportFolder = useCallback(
    async (targetFolderId: string | null) => {
      if (!pendingShare || processingShareRef.current) return;
      const payloadToImport = pendingShare;
      setPendingShare(null);
      processingShareRef.current = true;
      try {
        const imported = await handleIncomingShareBatch(
          getDB(),
          payloadToImport,
          targetFolderId,
        );
        if (imported.length === 0) return;

        await useFolderStore.getState().loadFolder(targetFolderId);

        if (imported.length === 1) {
          const single = imported[0];
          if (single.kind === 'note') {
            router.push(`/note/${single.note.id}?imported=1`);
          } else {
            router.push(`/file/${single.file.id}?imported=1`);
          }
        } else if (targetFolderId) {
          router.push(`/folder/${targetFolderId}`);
        } else {
          router.replace('/');
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to save shared file(s).';
        Alert.alert('Import failed', msg);
      } finally {
        processingShareRef.current = false;
      }
    },
    [pendingShare, router],
  );

  useEffect(() => {
    if (!dbReady || !loaded) return;

    let active = true;

    const checkPendingNativeOrLink = async () => {
      const nativeShare = await consumeNativePendingShare();
      if (!active) return;
      if (nativeShare) {
        queueSharePayload(nativeShare);
        return;
      }
      const initialUrl = await Linking.getInitialURL();
      if (!active) return;
      if (initialUrl && isFileShareUrl(initialUrl)) {
        queueSharePayload({ uri: initialUrl });
      }
    };

    void checkPendingNativeOrLink();

    const nativeSub =
      Platform.OS === 'android'
        ? DeviceEventEmitter.addListener(
            'MindBoxShareReceived',
            (payload: IncomingSharePayload) => {
              queueSharePayload(payload);
            },
          )
        : null;

    const urlSub = Linking.addEventListener('url', ({ url }) => {
      if (isFileShareUrl(url)) {
        queueSharePayload({ uri: url });
      }
    });

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Platform.OS === 'android') {
        void consumeNativePendingShare().then((payload) => {
          if (payload) queueSharePayload(payload);
        });
      }
    });

    return () => {
      active = false;
      nativeSub?.remove();
      urlSub.remove();
      appStateSub.remove();
    };
  }, [dbReady, loaded, queueSharePayload]);

  if (!dbReady || !loaded) {
    return (
      <SafeAreaProvider>
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={darkTheme.h2} />
        </View>
      </SafeAreaProvider>
    );
  }

  const activeTheme = getThemeByMode(theme);
  const pendingItems = normalizeShareItems(pendingShare);
  const pendingTitle =
    pendingItems.length === 1
      ? `Save "${pendingItems[0].fileName || 'shared item'}" to folder...`
      : `Save ${pendingItems.length} shared files to folder...`;

  return (
    <SafeAreaProvider>
      <ThemeProvider mode={theme}>
        <StatusBar style={activeTheme.isDark ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: activeTheme.background },
            animation: 'ios_from_right',
            animationDuration: 260,
            gestureEnabled: true,
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="folder/[id]" />
          <Stack.Screen name="search" options={{ presentation: 'modal' }} />
          <Stack.Screen name="note/[id]/index" />
          <Stack.Screen name="note/[id]/edit" />
          <Stack.Screen name="file/[id]" />
        </Stack>

        <MovePicker
          visible={pendingShare !== null && pendingItems.length > 0}
          titleOverride={pendingTitle}
          confirmLabel="Save here"
          excludeIds={[]}
          onSelect={(folderId) => void handleConfirmImportFolder(folderId)}
          onCancel={() => {
            discardShareBatch(pendingShare);
            setPendingShare(null);
          }}
        />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#1e1e1e',
  },
});
