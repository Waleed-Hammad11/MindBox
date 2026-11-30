import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, View, StyleSheet } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../theme';
import { useFolderStore, getDB } from '../state';
import { Folder, FolderFile, Note } from '../data/types';
import { pickAndImportFiles } from '../data/file-import';
import { openFileWithExternalApp, shareStoredFile } from '../data/file-storage';
import { loadSampleData } from '../data/sample-data';
import { ItemList } from './ItemList';
import { FAB } from './FAB';
import { Breadcrumb } from './Breadcrumb';
import { InputDialog } from './InputDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { ActionMenu, type ActionMenuItem } from './ActionMenu';
import { MovePicker } from './MovePicker';
import { Toast } from './Toast';

type DialogState =
  | { type: 'none' }
  | { type: 'newFolder' }
  | { type: 'newNote'; format: 'markdown' | 'html' }
  | { type: 'rename'; item: Folder | Note | FolderFile; kind: 'folder' | 'note' | 'file' }
  | { type: 'deleteFolder'; folder: Folder; message: string }
  | { type: 'deleteNote'; note: Note }
  | { type: 'deleteFile'; file: FolderFile }
  | { type: 'move'; id: string; title: string; kind: 'folder' | 'note' | 'file' }
  | { type: 'menu'; item: Folder | Note | FolderFile; kind: 'folder' | 'note' | 'file' };

interface FolderBrowserProps {
  folderId: string | null;
  showBreadcrumb?: boolean;
  showSectionCounts?: boolean;
  listHeaderElement?: React.ReactElement | null;
  onBreadcrumbLoaded?: (breadcrumb: Folder[]) => void;
}

