import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../src/theme';
import { getDB, useFolderStore } from '../../src/state';
import type { FolderFile } from '../../src/data/types';
import {
  formatFileSize,
  openFileWithExternalApp,
} from '../../src/data/file-storage';
import { useToast } from '../../src/hooks/useToast';
import { useAutoHideHeader } from '../../src/hooks/useAutoHideHeader';
import {
  ActionMenu,
  CollapsibleHeader,
  ConfirmDialog,
  InputDialog,
  MovePicker,
  NoteNotFound,
  ScreenTransition,
  ShareSheet,
  Toast,
} from '../../src/components';
import { PdfViewer } from '../../src/files/PdfViewer';
import { ImageViewer } from '../../src/files/ImageViewer';
import { DataFileViewer } from '../../src/files/DataFileViewer';
import { OfficeFileCard } from '../../src/files/OfficeFileCard';
import { PptxViewer } from '../../src/files/PptxViewer';
import { WordViewer } from '../../src/files/WordViewer';
import { XlsxViewer } from '../../src/files/XlsxViewer';

const EMPTY_EXCLUDE_IDS: string[] = [];

export default function FileViewerScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id, imported } = useLocalSearchParams<{ id: string; imported?: string }>();
  const { renameFile, deleteFile, moveItem } = useFolderStore();
  const { toast, showToast } = useToast();

  const [file, setFile] = useState<FolderFile | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [folderPath, setFolderPath] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const { isLandscape, headerHidden, onScrollY } = useAutoHideHeader({
    hasOpenOverlay: menuOpen || renameOpen || moveOpen || deleteOpen || shareOpen,
  });

  const shownImportRef = useRef(false);
  const busyRef = useRef(false);

  const handleGoBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  }, [router]);

  const loadFile = useCallback(async () => {
    if (!id) {
      setLoadError(null);
      setNotFound(true);
      return;
    }
    setLoadError(null);
    try {
      const db = getDB();
      const found = await db.getFile(id);
      if (!found) {
        setFile(null);
        setNotFound(true);
        return;
      }
      setNotFound(false);
      setFile(found);
      if (found.folderId) {
        const path = await db.getFolderPath(found.folderId);
        setFolderPath(path.map((f) => f.name).join(' › '));
      } else {
        setFolderPath('');
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load file.');
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void loadFile();
    }, [loadFile]),
  );

  useEffect(() => {
    if (!file || imported !== '1' || shownImportRef.current) return;
    shownImportRef.current = true;
    showToast(`Imported "${file.name}"`);
  }, [file, imported, showToast]);

  const handleOpenExternal = async () => {
    if (!file) return;
    try {
      await openFileWithExternalApp(file);
    } catch (err) {
      Alert.alert(
        'Cannot open file',
        err instanceof Error ? err.message : 'No compatible app found.',
      );
    }
  };

  const handleShare = () => {
    if (!file) return;
    setShareOpen(true);
  };

  const handleRenameSubmit = async (nextName: string) => {
    if (!file || busyRef.current) return;
    busyRef.current = true;
    try {
      await renameFile(file.id, nextName);
      setRenameOpen(false);
      await loadFile();
      showToast('Renamed');
    } catch (err) {
      Alert.alert(
        'Rename failed',
        err instanceof Error ? err.message : 'Unable to rename file.',
      );
    } finally {
      busyRef.current = false;
    }
  };

  const handleMoveSelect = async (targetFolderId: string | null) => {
    if (!file || busyRef.current) return;
    busyRef.current = true;
    try {
      await moveItem('file', file.id, targetFolderId);
      setMoveOpen(false);
      await loadFile();
      showToast('File moved');
    } catch (err) {
      Alert.alert(
        'Move failed',
        err instanceof Error ? err.message : 'Unable to move file.',
      );
    } finally {
      busyRef.current = false;
    }
  };

  const handleDeleteConfirm = async () => {
    if (!file || busyRef.current) return;
    busyRef.current = true;
    try {
      await deleteFile(file.id);
      setDeleteOpen(false);
      handleGoBack();
    } catch (err) {
      Alert.alert(
        'Delete failed',
        err instanceof Error ? err.message : 'Unable to delete file.',
      );
    } finally {
      busyRef.current = false;
    }
  };

  if (loadError) {
    return (
      <ScreenTransition direction="horizontal" style={{ backgroundColor: theme.background }}>
        <View
          style={[
            styles.stateCenter,
            {
              backgroundColor: theme.background,
              paddingTop: Math.max(24, insets.top),
              paddingBottom: Math.max(24, insets.bottom),
              paddingLeft: Math.max(24, insets.left),
              paddingRight: Math.max(24, insets.right),
            },
          ]}
        >
          <Feather name="alert-circle" size={38} color={theme.danger} />
          <Text style={[styles.stateTitle, { color: theme.text }]}>
            Could not open file
          </Text>
          <Text style={[styles.stateMsg, { color: theme.muted }]}>{loadError}</Text>
          <View style={styles.stateActions}>
            <TouchableOpacity
              onPress={handleGoBack}
              style={[
                styles.stateBtn,
                { backgroundColor: theme.panel2, borderColor: theme.border, borderWidth: 1 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Text style={[styles.stateBtnText, { color: theme.text }]}>Back</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => void loadFile()}
              style={[styles.stateBtn, { backgroundColor: theme.accent }]}
              accessibilityRole="button"
              accessibilityLabel="Retry loading file"
            >
              <Text style={[styles.stateBtnText, { color: theme.onAccent }]}>Retry</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScreenTransition>
    );
  }

  if (notFound) {
    return (
      <ScreenTransition direction="horizontal" style={{ backgroundColor: theme.background }}>
        <NoteNotFound onBackHome={() => router.replace('/')} />
      </ScreenTransition>
    );
  }

  if (!file) {
    return (
      <ScreenTransition direction="horizontal" style={{ backgroundColor: theme.background }}>
        <View style={[styles.stateCenter, { backgroundColor: theme.background }]}>
          <ActivityIndicator size="large" color={theme.h2} />
        </View>
      </ScreenTransition>
    );
  }

  const extLower = file.extension.toLowerCase();
  const isCsvOrData =
    file.fileKind === 'data' || extLower === '.csv' || extLower === '.tsv';

  const renderContent = () => {
    if (file.fileKind === 'pdf') {
      return <PdfViewer file={file} onScrollY={onScrollY} />;
    }
    if (file.fileKind === 'image') {
      return <ImageViewer file={file} />;
    }
    if (isCsvOrData) {
      return <DataFileViewer file={file} onScrollY={onScrollY} />;
    }
    if (file.fileKind === 'powerpoint') {
      return <PptxViewer file={file} onScrollY={onScrollY} />;
    }
    if (file.fileKind === 'word') {
      return <WordViewer file={file} onScrollY={onScrollY} />;
    }
    if (file.fileKind === 'excel') {
      return <XlsxViewer file={file} onScrollY={onScrollY} />;
    }
    return (
      <OfficeFileCard
        file={file}
        folderPath={folderPath}
        onOpenExternal={() => void handleOpenExternal()}
        onShare={() => void handleShare()}
        onMove={() => setMoveOpen(true)}
      />
    );
  };

  return (
    <ScreenTransition direction="horizontal" style={{ backgroundColor: theme.background }}>
      <View
        style={[
          styles.container,
          { backgroundColor: theme.background, paddingBottom: insets.bottom },
        ]}
      >
        <CollapsibleHeader hidden={headerHidden}>
          <View
            style={[
              styles.header,
              isLandscape && styles.headerCompact,
              {
                backgroundColor: theme.panel,
                borderBottomColor: theme.border,
                paddingTop: isLandscape
                  ? Math.max(4, insets.top + 2)
                  : Math.max(8, insets.top + 4),
                paddingLeft: Math.max(6, insets.left),
                paddingRight: Math.max(6, insets.right),
              },
            ]}
          >
            <TouchableOpacity
              onPress={handleGoBack}
              style={[styles.iconBtn, isLandscape && styles.iconBtnCompact]}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Feather
                name="chevron-left"
                size={isLandscape ? 21 : 24}
                color={theme.text}
              />
            </TouchableOpacity>

            <View style={styles.titleWrap}>
              <Text
                style={[styles.title, isLandscape && styles.titleCompact, { color: theme.text }]}
                numberOfLines={1}
              >
                {file.name}
              </Text>
              <Text style={[styles.subtitle, { color: theme.muted }]} numberOfLines={1}>
                {`${(file.extension || file.fileKind).replace(/^\./, '').toUpperCase()} · ${formatFileSize(file.sizeBytes)}`}
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => void handleOpenExternal()}
              style={[styles.iconBtn, isLandscape && styles.iconBtnCompact]}
              accessibilityRole="button"
              accessibilityLabel="Open with external app"
            >
              <Feather name="external-link" size={19} color={theme.text} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => void handleShare()}
              style={[styles.iconBtn, isLandscape && styles.iconBtnCompact]}
              accessibilityRole="button"
              accessibilityLabel="Share file"
            >
              <Feather name="share-2" size={19} color={theme.text} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setMenuOpen(true)}
              style={[styles.iconBtn, isLandscape && styles.iconBtnCompact]}
              accessibilityRole="button"
              accessibilityLabel="More options"
            >
              <Feather name="more-vertical" size={20} color={theme.text} />
            </TouchableOpacity>
          </View>
        </CollapsibleHeader>

        {renderContent()}

        <ActionMenu
          visible={menuOpen}
          title={file.name}
          onClose={() => setMenuOpen(false)}
          items={[
            {
              label: 'Open with app',
              icon: 'external-link',
              onPress: () => void handleOpenExternal(),
            },
            {
              label: 'Share',
              icon: 'share-2',
              onPress: () => void handleShare(),
            },
            {
              label: 'Rename',
              icon: 'edit-2',
              onPress: () => setRenameOpen(true),
            },
            {
              label: 'Move to folder',
              icon: 'folder',
              onPress: () => setMoveOpen(true),
            },
            {
              label: 'Delete',
              icon: 'trash-2',
              destructive: true,
              onPress: () => setDeleteOpen(true),
            },
          ]}
        />

        <InputDialog
          visible={renameOpen}
          title="Rename file"
          initialValue={file.name}
          submitLabel="Save"
          onSubmit={(nextName) => void handleRenameSubmit(nextName)}
          onCancel={() => setRenameOpen(false)}
        />

        <MovePicker
          visible={moveOpen}
          itemTitle={file.name}
          excludeIds={EMPTY_EXCLUDE_IDS}
          onSelect={(targetFolderId) => void handleMoveSelect(targetFolderId)}
          onCancel={() => setMoveOpen(false)}
        />

        <ConfirmDialog
          visible={deleteOpen}
          title={`Delete "${file.name}"?`}
          message="This permanently removes this file from MindBox. This cannot be undone."
          onConfirm={() => void handleDeleteConfirm()}
          onCancel={() => setDeleteOpen(false)}
        />

        <ShareSheet
          visible={shareOpen}
          payload={{ kind: 'file', file }}
          onClose={() => setShareOpen(false)}
          onFeedback={(msg, tone) => showToast(msg, { tone: tone ?? 'success' })}
        />

        <Toast
          visible={toast !== null}
          message={toast?.message ?? ''}
          tone={toast?.tone ?? 'success'}
        />
      </View>
    </ScreenTransition>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  stateCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 10,
  },
  stateTitle: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  stateMsg: {
    fontSize: 13.5,
    textAlign: 'center',
    maxWidth: 320,
    marginBottom: 6,
  },
  stateActions: {
    flexDirection: 'row',
    gap: 10,
  },
  stateBtn: {
    minWidth: 96,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stateBtnText: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerCompact: {
    paddingBottom: 5,
  },
  iconBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconBtnCompact: {
    minWidth: 38,
    minHeight: 36,
  },
  titleWrap: {
    flex: 1,
    paddingHorizontal: 4,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  titleCompact: {
    fontSize: 14.5,
  },
  subtitle: {
    fontSize: 12,
    marginTop: 1,
  },
});
