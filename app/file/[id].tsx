import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../src/theme';
import { getDB, useFolderStore } from '../../src/state';
import type { FolderFile } from '../../src/data/types';
import {
  formatFileSize,
  openFileWithExternalApp,
  shareStoredFile,
} from '../../src/data/file-storage';
import {
  ActionMenu,
  ConfirmDialog,
  InputDialog,
  MovePicker,
  NoteNotFound,
  ScreenTransition,
  Toast,
} from '../../src/components';
import { PdfViewer } from '../../src/files/PdfViewer';
import { ImageViewer } from '../../src/files/ImageViewer';
import { DataFileViewer } from '../../src/files/DataFileViewer';
import { OfficeFileCard } from '../../src/files/OfficeFileCard';

export default function FileViewerScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id, imported } = useLocalSearchParams<{ id: string; imported?: string }>();
  const { renameFile, deleteFile, moveItem } = useFolderStore();

  const [file, setFile] = useState<FolderFile | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [folderPath, setFolderPath] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shownImportRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3000);
  }, []);

  const loadFile = useCallback(async () => {
    if (!id) {
      setNotFound(true);
      return;
    }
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
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void loadFile();
      return () => {
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      };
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

  const handleShare = async () => {
    if (!file) return;
    try {
      await shareStoredFile(file);
    } catch (err) {
      Alert.alert(
        'Share failed',
        err instanceof Error ? err.message : 'Unable to share file.',
      );
    }
  };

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
        <View style={[styles.container, { backgroundColor: theme.background }]} />
      </ScreenTransition>
    );
  }

  const extLower = file.extension.toLowerCase();
  const isCsvOrData =
    file.fileKind === 'data' || extLower === '.csv' || extLower === '.tsv';

  const renderContent = () => {
    if (file.fileKind === 'pdf') {
      return <PdfViewer file={file} />;
    }
    if (file.fileKind === 'image') {
      return <ImageViewer file={file} />;
    }
    if (isCsvOrData) {
      return <DataFileViewer file={file} />;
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
        <View
          style={[
            styles.header,
            {
              backgroundColor: theme.panel,
              borderBottomColor: theme.border,
              paddingTop: Math.max(10, insets.top + 6),
            },
          ]}
        >
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.iconBtn}
            accessibilityLabel="Back"
          >
            <Feather name="chevron-left" size={24} color={theme.text} />
          </TouchableOpacity>

          <View style={styles.titleWrap}>
            <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
              {file.name}
            </Text>
            <Text style={[styles.subtitle, { color: theme.muted }]} numberOfLines={1}>
              {`${(file.extension || file.fileKind).replace(/^\./, '').toUpperCase()} · ${formatFileSize(file.sizeBytes)}`}
            </Text>
          </View>

          <TouchableOpacity
            onPress={() => void handleOpenExternal()}
            style={styles.iconBtn}
            accessibilityLabel="Open with external app"
          >
            <Feather name="external-link" size={19} color={theme.text} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => void handleShare()}
            style={styles.iconBtn}
            accessibilityLabel="Share file"
          >
            <Feather name="share-2" size={19} color={theme.text} />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setMenuOpen(true)}
            style={styles.iconBtn}
            accessibilityLabel="More options"
          >
            <Feather name="more-vertical" size={20} color={theme.text} />
          </TouchableOpacity>
        </View>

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
          onSubmit={async (nextName) => {
            await renameFile(file.id, nextName);
            setRenameOpen(false);
            await loadFile();
            showToast('Renamed');
          }}
          onCancel={() => setRenameOpen(false)}
        />

        <MovePicker
          visible={moveOpen}
          itemTitle={file.name}
          excludeIds={[]}
          onSelect={async (targetFolderId) => {
            await moveItem('file', file.id, targetFolderId);
            setMoveOpen(false);
            await loadFile();
            showToast('File moved');
          }}
          onCancel={() => setMoveOpen(false)}
        />

        <ConfirmDialog
          visible={deleteOpen}
          title={`Delete "${file.name}"?`}
          message="This permanently removes this file from MindBox. This cannot be undone."
          onConfirm={async () => {
            await deleteFile(file.id);
            setDeleteOpen(false);
            router.back();
          }}
          onCancel={() => setDeleteOpen(false)}
        />

        <Toast visible={toast !== null} message={toast ?? ''} />
      </View>
    </ScreenTransition>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBtn: {
    minWidth: 42,
    minHeight: 42,
    justifyContent: 'center',
    alignItems: 'center',
  },
  titleWrap: {
    flex: 1,
    paddingHorizontal: 4,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: 12,
    marginTop: 1,
  },
});