export function FolderBrowser({
  folderId,
  showBreadcrumb = false,
  showSectionCounts = false,
  listHeaderElement = null,
  onBreadcrumbLoaded,
}: FolderBrowserProps) {
  const theme = useTheme();
  const router = useRouter();
  const {
    folders,
    notes,
    files,
    folderCounts,
    breadcrumb,
    loading,
    loadFolder,
    createFolder,
    createNote,
    renameFolder,
    renameNote,
    renameFile,
    deleteFolder,
    deleteNote,
    deleteFile,
    moveItem,
  } = useFolderStore();

  const [dialog, setDialog] = useState<DialogState>({ type: 'none' });
  const [toast, setToast] = useState<{
    message: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = useCallback(
    (message: string, actionLabel?: string, onAction?: () => void) => {
      setToast({ message, actionLabel, onAction });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setToast(null), 4000);
    },
    [],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadFolder(folderId).then(() => {
        if (active && onBreadcrumbLoaded) {
          onBreadcrumbLoaded(useFolderStore.getState().breadcrumb);
        }
      });
      return () => {
        active = false;
      };
    }, [folderId, loadFolder, onBreadcrumbLoaded]),
  );

  const close = () => setDialog({ type: 'none' });

  const openDeleteFolderDialog = async (folder: Folder) => {
    const db = getDB();
    const subIds = await db.getSubfolderIds(folder.id);
    const allFolderIds = [folder.id, ...subIds];

    const [notesArrays, filesArrays] = await Promise.all([
      Promise.all(allFolderIds.map((fid) => db.getNoteSummaries(fid))),
      Promise.all(allFolderIds.map((fid) => db.getFiles(fid))),
    ]);
    const allNotes = notesArrays.flat();
    const allFiles = filesArrays.flat();
    const highlightsArrays = await Promise.all(
      allNotes.map((n) => db.getHighlights(n.id)),
    );

    const totalSubfolders = subIds.length;
    const totalNotes = allNotes.length;
    const totalFiles = allFiles.length;
    const totalHighlights = highlightsArrays.reduce(
      (sum, list) => sum + list.length,
      0,
    );

    const parts: string[] = [];
    if (totalSubfolders > 0) {
      parts.push(`${totalSubfolders} subfolder${totalSubfolders === 1 ? '' : 's'}`);
    }
    if (totalNotes > 0) {
      parts.push(`${totalNotes} note${totalNotes === 1 ? '' : 's'}`);
    }
    if (totalFiles > 0) {
      parts.push(`${totalFiles} file${totalFiles === 1 ? '' : 's'}`);
    }
    if (totalHighlights > 0) {
      parts.push(`${totalHighlights} highlight${totalHighlights === 1 ? '' : 's'}`);
    }

    const message =
      parts.length > 0
        ? `This permanently deletes ${parts.join(', ')}. This cannot be undone.`
        : 'This folder is empty. This cannot be undone.';

    setDialog({ type: 'deleteFolder', folder, message });
  };

  const handleLoadSampleData = async () => {
    const db = getDB();
    await loadSampleData(db);
    await loadFolder(folderId);
  };

  const handleImportFiles = async () => {
    try {
      const db = getDB();
      const result = await pickAndImportFiles(db, folderId);
      if (result.canceled) return;

      await loadFolder(folderId);

      if (result.items.length === 1) {
        const single = result.items[0];
        const targetRoute =
          single.kind === 'note'
            ? `/note/${single.note.id}`
            : `/file/${single.file.id}`;
        const prefix = single.isLarge ? 'Imported large file' : 'Imported';
        showToast(`${prefix}: ${single.fileName}`, 'Open', () => {
          setToast(null);
          router.push(targetRoute);
        });
      } else {
        showToast(`Imported ${result.items.length} study files`);
      }

      if (result.errors.length > 0) {
        Alert.alert('Some files skipped', result.errors.join('\n'));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to import files.';
      Alert.alert('Import failed', msg);
    }
  };

  const handleBreadcrumbNav = (targetId: string | null) => {
    if (targetId === null) {
      router.push('/');
    } else {
      router.push(`/folder/${targetId}`);
    }
  };

  const getItemTitle = (
    item: Folder | Note | FolderFile,
    kind: 'folder' | 'note' | 'file',
  ): string => {
    if (kind === 'folder') return (item as Folder).name;
    if (kind === 'note') return (item as Note).title;
    return (item as FolderFile).name;
  };

  const menuTitle =
    dialog.type === 'menu' ? getItemTitle(dialog.item, dialog.kind) : '';

  const buildMenuItems = (): ActionMenuItem[] => {
    if (dialog.type !== 'menu') return [];
    const { item, kind } = dialog;

    const baseItems: ActionMenuItem[] = [
      {
        label: 'Rename',
        icon: 'edit-2',
        onPress: () => setDialog({ type: 'rename', item, kind }),
      },
      {
        label: 'Move to folder',
        icon: 'folder',
        onPress: () =>
          setDialog({
            type: 'move',
            id: item.id,
            title: getItemTitle(item, kind),
            kind,
          }),
      },
      {
        label: 'Delete',
        icon: 'trash-2',
        destructive: true,
        onPress: () => {
          if (kind === 'folder') {
            void openDeleteFolderDialog(item as Folder);
          } else if (kind === 'note') {
            setDialog({ type: 'deleteNote', note: item as Note });
          } else {
            setDialog({ type: 'deleteFile', file: item as FolderFile });
          }
        },
      },
    ];

    if (kind === 'file') {
      const fileItem = item as FolderFile;
      return [
        {
          label: 'Open',
          icon: 'eye',
          onPress: () => {
            close();
            router.push(`/file/${fileItem.id}`);
          },
        },
        {
          label: 'Open with app',
          icon: 'external-link',
          onPress: () => {
            close();
            void openFileWithExternalApp(fileItem).catch((err) => {
              Alert.alert(
                'Cannot open file',
                err instanceof Error ? err.message : 'No compatible app found.',
              );
            });
          },
        },
        {
          label: 'Share',
          icon: 'share-2',
          onPress: () => {
            close();
            void shareStoredFile(fileItem).catch((err) => {
              Alert.alert(
                'Share failed',
                err instanceof Error ? err.message : 'Unable to share file.',
              );
            });
          },
        },
        ...baseItems,
      ];
    }

    return baseItems;
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {showBreadcrumb ? (
        <Breadcrumb path={breadcrumb} onNavigate={handleBreadcrumbNav} />
      ) : null}

      <ItemList
        folders={folders}
        notes={notes}
        files={files}
        folderCounts={folderCounts}
        showSectionCounts={showSectionCounts}
        headerElement={listHeaderElement}
        onFolderPress={(folder) => router.push(`/folder/${folder.id}`)}
        onNotePress={(note) => router.push(`/note/${note.id}`)}
        onFilePress={(file) => router.push(`/file/${file.id}`)}
        onFolderLongPress={(folder) =>
          setDialog({ type: 'menu', item: folder, kind: 'folder' })
        }
        onNoteLongPress={(note) =>
          setDialog({ type: 'menu', item: note, kind: 'note' })
        }
        onFileLongPress={(file) =>
          setDialog({ type: 'menu', item: file, kind: 'file' })
        }
        refreshing={loading}
        onRefresh={() => {
          void loadFolder(folderId);
        }}
        emptyTitle={
          folderId === null ? 'Your workspace is empty' : 'This folder is empty'
        }
        emptySubtitle={
          folderId === null
            ? 'Create a note, folder, or import PDFs, images & study files.'
            : 'Add a subfolder, note, or import study files using the + button.'
        }
        emptyPrimaryLabel="New note"
        onEmptyPrimaryAction={() =>
          setDialog({ type: 'newNote', format: 'markdown' })
        }
        emptySecondaryLabel={
          folderId === null ? 'Load sample notes' : 'Import study files'
        }
        onEmptySecondaryAction={
          folderId === null
            ? () => void handleLoadSampleData()
            : () => void handleImportFiles()
        }
      />

      <FAB
        onNewFolder={() => setDialog({ type: 'newFolder' })}
        onNewMarkdownNote={() => setDialog({ type: 'newNote', format: 'markdown' })}
        onNewHtmlNote={() => setDialog({ type: 'newNote', format: 'html' })}
        onImportFile={() => void handleImportFiles()}
      />

      <InputDialog
        visible={dialog.type === 'newFolder'}
        title="New Folder"
        placeholder="Folder name"
        submitLabel="Create"
        onSubmit={async (name) => {
          await createFolder(name);
          close();
        }}
        onCancel={close}
      />

      <InputDialog
        visible={dialog.type === 'newNote'}
        title={
          dialog.type === 'newNote'
            ? `New ${dialog.format === 'html' ? 'HTML' : 'Markdown'} Note`
            : ''
        }
        placeholder="Note title"
        submitLabel="Create"
        onSubmit={async (title) => {
          if (dialog.type === 'newNote') {
            const created = await createNote(title, dialog.format);
            close();
            router.push(`/note/${created.id}/edit`);
          }
        }}
        onCancel={close}
      />

      <InputDialog
        visible={dialog.type === 'rename'}
        title={dialog.type === 'rename' ? `Rename ${dialog.kind}` : ''}
        initialValue={
          dialog.type === 'rename' ? getItemTitle(dialog.item, dialog.kind) : ''
        }
        submitLabel="Save"
        onSubmit={async (value) => {
          if (dialog.type === 'rename') {
            if (dialog.kind === 'folder') {
              await renameFolder(dialog.item.id, value);
            } else if (dialog.kind === 'note') {
              await renameNote(dialog.item.id, value);
            } else {
              await renameFile(dialog.item.id, value);
            }
          }
          close();
        }}
        onCancel={close}
      />

      <ConfirmDialog
        visible={dialog.type === 'deleteFolder'}
        title={
          dialog.type === 'deleteFolder' ? `Delete "${dialog.folder.name}"?` : ''
        }
        message={dialog.type === 'deleteFolder' ? dialog.message : ''}
        onConfirm={async () => {
          if (dialog.type === 'deleteFolder') {
            await deleteFolder(dialog.folder.id);
          }
          close();
        }}
        onCancel={close}
      />

      <ConfirmDialog
        visible={dialog.type === 'deleteNote'}
        title={dialog.type === 'deleteNote' ? `Delete "${dialog.note.title}"?` : ''}
        message="This permanently deletes this note and its highlights. This cannot be undone."
        onConfirm={async () => {
          if (dialog.type === 'deleteNote') {
            await deleteNote(dialog.note.id);
          }
          close();
        }}
        onCancel={close}
      />

      <ConfirmDialog
        visible={dialog.type === 'deleteFile'}
        title={dialog.type === 'deleteFile' ? `Delete "${dialog.file.name}"?` : ''}
        message="This permanently removes this file from MindBox. This cannot be undone."
        onConfirm={async () => {
          if (dialog.type === 'deleteFile') {
            await deleteFile(dialog.file.id);
          }
          close();
        }}
        onCancel={close}
      />

      <ActionMenu
        visible={dialog.type === 'menu'}
        title={menuTitle}
        onClose={close}
        items={buildMenuItems()}
      />

      <MovePicker
        visible={dialog.type === 'move'}
        itemTitle={dialog.type === 'move' ? dialog.title : undefined}
        excludeIds={
          dialog.type === 'move' && dialog.kind === 'folder' ? [dialog.id] : []
        }
        onSelect={async (targetId) => {
          if (dialog.type === 'move') {
            await moveItem(dialog.kind, dialog.id, targetId);
          }
          close();
        }}
        onCancel={close}
      />

      <Toast
        visible={toast !== null}
        message={toast?.message ?? ''}
        actionLabel={toast?.actionLabel}
        onAction={toast?.onAction}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
