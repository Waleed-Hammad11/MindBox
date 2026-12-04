import React, { useState } from 'react';
import {
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import type { Folder, FolderFile, Note } from '../data/types';
import type { FolderCounts } from '../state/folder-store';
import { FolderCard } from './FolderCard';
import { NoteCard } from './NoteCard';
import { FileCard } from './FileCard';
import { EmptyState } from './EmptyState';

type FilterTab = 'all' | 'notes' | 'files';

type ListItem =
  | { type: 'section'; title: string; key: string }
  | { type: 'folder'; data: Folder; key: string }
  | { type: 'note'; data: Note; key: string }
  | { type: 'file'; data: FolderFile; key: string };

interface ItemListProps {
  folders: Folder[];
  notes: Note[];
  files?: FolderFile[];
  folderCounts?: Record<string, FolderCounts>;
  showSectionCounts?: boolean;
  headerElement?: React.ReactElement | null;
  onFolderPress: (folder: Folder) => void;
  onNotePress: (note: Note) => void;
  onFilePress?: (file: FolderFile) => void;
  onFolderLongPress: (folder: Folder) => void;
  onNoteLongPress: (note: Note) => void;
  onFileLongPress?: (file: FolderFile) => void;
  refreshing?: boolean;
  onRefresh?: () => void;
  emptyTitle?: string;
  emptySubtitle?: string;
  emptyPrimaryLabel?: string;
  onEmptyPrimaryAction?: () => void;
  emptySecondaryLabel?: string;
  onEmptySecondaryAction?: () => void;
  onScrollY?: (scrollY: number) => void;
}

export function ItemList({
  folders,
  notes,
  files = [],
  folderCounts = {},
  showSectionCounts = false,
  headerElement = null,
  onFolderPress,
  onNotePress,
  onFilePress,
  onFolderLongPress,
  onNoteLongPress,
  onFileLongPress,
  refreshing,
  onRefresh,
  emptyTitle,
  emptySubtitle,
  emptyPrimaryLabel,
  onEmptyPrimaryAction,
  emptySecondaryLabel,
  onEmptySecondaryAction,
  onScrollY,
}: ItemListProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<FilterTab>('all');

  if (folders.length === 0 && notes.length === 0 && files.length === 0) {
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

  const showFilterChips = notes.length > 0 || files.length > 0;
  const visibleFolders = filter === 'all' ? folders : [];
  const visibleNotes = filter === 'all' || filter === 'notes' ? notes : [];
  const visibleFiles = filter === 'all' || filter === 'files' ? files : [];

  const items: ListItem[] = [];
  if (visibleFolders.length > 0) {
    items.push({
      type: 'section',
      key: 'section-folders',
      title: showSectionCounts ? `FOLDERS · ${visibleFolders.length}` : 'FOLDERS',
    });
    for (const f of visibleFolders) {
      items.push({ type: 'folder', data: f, key: `folder-${f.id}` });
    }
  }
  if (visibleNotes.length > 0) {
    items.push({
      type: 'section',
      key: 'section-notes',
      title: showSectionCounts ? `NOTES · ${visibleNotes.length}` : 'NOTES',
    });
    for (const n of visibleNotes) {
      items.push({ type: 'note', data: n, key: `note-${n.id}` });
    }
  }
  if (visibleFiles.length > 0) {
    items.push({
      type: 'section',
      key: 'section-files',
      title: showSectionCounts ? `FILES · ${visibleFiles.length}` : 'FILES',
    });
    for (const file of visibleFiles) {
      items.push({ type: 'file', data: file, key: `file-${file.id}` });
    }
  }

  const listHeader = (
    <View>
      {headerElement}
      {showFilterChips ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScroll}
          contentContainerStyle={[
            styles.filterScrollContent,
            {
              paddingLeft: 16 + insets.left,
              paddingRight: 16 + insets.right,
            },
          ]}
        >
          <View accessibilityRole="tablist" style={styles.filterRow}>
            {(
              [
                { id: 'all', label: `All (${folders.length + notes.length + files.length})` },
                { id: 'notes', label: `Notes (${notes.length})` },
                { id: 'files', label: `Files (${files.length})` },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  onPress={() => setFilter(tab.id)}
                  accessibilityRole="tab"
                  accessibilityLabel={tab.label}
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? theme.accent : theme.panel3,
                      borderColor: active ? theme.accent : theme.border,
                    },
                  ]}
                  activeOpacity={0.75}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      { color: active ? theme.onAccent : theme.text },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      ) : null}
    </View>
  );

  return (
    <FlatList
      data={items}
      keyExtractor={(item) => item.key}
      ListHeaderComponent={listHeader}
      renderItem={({ item }) => {
        if (item.type === 'section') {
          return (
            <View
              style={[
                styles.sectionHeader,
                {
                  paddingLeft: 16 + insets.left,
                  paddingRight: 16 + insets.right,
                },
              ]}
            >
              <Text
                style={[styles.sectionText, { color: theme.muted }]}
                accessibilityRole="header"
              >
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
        if (item.type === 'note') {
          return (
            <NoteCard
              note={item.data}
              onPress={() => onNotePress(item.data)}
              onLongPress={() => onNoteLongPress(item.data)}
            />
          );
        }
        return (
          <FileCard
            file={item.data}
            onPress={() => onFilePress?.(item.data)}
            onLongPress={() => onFileLongPress?.(item.data)}
          />
        );
      }}
      ListEmptyComponent={
        filter !== 'all' ? (
          <View
            style={[
              styles.filteredEmpty,
              {
                paddingLeft: 16 + insets.left,
                paddingRight: 16 + insets.right,
              },
            ]}
          >
            <Text style={[styles.filteredEmptyText, { color: theme.muted }]}>
              {filter === 'notes'
                ? 'No notes in this folder'
                : 'No files in this folder'}
            </Text>
          </View>
        ) : undefined
      }
      contentContainerStyle={[styles.list, { paddingBottom: 96 + insets.bottom }]}
      onScroll={
        onScrollY
          ? (e) => onScrollY(Math.max(0, e.nativeEvent.contentOffset.y))
          : undefined
      }
      scrollEventThrottle={16}
      refreshing={refreshing}
      onRefresh={onRefresh}
    />
  );
}

const styles = StyleSheet.create({
  list: {
    flexGrow: 1,
  },
  filterScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  filterScrollContent: {
    paddingTop: 12,
    paddingBottom: 2,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterChip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  sectionHeader: {
    paddingTop: 14,
    paddingBottom: 6,
  },
  sectionText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  filteredEmpty: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  filteredEmptyText: {
    fontSize: 14,
  },
});
