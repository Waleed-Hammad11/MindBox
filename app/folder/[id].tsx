import React, { useMemo, useState } from 'react';
import { Alert, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../src/theme';
import { useFolderStore, getDB } from '../../src/state';
import {
  FolderBrowser,
  ActionMenu,
  InputDialog,
  ConfirmDialog,
  MovePicker,
  ScreenTransition,
} from '../../src/components';

const EMPTY_EXCLUDE_IDS: string[] = [];

export default function FolderScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { breadcrumb, renameFolder, deleteFolder, moveItem } = useFolderStore();

  const currentFolder =
    breadcrumb.length > 0 ? breadcrumb[breadcrumb.length - 1] : null;
  const currentFolderId = currentFolder?.id ?? null;

  const moveExcludeIds = useMemo(
    () => (currentFolderId ? [currentFolderId] : EMPTY_EXCLUDE_IDS),
    [currentFolderId],
  );

  const [menuOpen, setMenuOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [deleteInfo, setDeleteInfo] = useState<string | null>(null);

  const handleOpenDeleteCurrent = async () => {
    if (!currentFolder) return;
    try {
      const db = getDB();
      const subIds = await db.getSubfolderIds(currentFolder.id);
      const allFolderIds = [currentFolder.id, ...subIds];
      const [notesArrays, filesArrays] = await Promise.all([
        Promise.all(allFolderIds.map((fid) => db.getNoteSummaries(fid))),
        Promise.all(allFolderIds.map((fid) => db.getFiles(fid))),
      ]);
      const allNotes = notesArrays.flat();
      const allFiles = filesArrays.flat();
      const highlightsArrays = await Promise.all(
        allNotes.map((n) => db.getHighlights(n.id)),
      );
      const totalHighlights = highlightsArrays.reduce(
        (sum, list) => sum + list.length,
        0,
      );

      const parts: string[] = [];
      if (subIds.length > 0) {
        parts.push(`${subIds.length} subfolder${subIds.length === 1 ? '' : 's'}`);
      }
      if (allNotes.length > 0) {
        parts.push(`${allNotes.length} note${allNotes.length === 1 ? '' : 's'}`);
      }
      if (allFiles.length > 0) {
        parts.push(`${allFiles.length} file${allFiles.length === 1 ? '' : 's'}`);
      }
      if (totalHighlights > 0) {
        parts.push(
          `${totalHighlights} highlight${totalHighlights === 1 ? '' : 's'}`,
        );
      }

      setDeleteInfo(
        parts.length > 0
          ? `This permanently deletes ${parts.join(', ')}. This cannot be undone.`
          : 'This folder is empty. This cannot be undone.',
      );
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'Unable to inspect folder contents.',
      );
    }
  };

  return (
    <ScreenTransition direction="horizontal" style={{ backgroundColor: theme.background }}>
      <View style={[styles.container, { backgroundColor: theme.background }]}>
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

        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {currentFolder?.name ?? 'Folder'}
        </Text>

        <TouchableOpacity
          onPress={() => router.push('/search')}
          style={styles.iconBtn}
          accessibilityLabel="Search notes"
        >
          <Feather name="search" size={20} color={theme.text} />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setMenuOpen(true)}
          style={styles.iconBtn}
          accessibilityLabel="Folder options"
        >
          <Feather name="more-vertical" size={20} color={theme.text} />
        </TouchableOpacity>
      </View>

      <FolderBrowser
        folderId={id ?? null}
        showBreadcrumb
        showSectionCounts
      />

      {currentFolder ? (
        <>
          <ActionMenu
            visible={menuOpen}
            title={currentFolder.name}
            onClose={() => setMenuOpen(false)}
            items={[
              {
                label: 'Rename folder',
                icon: 'edit-2',
                onPress: () => setRenameOpen(true),
              },
              {
                label: 'Move to folder',
                icon: 'folder',
                onPress: () => setMoveOpen(true),
              },
              {
                label: 'Delete folder',
                icon: 'trash-2',
                destructive: true,
                onPress: () => void handleOpenDeleteCurrent(),
              },
            ]}
          />

          <InputDialog
            visible={renameOpen}
            title="Rename folder"
            initialValue={currentFolder.name}
            submitLabel="Save"
            onSubmit={async (name) => {
              try {
                await renameFolder(currentFolder.id, name);
                setRenameOpen(false);
              } catch (err) {
                Alert.alert(
                  'Rename failed',
                  err instanceof Error ? err.message : 'Unable to rename folder.',
                );
              }
            }}
            onCancel={() => setRenameOpen(false)}
          />

          <MovePicker
            visible={moveOpen}
            itemTitle={currentFolder.name}
            excludeIds={moveExcludeIds}
            onSelect={async (targetId) => {
              try {
                await moveItem('folder', currentFolder.id, targetId);
                setMoveOpen(false);
              } catch (err) {
                Alert.alert(
                  'Move failed',
                  err instanceof Error ? err.message : 'Unable to move folder.',
                );
              }
            }}
            onCancel={() => setMoveOpen(false)}
          />

          <ConfirmDialog
            visible={deleteInfo !== null}
            title={`Delete "${currentFolder.name}"?`}
            message={deleteInfo ?? ''}
            onConfirm={async () => {
              try {
                const parentId = currentFolder.parentId;
                await deleteFolder(currentFolder.id);
                setDeleteInfo(null);
                if (parentId) {
                  router.replace(`/folder/${parentId}`);
                } else {
                  router.replace('/');
                }
              } catch (err) {
                setDeleteInfo(null);
                Alert.alert(
                  'Delete failed',
                  err instanceof Error ? err.message : 'Unable to delete folder.',
                );
              }
            }}
            onCancel={() => setDeleteInfo(null)}
          />
        </>
      ) : null}
      </View>
    </ScreenTransition>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    marginHorizontal: 4,
  },
});
