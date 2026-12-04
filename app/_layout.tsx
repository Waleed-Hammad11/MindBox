import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Stack, usePathname, useRouter } from 'expo-router';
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
import {
  cleanupStaleCaches,
  reconcileOrphanedStoredFiles,
} from '../src/data/file-storage';
import {
  consumeNativePendingShare,
  discardShareBatch,
  handleIncomingShareBatchDetailed,
  isFileShareUrl,
  normalizeShareItems,
  type IncomingSharePayload,
} from '../src/data/intent-handler';
import { MovePicker } from '../src/components';
import { ErrorBoundary } from '../src/components/ErrorBoundary';

const EMPTY_EXCLUDE_IDS: string[] = [];

export default function RootLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const { theme, loaded, loadSettings } = useSettingsStore();
  const [pendingShareQueue, setPendingShareQueue] = useState<
    IncomingSharePayload[]
  >([]);
  const routerRef = useRef(router);
  const pathnameRef = useRef(pathname);
  const viewQueueRef = useRef<IncomingSharePayload[]>([]);
  const drainingViewRef = useRef(false);
  const importChainRef = useRef<Promise<void>>(Promise.resolve());
  const handledBatchesRef = useRef(new WeakSet<IncomingSharePayload>());
  const initialUrlCheckedRef = useRef(false);
  const initializingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    mountedRef.current = true;
    const viewQueue = viewQueueRef.current;
    return () => {
      mountedRef.current = false;
      while (viewQueue.length > 0) {
        const leftover = viewQueue.shift();
        if (leftover) discardShareBatch(leftover);
      }
    };
  }, []);

  const initApp = useCallback(() => {
    if (initializingRef.current) return;
    initializingRef.current = true;
    initializeDB()
      .then(() => loadSettings())
      .then(() => {
        if (mountedRef.current) {
          setDbError(null);
          setDbReady(true);
        }
      })
      .catch((err: unknown) => {
        if (mountedRef.current) {
          setDbError(
            err instanceof Error
              ? err.message
              : 'Unable to initialize local database.',
          );
        }
      })
      .finally(() => {
        initializingRef.current = false;
      });
  }, [loadSettings]);

  useEffect(() => {
    initApp();
  }, [initApp]);

  useEffect(() => {
    if (!dbReady || !loaded) return;
    void cleanupStaleCaches();
    void (async () => {
      try {
        const db = getDB() as ReturnType<typeof getDB> & {
          getAllFileUris?: () => Promise<string[]>;
        };
        let activeUris: string[];
        if (typeof db.getAllFileUris === 'function') {
          activeUris = await db.getAllFileUris();
        } else {
          const folders = await db.getAllFolders();
          const fileBatches = await Promise.all([
            db.getFiles(null),
            ...folders.map((f) => db.getFiles(f.id)),
          ]);
          activeUris = fileBatches.flat().map((f) => f.localUri);
        }
        await reconcileOrphanedStoredFiles(new Set(activeUris));
      } catch {
        // Non-blocking startup orphan reconciliation
      }
    })();
  }, [dbReady, loaded]);

  const runSerializedImport = useCallback(
    (task: () => Promise<void>): Promise<void> => {
      const next = importChainRef.current.then(task, task);
      importChainRef.current = next.catch(() => {});
      return next;
    },
    [],
  );

  const importSharePayloadToFolder = useCallback(
    async (
      payloadToImport: IncomingSharePayload,
      targetFolderId: string | null,
    ) => {
      if (!mountedRef.current) {
        discardShareBatch(payloadToImport);
        return;
      }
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
            routerRef.current.push(`/note/${single.note.id}?imported=1`);
          } else {
            routerRef.current.push(`/file/${single.file.id}?imported=1`);
          }
        } else if (targetFolderId) {
          const folderRoute = `/folder/${targetFolderId}` as const;
          if (pathnameRef.current !== folderRoute) {
            routerRef.current.push(folderRoute);
          }
        } else if (pathnameRef.current !== '/') {
          routerRef.current.replace('/');
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to save shared file(s).';
        Alert.alert('Import failed', msg);
      }
    },
    [],
  );

  const drainViewQueue = useCallback(async () => {
    if (drainingViewRef.current) return;
    drainingViewRef.current = true;
    try {
      while (viewQueueRef.current.length > 0) {
        const nextViewPayload = viewQueueRef.current.shift()!;
        if (!mountedRef.current) {
          discardShareBatch(nextViewPayload);
          continue;
        }
        await runSerializedImport(async () => {
          const activeFolderId =
            useFolderStore.getState().currentFolderId ?? null;
          await importSharePayloadToFolder(nextViewPayload, activeFolderId);
        });
      }
    } finally {
      drainingViewRef.current = false;
      if (mountedRef.current && viewQueueRef.current.length > 0) {
        void drainViewQueue();
      }
    }
  }, [importSharePayloadToFolder, runSerializedImport]);

  const queueSharePayload = useCallback(
    (payload: IncomingSharePayload | null): boolean => {
      if (!payload) return false;
      if (payload.error) {
        discardShareBatch(payload);
        Alert.alert('Cannot open file', payload.error);
        return false;
      }
      const items = normalizeShareItems(payload);
      if (items.length === 0 || items.every((item) => Boolean(item.error))) {
        const errMessage = items
          .map((item) => item.error)
          .filter((msg): msg is string => Boolean(msg))
          .join('\n');
        discardShareBatch(payload);
        if (errMessage) {
          Alert.alert('Cannot open file', errMessage);
        }
        return false;
      }
      if (payload.action === 'view') {
        viewQueueRef.current.push(payload);
        void drainViewQueue();
        return true;
      }
      setPendingShareQueue((prev) => [...prev, payload]);
      return true;
    },
    [drainViewQueue],
  );

  const activePendingShare = pendingShareQueue[0] ?? null;

  const handleConfirmImportFolder = useCallback(
    async (targetFolderId: string | null) => {
      const payloadToImport = activePendingShare;
      if (
        !payloadToImport ||
        handledBatchesRef.current.has(payloadToImport)
      ) {
        return;
      }
      handledBatchesRef.current.add(payloadToImport);
      setPendingShareQueue((prev) =>
        prev.filter((item) => item !== payloadToImport),
      );
      await runSerializedImport(() =>
        importSharePayloadToFolder(payloadToImport, targetFolderId),
      );
    },
    [activePendingShare, importSharePayloadToFolder, runSerializedImport],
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
        queueSharePayload({ uri: url, action: 'view' });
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
      if (!active || initialUrlCheckedRef.current) return;
      initialUrlCheckedRef.current = true;
      try {
        const initialUrl = await Linking.getInitialURL();
        if (!active) return;
        if (!handledNative && initialUrl && isFileShareUrl(initialUrl)) {
          queueSharePayload({ uri: initialUrl, action: 'view' });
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
              onPress={() => {
                setDbError(null);
                initApp();
              }}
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
        <ErrorBoundary onGoHome={() => router.replace('/')}>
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
            <Stack.Screen name="+not-found" />
          </Stack>
        </ErrorBoundary>

        <MovePicker
          visible={activePendingShare !== null && pendingItems.length > 0}
          titleOverride={pendingTitle}
          confirmLabel="Save here"
          excludeIds={EMPTY_EXCLUDE_IDS}
          onSelect={(folderId) => void handleConfirmImportFolder(folderId)}
          onCancel={() => {
            const payloadToCancel = activePendingShare;
            if (
              !payloadToCancel ||
              handledBatchesRef.current.has(payloadToCancel)
            ) {
              return;
            }
            handledBatchesRef.current.add(payloadToCancel);
            discardShareBatch(payloadToCancel);
            setPendingShareQueue((prev) =>
              prev.filter((item) => item !== payloadToCancel),
            );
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
