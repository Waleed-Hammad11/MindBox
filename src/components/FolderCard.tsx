import React from 'react';
import { TouchableOpacity, View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { Folder } from '../data/types';
import { formatRelativeDate } from '../utils/date';

interface FolderCardProps {
  folder: Folder;
  onPress: () => void;
  onLongPress: () => void;
}

export function FolderCard({ folder, onPress, onLongPress }: FolderCardProps) {
  const theme = useTheme();
  return (
    <TouchableOpacity
      style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
      onPress={onPress}
      onLongPress={onLongPress}
      activeOpacity={0.7}
    >
      <Text style={styles.icon}>📁</Text>
      <View style={styles.info}>
        <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
          {folder.name}
        </Text>
        <Text style={[styles.date, { color: theme.muted }]}>
          {formatRelativeDate(folder.updatedAt)}
        </Text>
      </View>
      <Text style={[styles.chevron, { color: theme.muted }]}>›</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    marginHorizontal: 16,
    marginVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
    minHeight: 52,
  },
  icon: {
    fontSize: 22,
    marginRight: 12,
  },
  info: {
    flex: 1,
  },
  name: {
    fontSize: 16,
    fontWeight: '600',
  },
  date: {
    fontSize: 12,
    marginTop: 2,
  },
  chevron: {
    fontSize: 24,
    fontWeight: '300',
    marginLeft: 8,
  },
});
