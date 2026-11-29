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
  handleIncomingSharePayload,
  handleIncomingUrl,
  isFileShareUrl,
  type IncomingSharePayload,
} from '../src/data/intent-handler';

export default function RootLayout() {
  const router = useRouter();
  const [dbReady, setDbReady] = useState(false);
  const { theme, loaded, loadSettings } = useSettingsStore();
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

  const processSharePayload = useCallback(
    async (payload: IncomingSharePayload | null) => {
      if (!payload || processingShareRef.current) return;
      processingShareRef.current = true;
      try {
        const note = await handleIncomingSharePayload(getDB(), payload, null);
        if (note) {
          await useFolderStore.getState().refresh();
          router.push(`/note/${note.id}?imported=1`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to open shared file.';
        Alert.alert('Cannot open file', msg);
      } finally {
        processingShareRef.current = false;
      }
    },
    [router],
  );

  const processUrl = useCallback(
    async (url: string | null) => {
      if (!url || !isFileShareUrl(url) || processingShareRef.current) return;
      processingShareRef.current = true;
      try {
        const note = await handleIncomingUrl(getDB(), url, null);
        if (note) {
          await useFolderStore.getState().refresh();
          router.push(`/note/${note.id}?imported=1`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to open shared file.';
        Alert.alert('Cannot open file', msg);
      } finally {
        processingShareRef.current = false;
      }
    },
    [router],
  );

  useEffect(() => {
    if (!dbReady || !loaded) return;

    let active = true;

    const checkPendingNativeOrLink = async () => {
      const nativeShare = await consumeNativePendingShare();
      if (!active) return;
      if (nativeShare) {
        await processSharePayload(nativeShare);
        return;
      }
      const initialUrl = await Linking.getInitialURL();
      if (!active) return;
      if (initialUrl && isFileShareUrl(initialUrl)) {
        await processUrl(initialUrl);
      }
    };

    void checkPendingNativeOrLink();

    const nativeSub =
      Platform.OS === 'android'
        ? DeviceEventEmitter.addListener(
            'MindBoxShareReceived',
            (payload: IncomingSharePayload) => {
              void processSharePayload(payload);
            },
          )
        : null;

    const urlSub = Linking.addEventListener('url', ({ url }) => {
      void processUrl(url);
    });

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Platform.OS === 'android') {
        void consumeNativePendingShare().then((payload) => {
          if (payload) void processSharePayload(payload);
        });
      }
    });

    return () => {
      active = false;
      nativeSub?.remove();
      urlSub.remove();
      appStateSub.remove();
    };
  }, [dbReady, loaded, processSharePayload, processUrl]);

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
        </Stack>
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
