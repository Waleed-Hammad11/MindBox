import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, View, StyleSheet } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../theme';
import { useFolderStore, getDB } from '../state';
import { Folder, Note } from '../data/types';
import { pickAndImportFile } from '../data/file-import';
import { loadSampleData } from '../data/sample-data';
import { ItemList } from './ItemList';
import { FAB } from './FAB';
import { Breadcrumb } from './Breadcrumb';
import { InputDialog } from './InputDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { ActionMenu } from './ActionMenu';
import { MovePicker } from './MovePicker';
import { Toast } from './Toast';

type DialogState =
  | { type: 'none' }
  | { type: 'newFolder' }
  | { type: 'newNote'; format: 'markdown' | 'html' }
  | { type: 'rename'; item: Folder | Note; kind: 'folder' | 'note' }
  | { type: 'deleteFolder'; folder: Folder; message: string }
  | { type: 'deleteNote'; note: Note }
  | { type: 'move'; id: string; title: string; kind: 'folder' | 'note' }
  | { type: 'menu'; item: Folder | Note; kind: 'folder' | 'note' };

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
    folderCounts,
    breadcrumb,
    loading,
    loadFolder,
    createFolder,
    createNote,
    renameFolder,
    renameNote,
    deleteFolder,
    deleteNote,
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

    const notesArrays = await Promise.all(
      allFolderIds.map((fid) => db.getNotes(fid)),
    );
    const allNotes = notesArrays.flat();
    const highlightsArrays = await Promise.all(
      allNotes.map((n) => db.getHighlights(n.id)),
    );

    const totalSubfolders = subIds.length;
    const totalNotes = allNotes.length;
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

  const handleImportFile = async () => {
    try {
      const db = getDB();
      const result = await pickAndImportFile(db, folderId);
      if (result.canceled) return;

      await loadFolder(folderId);
      const prefix = result.isLarge ? 'Imported large file' : 'Imported';
      showToast(`${prefix}: ${result.fileName}`, 'Open', () => {
        setToast(null);
        router.push(`/note/${result.note.id}`);
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to import file.';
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

  const menuTitle =
    dialog.type === 'menu'
      ? dialog.kind === 'folder'
        ? (dialog.item as Folder).name
        : (dialog.item as Note).title
      : '';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {showBreadcrumb ? (
        <Breadcrumb path={breadcrumb} onNavigate={handleBreadcrumbNav} />
      ) : null}

      <ItemList
        folders={folders}
        notes={notes}
        folderCounts={folderCounts}
        showSectionCounts={showSectionCounts}
        headerElement={listHeaderElement}
        onFolderPress={(folder) => router.push(`/folder/${folder.id}`)}
        onNotePress={(note) => router.push(`/note/${note.id}`)}
        onFolderLongPress={(folder) =>
          setDialog({ type: 'menu', item: folder, kind: 'folder' })
        }
        onNoteLongPress={(note) =>
          setDialog({ type: 'menu', item: note, kind: 'note' })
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
            ? 'Create a note or folder to start. Everything stays on this phone.'
            : 'Add a subfolder or note using the + button below.'
        }
        emptyPrimaryLabel="New note"
        onEmptyPrimaryAction={() =>
          setDialog({ type: 'newNote', format: 'markdown' })
        }
        emptySecondaryLabel={
          folderId === null ? 'Load sample notes' : undefined
        }
        onEmptySecondaryAction={
          folderId === null ? () => void handleLoadSampleData() : undefined
        }
      />

      <FAB
        onNewFolder={() => setDialog({ type: 'newFolder' })}
        onNewMarkdownNote={() => setDialog({ type: 'newNote', format: 'markdown' })}
        onNewHtmlNote={() => setDialog({ type: 'newNote', format: 'html' })}
        onImportFile={() => void handleImportFile()}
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
          dialog.type === 'rename'
            ? dialog.kind === 'folder'
              ? (dialog.item as Folder).name
              : (dialog.item as Note).title
            : ''
        }
        submitLabel="Save"
        onSubmit={async (value) => {
          if (dialog.type === 'rename') {
            if (dialog.kind === 'folder') {
              await renameFolder(dialog.item.id, value);
            } else {
              await renameNote(dialog.item.id, value);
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

      <ActionMenu
        visible={dialog.type === 'menu'}
        title={menuTitle}
        onClose={close}
        items={
          dialog.type === 'menu'
            ? [
                {
                  label: 'Rename',
                  icon: 'edit-2',
                  onPress: () => {
                    if (dialog.type === 'menu') {
                      setDialog({
                        type: 'rename',
                        item: dialog.item,
                        kind: dialog.kind,
                      });
                    }
                  },
                },
                {
                  label: 'Move to folder',
                  icon: 'folder',
                  onPress: () => {
                    if (dialog.type === 'menu') {
                      const title =
                        dialog.kind === 'folder'
                          ? (dialog.item as Folder).name
                          : (dialog.item as Note).title;
                      setDialog({
                        type: 'move',
                        id: dialog.item.id,
                        title,
                        kind: dialog.kind,
                      });
                    }
                  },
                },
                {
                  label: 'Delete',
                  icon: 'trash-2',
                  destructive: true,
                  onPress: () => {
                    if (dialog.type === 'menu') {
                      if (dialog.kind === 'folder') {
                        void openDeleteFolderDialog(dialog.item as Folder);
                      } else {
                        setDialog({
                          type: 'deleteNote',
                          note: dialog.item as Note,
                        });
                      }
                    }
                  },
                },
              ]
            : []
        }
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
