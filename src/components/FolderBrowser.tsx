import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { useFolderStore, getDB } from '../state';
import { Folder, FolderFile, Note } from '../data/types';
import { getFolderDeleteSummary } from '../data/folder-summary';
import { pickAndImportFiles } from '../data/file-import';
import { openFileWithExternalApp } from '../data/file-storage';
import { loadSampleData } from '../data/sample-data';
import { useToast } from '../hooks/useToast';
import { ItemList } from './ItemList';
import { FAB } from './FAB';
import { Breadcrumb } from './Breadcrumb';
import { InputDialog } from './InputDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { ActionMenu, type ActionMenuItem } from './ActionMenu';
import { MovePicker } from './MovePicker';
import { ShareSheet, type ShareSheetPayload } from './ShareSheet';
import { Toast } from './Toast';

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
  onScrollY?: (scrollY: number) => void;
}

export function FolderBrowser({
  folderId,
  showBreadcrumb = false,
  showSectionCounts = false,
  listHeaderElement = null,
  onBreadcrumbLoaded,
  onScrollY,
}: FolderBrowserProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    folders,
    notes,
    files,
    folderCounts,
    breadcrumb,
    loading,
    error,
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
  const [sharePayload, setSharePayload] = useState<ShareSheetPayload | null>(null);
  const [importing, setImporting] = useState(false);
  const importingRef = useRef(false);
  const { toast, showToast, dismissToast } = useToast(4000);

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
      const message = await getFolderDeleteSummary(getDB(), folder);
      setDialog({ type: 'deleteFolder', folder, message });
    } catch (err) {
      close();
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
            dismissToast();
            router.push(targetRoute);
          },
        });
      } else {
        showToast(`Imported ${result.items.length} files`);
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

  const openNoteShareSheet = async (noteItem: Note) => {
    try {
      const db = getDB();
      const [fullNote, noteHighlights] = await Promise.all([
        db.getNote(noteItem.id),
        db.getHighlights(noteItem.id),
      ]);
      setSharePayload({
        kind: 'note',
        note: fullNote ?? noteItem,
        highlights: noteHighlights,
      });
    } catch (err) {
      showErrorToast(err, 'Unable to load note for sharing.');
    }
  };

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
          label: 'Share...',
          icon: 'share-2',
          onPress: () => {
            close();
            setSharePayload({ kind: 'file', file: fileItem });
          },
        },
        ...baseItems,
      ];
    }

    if (kind === 'note') {
      const noteItem = item as Note;
      return [
        {
          label: 'Share...',
          icon: 'share-2',
          onPress: () => {
            close();
            void openNoteShareSheet(noteItem);
          },
        },
        ...baseItems,
      ];
    }

    if (kind === 'folder') {
      const folderItem = item as Folder;
      return [
        {
          label: 'Share folder (.zip)',
          icon: 'share-2',
          onPress: () => {
            close();
            setSharePayload({ kind: 'folder', folder: folderItem });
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

      {error ? (
        <View
          accessibilityRole="alert"
          style={[
            styles.errorBanner,
            {
              backgroundColor: theme.surface,
              borderColor: theme.danger,
              marginLeft: 16 + insets.left,
              marginRight: 16 + insets.right,
            },
          ]}
        >
          <Feather name="alert-circle" size={16} color={theme.danger} />
          <Text style={[styles.errorText, { color: theme.text }]} numberOfLines={2}>
            {error}
          </Text>
          <TouchableOpacity
            onPress={() => void loadFolder(folderId)}
            style={[styles.retryBtn, { backgroundColor: theme.panel2 }]}
            accessibilityRole="button"
            accessibilityLabel="Retry loading folder"
          >
            <Text style={[styles.retryText, { color: theme.accent }]}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <ItemList
        folders={folders}
        notes={notes}
        files={files}
        folderCounts={folderCounts}
        showSectionCounts={showSectionCounts}
        headerElement={listHeaderElement}
        onScrollY={onScrollY}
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
            ? 'Create a note, folder, or import PDFs, images & files.'
            : 'Add a subfolder, note, or import files using the + button.'
        }
        emptyPrimaryLabel="New note"
        onEmptyPrimaryAction={() =>
          setDialog({ type: 'newNote', format: 'markdown' })
        }
        emptySecondaryLabel={
          folderId === null ? 'Load sample notes' : 'Import Files'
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
            close();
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
            close();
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
            close();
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
            close();
            showErrorToast(err, 'Unable to move item.');
          }
        }}
        onCancel={close}
      />

      <ShareSheet
        visible={sharePayload !== null}
        payload={sharePayload}
        onClose={() => setSharePayload(null)}
        onFeedback={(msg, tone) => showToast(msg, { tone: tone ?? 'success' })}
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
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  errorText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 18,
  },
  retryBtn: {
    minWidth: 56,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
});
