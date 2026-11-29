import React from 'react';
import { FlatList, View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import type { Folder, Note } from '../data/types';
import type { FolderCounts } from '../state/folder-store';
import { FolderCard } from './FolderCard';
import { NoteCard } from './NoteCard';
import { EmptyState } from './EmptyState';

type ListItem =
  | { type: 'section'; title: string; key: string }
  | { type: 'folder'; data: Folder; key: string }
  | { type: 'note'; data: Note; key: string };

interface ItemListProps {
  folders: Folder[];
  notes: Note[];
  folderCounts?: Record<string, FolderCounts>;
  showSectionCounts?: boolean;
  headerElement?: React.ReactElement | null;
  onFolderPress: (folder: Folder) => void;
  onNotePress: (note: Note) => void;
  onFolderLongPress: (folder: Folder) => void;
  onNoteLongPress: (note: Note) => void;
  refreshing?: boolean;
  onRefresh?: () => void;
  emptyTitle?: string;
  emptySubtitle?: string;
  emptyPrimaryLabel?: string;
  onEmptyPrimaryAction?: () => void;
  emptySecondaryLabel?: string;
  onEmptySecondaryAction?: () => void;
}

export function ItemList({
  folders,
  notes,
  folderCounts = {},
  showSectionCounts = false,
  headerElement = null,
  onFolderPress,
  onNotePress,
  onFolderLongPress,
  onNoteLongPress,
  refreshing,
  onRefresh,
  emptyTitle,
  emptySubtitle,
  emptyPrimaryLabel,
  onEmptyPrimaryAction,
  emptySecondaryLabel,
  onEmptySecondaryAction,
}: ItemListProps) {
  const theme = useTheme();

  if (folders.length === 0 && notes.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        subtitle={emptySubtitle}
        primaryLabel={emptyPrimaryLabel}
        onPrimaryAction={onEmptyPrimaryAction}
        secondaryLabel={emptySecondaryLabel}
        onSecondaryAction={onEmptySecondaryAction}
      />
    );
  }

  const items: ListItem[] = [];
  if (folders.length > 0) {
    items.push({
      type: 'section',
      key: 'section-folders',
      title: showSectionCounts ? `FOLDERS · ${folders.length}` : 'FOLDERS',
    });
    for (const f of folders) {
      items.push({ type: 'folder', data: f, key: `folder-${f.id}` });
    }
  }
  if (notes.length > 0) {
    items.push({
      type: 'section',
      key: 'section-notes',
      title: showSectionCounts ? `NOTES · ${notes.length}` : 'NOTES',
    });
    for (const n of notes) {
      items.push({ type: 'note', data: n, key: `note-${n.id}` });
    }
  }

  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.key}
      ListHeaderComponent={headerElement ?? undefined}
      renderItem={({ item }) => {
        if (item.type === 'section') {
          return (
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionText, { color: theme.muted }]}>
                {item.title}
              </Text>
            </View>
          );
        }
        if (item.type === 'folder') {
          return (
            <FolderCard
              folder={item.data}
              counts={folderCounts[item.data.id]}
              onPress={() => onFolderPress(item.data)}
              onLongPress={() => onFolderLongPress(item.data)}
            />
          );
        }
        return (
          <NoteCard
            note={item.data}
            onPress={() => onNotePress(item.data)}
            onLongPress={() => onNoteLongPress(item.data)}
          />
        );
      }}
      contentContainerStyle={styles.list}
      refreshing={refreshing}
      onRefresh={onRefresh}
    />
  );
}

const styles = StyleSheet.create({
  list: {
    paddingBottom: 96,
    flexGrow: 1,
  },
  sectionHeader: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  sectionText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
});
