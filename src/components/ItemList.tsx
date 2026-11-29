import React from 'react';
import { FlatList, StyleSheet } from 'react-native';
import { Folder, Note } from '../data/types';
import { FolderCard } from './FolderCard';
import { NoteCard } from './NoteCard';
import { EmptyState } from './EmptyState';

type ListItem =
  | { type: 'folder'; data: Folder }
  | { type: 'note'; data: Note };

interface ItemListProps {
  folders: Folder[];
  notes: Note[];
  onFolderPress: (folder: Folder) => void;
  onNotePress: (note: Note) => void;
  onFolderLongPress: (folder: Folder) => void;
  onNoteLongPress: (note: Note) => void;
  refreshing?: boolean;
  onRefresh?: () => void;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
}

export function ItemList({
  folders,
  notes,
  onFolderPress,
  onNotePress,
  onFolderLongPress,
  onNoteLongPress,
  refreshing,
  onRefresh,
  emptyActionLabel,
  onEmptyAction,
}: ItemListProps) {
  const items: ListItem[] = [
    ...folders.map((f) => ({ type: 'folder' as const, data: f })),
    ...notes.map((n) => ({ type: 'note' as const, data: n })),
  ];

  if (items.length === 0) {
    return <EmptyState actionLabel={emptyActionLabel} onAction={onEmptyAction} />;
  }

  return (
    <FlatList
      data={items}
      keyExtractor={(item) => `${item.type}-${item.data.id}`}
      renderItem={({ item }) => {
        if (item.type === 'folder') {
          return (
            <FolderCard
              folder={item.data}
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
    paddingVertical: 8,
    paddingBottom: 96,
    flexGrow: 1,
  },
});
