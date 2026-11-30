import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { Toast, type ToastTone } from './Toast';

const EMPTY_EXCLUDE_IDS: string[] = [];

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
  const [importing, setImporting] = useState(false);
  const importingRef = useRef(false);
  const [toast, setToast] = useState<{
    message: string;
    tone?: ToastTone;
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
    (
      message: string,
      options?: {
        tone?: ToastTone;
        actionLabel?: string;
        onAction?: () => void;
      },
    ) => {
      setToast({
        message,
        tone: options?.tone ?? 'success',
        actionLabel: options?.actionLabel,
        onAction: options?.onAction,
      });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setToast(null), 4000);
    },
    [],
  );

  const showErrorToast = useCallback(
    (err: unknown, fallback: string) => {
      const msg = err instanceof Error ? err.message : fallback;
      showToast(msg, { tone: 'error' });
    },
    [showToast],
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
    try {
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
    } catch (err) {
      showErrorToast(err, 'Unable to inspect folder contents.');
    }
  };

  const handleLoadSampleData = async () => {
    try {
      const db = getDB();
      await loadSampleData(db);
      await loadFolder(folderId);
    } catch (err) {
      showErrorToast(err, 'Unable to load sample notes.');
    }
  };

  const handleImportFiles = async () => {
    if (importingRef.current) return;
    importingRef.current = true;
    setImporting(true);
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
        showToast(`${prefix}: ${single.fileName}`, {
          tone: 'success',
          actionLabel: 'Open',
          onAction: () => {
            setToast(null);
            router.push(targetRoute);
          },
        });
      } else {
        showToast(`Imported ${result.items.length} study files`);
      }

      if (result.errors.length > 0) {
        Alert.alert('Some files skipped', result.errors.join('\n'));
      }
    } catch (err) {
      showErrorToast(err, 'Unable to import files.');
    } finally {
      importingRef.current = false;
      setImporting(false);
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

  const excludedMoveFolderId =
    dialog.type === 'move' && dialog.kind === 'folder' ? dialog.id : null;
  const moveExcludeIds = useMemo(
    () => (excludedMoveFolderId ? [excludedMoveFolderId] : EMPTY_EXCLUDE_IDS),
    [excludedMoveFolderId],
  );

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
              showErrorToast(err, 'No compatible app found.');
            });
          },
        },
        {
          label: 'Share',
          icon: 'share-2',
          onPress: () => {
            close();
            void shareStoredFile(fileItem).catch((err) => {
              showErrorToast(err, 'Unable to share file.');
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
        refreshing={loading || importing}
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
          try {
            await createFolder(name);
            close();
          } catch (err) {
            showErrorToast(err, 'Unable to create folder.');
          }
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
          try {
            if (dialog.type === 'newNote') {
              const created = await createNote(title, dialog.format);
              close();
              router.push(`/note/${created.id}/edit`);
            }
          } catch (err) {
            showErrorToast(err, 'Unable to create note.');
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
          try {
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
          } catch (err) {
            showErrorToast(err, 'Unable to rename item.');
          }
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
          try {
            if (dialog.type === 'deleteFolder') {
              await deleteFolder(dialog.folder.id);
            }
            close();
          } catch (err) {
            close();
            showErrorToast(err, 'Unable to delete folder.');
          }
        }}
        onCancel={close}
      />

      <ConfirmDialog
        visible={dialog.type === 'deleteNote'}
        title={dialog.type === 'deleteNote' ? `Delete "${dialog.note.title}"?` : ''}
        message="This permanently deletes this note and its highlights. This cannot be undone."
        onConfirm={async () => {
          try {
            if (dialog.type === 'deleteNote') {
              await deleteNote(dialog.note.id);
            }
            close();
          } catch (err) {
            close();
            showErrorToast(err, 'Unable to delete note.');
          }
        }}
        onCancel={close}
      />

      <ConfirmDialog
        visible={dialog.type === 'deleteFile'}
        title={dialog.type === 'deleteFile' ? `Delete "${dialog.file.name}"?` : ''}
        message="This permanently removes this file from MindBox. This cannot be undone."
        onConfirm={async () => {
          try {
            if (dialog.type === 'deleteFile') {
              await deleteFile(dialog.file.id);
            }
            close();
          } catch (err) {
            close();
            showErrorToast(err, 'Unable to delete file.');
          }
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
        excludeIds={moveExcludeIds}
        onSelect={async (targetId) => {
          try {
            if (dialog.type === 'move') {
              await moveItem(dialog.kind, dialog.id, targetId);
            }
            close();
          } catch (err) {
            showErrorToast(err, 'Unable to move item.');
          }
        }}
        onCancel={close}
      />

      <Toast
        visible={toast !== null}
        message={toast?.message ?? ''}
        tone={toast?.tone}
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
