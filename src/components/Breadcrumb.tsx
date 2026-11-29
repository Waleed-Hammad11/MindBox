import React from 'react';
import { ScrollView, TouchableOpacity, Text, View, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../theme';
import type { Folder } from '../data/types';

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
        <Text style={[styles.text, { color: theme.muted }]}>Home</Text>
      </TouchableOpacity>
      {path.map((folder, i) => {
        const isLast = i === path.length - 1;
        return (
          <View key={folder.id} style={styles.segmentRow}>
            <Feather
              name="chevron-right"
              size={14}
              color={theme.muted}
              style={styles.separator}
            />
            {!isLast ? (
              <TouchableOpacity
                onPress={() => onNavigate(folder.id)}
                style={styles.segment}
              >
                <Text style={[styles.text, { color: theme.muted }]}>
                  {folder.name}
                </Text>
              </TouchableOpacity>
            ) : (
              <Text style={[styles.text, styles.current, { color: theme.text }]}>
                {folder.name}
              </Text>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    maxHeight: 44,
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  segmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  segment: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  text: {
    fontSize: 13.5,
  },
  current: {
    fontWeight: '600',
  },
  separator: {
    marginHorizontal: 6,
  },
});
