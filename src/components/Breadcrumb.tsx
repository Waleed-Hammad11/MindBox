import React from 'react';
import { ScrollView, TouchableOpacity, Text, View, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { Folder } from '../data/types';

interface BreadcrumbProps {
  path: Folder[];
  onNavigate: (folderId: string | null) => void;
}

export function Breadcrumb({ path, onNavigate }: BreadcrumbProps) {
  const theme = useTheme();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.container, { borderBottomColor: theme.border }]}
      contentContainerStyle={styles.content}
    >
      <TouchableOpacity onPress={() => onNavigate(null)} style={styles.segment}>
        <Text style={[styles.text, { color: theme.h2 }]}>Home</Text>
      </TouchableOpacity>
      {path.map((folder, i) => (
        <View key={folder.id} style={styles.segmentRow}>
          <Text style={[styles.separator, { color: theme.muted }]}> › </Text>
          {i < path.length - 1 ? (
            <TouchableOpacity
              onPress={() => onNavigate(folder.id)}
              style={styles.segment}
            >
              <Text style={[styles.text, { color: theme.h2 }]}>{folder.name}</Text>
            </TouchableOpacity>
          ) : (
            <Text style={[styles.text, styles.current, { color: theme.text }]}>
              {folder.name}
            </Text>
          )}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: 1,
    maxHeight: 48,
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  segmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  segment: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  text: {
    fontSize: 14,
  },
  current: {
    fontWeight: '600',
  },
  separator: {
    fontSize: 14,
  },
});
