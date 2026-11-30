import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import {
  ActivityIndicator,
  Alert,
  AppState,
  NativeEventEmitter,
  NativeModules,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, darkTheme, getThemeByMode } from '../src/theme';
import { getDB, initializeDB, useFolderStore, useSettingsStore } from '../src/state';
import { cleanupStaleCaches } from '../src/data/file-storage';
import {
  consumeNativePendingShare,
  discardShareBatch,
  handleIncomingShareBatchDetailed,
  isFileShareUrl,
  normalizeShareItems,
  type IncomingSharePayload,
} from '../src/data/intent-handler';
import { MovePicker } from '../src/components';

const EMPTY_EXCLUDE_IDS: string[] = [];

export default function RootLayout() {
  const router = useRouter();
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const { theme, loaded, loadSettings } = useSettingsStore();
  const [pendingShareQueue, setPendingShareQueue] = useState<
    IncomingSharePayload[]
  >([]);
  const processingShareRef = useRef(false);
  const initializingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const initApp = useCallback(async () => {
    if (initializingRef.current) return;
    initializingRef.current = true;
    setDbError(null);
    try {
      await initializeDB();
      await loadSettings();
      if (mountedRef.current) {
        setDbReady(true);
      }
    } catch (err) {
      if (mountedRef.current) {
        setDbError(
          err instanceof Error
            ? err.message
            : 'Unable to initialize local database.',
        );
      }
    } finally {
      initializingRef.current = false;
    }
  }, [loadSettings]);

  useEffect(() => {
    void initApp();
  }, [initApp]);

  useEffect(() => {
    if (!dbReady || !loaded) return;
    void cleanupStaleCaches();
  }, [dbReady, loaded]);

  const queueSharePayload = useCallback(
    (payload: IncomingSharePayload | null): boolean => {
      if (!payload) return false;
      if (payload.error) {
        discardShareBatch(payload);
        Alert.alert('Cannot open file', payload.error);
        return false;
      }
      const items = normalizeShareItems(payload);
      if (items.length === 0) {
        discardShareBatch(payload);
        return false;
      }
      setPendingShareQueue((prev) => [...prev, payload]);
      return true;
    },
    [],
  );

  const activePendingShare = pendingShareQueue[0] ?? null;

  const handleConfirmImportFolder = useCallback(
    async (targetFolderId: string | null) => {
      const payloadToImport = pendingShareQueue[0];
      if (!payloadToImport || processingShareRef.current) return;
      setPendingShareQueue((prev) => prev.slice(1));
      processingShareRef.current = true;
      try {
        const { items: imported, partialErrors } =
          await handleIncomingShareBatchDetailed(
            getDB(),
            payloadToImport,
            targetFolderId,
          );
        if (partialErrors.length > 0) {
          Alert.alert('Some files skipped', partialErrors.join('\n'));
        }
        if (imported.length === 0) return;

        if (useFolderStore.getState().currentFolderId === targetFolderId) {
          await useFolderStore.getState().loadFolder(targetFolderId);
        }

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
    [pendingShareQueue, router],
  );

  useEffect(() => {
    if (!dbReady || !loaded) return;

    let active = true;

    const nativeMod = (NativeModules as Record<string, unknown>)
      .MindBoxShareIntent;
    const nativeSub =
      Platform.OS !== 'web' && nativeMod
        ? new NativeEventEmitter(nativeMod as never).addListener(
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

    const drainNativeShares = async (): Promise<boolean> => {
      let handledAny = false;
      try {
        while (active) {
          const nativeShare = await consumeNativePendingShare();
          if (!active || !nativeShare) break;
          const queued = queueSharePayload(nativeShare);
          if (queued || nativeShare.error) {
            handledAny = true;
          }
        }
      } catch {
        // Ignore transient native share bridge errors
      }
      return handledAny;
    };

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Platform.OS === 'android') {
        void drainNativeShares();
      }
    });

    const checkPendingNativeOrLink = async () => {
      const handledNative = await drainNativeShares();
      if (!active) return;
      try {
        const initialUrl = await Linking.getInitialURL();
        if (!active) return;
        if (!handledNative && initialUrl && isFileShareUrl(initialUrl)) {
          queueSharePayload({ uri: initialUrl });
        }
      } catch {
        // Ignore Linking errors on startup
      }
    };

    void checkPendingNativeOrLink();

    return () => {
      active = false;
      nativeSub?.remove();
      urlSub.remove();
      appStateSub.remove();
    };
  }, [dbReady, loaded, queueSharePayload]);

  if (dbError) {
    return (
      <SafeAreaProvider>
        <View style={styles.loading}>
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>Unable to start MindBox</Text>
            <Text style={styles.errorMessage}>{dbError}</Text>
            <TouchableOpacity
              style={styles.retryBtn}
              onPress={() => void initApp()}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Retry database initialization"
            >
              <Text style={styles.retryText}>Retry</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaProvider>
    );
  }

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
  const pendingItems = normalizeShareItems(activePendingShare);
  const pendingTitle =
    pendingItems.length === 1
      ? `Save "${pendingItems[0].fileName || pendingItems[0].subject || 'shared item'}" to folder...`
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
          visible={activePendingShare !== null && pendingItems.length > 0}
          titleOverride={pendingTitle}
          confirmLabel="Save here"
          excludeIds={EMPTY_EXCLUDE_IDS}
          onSelect={(folderId) => void handleConfirmImportFolder(folderId)}
          onCancel={() => {
            if (activePendingShare) {
              discardShareBatch(activePendingShare);
            }
            setPendingShareQueue((prev) => prev.slice(1));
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
    backgroundColor: darkTheme.background,
    padding: 24,
  },
  errorCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: darkTheme.surface,
    borderColor: darkTheme.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: darkTheme.text,
    marginBottom: 8,
    textAlign: 'center',
  },
  errorMessage: {
    fontSize: 14,
    lineHeight: 20,
    color: darkTheme.muted,
    marginBottom: 18,
    textAlign: 'center',
  },
  retryBtn: {
    minWidth: 120,
    minHeight: 46,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: darkTheme.h2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
  },
});
