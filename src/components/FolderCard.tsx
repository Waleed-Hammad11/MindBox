import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../theme';
import type { Folder } from '../data/types';
import type { FolderCounts } from '../state/folder-store';
import { formatRelativeDate } from '../utils/date';
import { IconBadge } from './IconBadge';
import { AnimatedPressable } from './AnimatedPressable';

interface FolderCardProps {
  folder: Folder;
  counts?: FolderCounts;
  onPress: () => void;
  onLongPress: () => void;
}

function buildSubtitle(folder: Folder, counts?: FolderCounts): string {
  const parts: string[] = [];
  if (counts) {
    if (counts.folders > 0) {
      parts.push(`${counts.folders} folder${counts.folders === 1 ? '' : 's'}`);
    }
    if (counts.notes > 0) {
      parts.push(`${counts.notes} note${counts.notes === 1 ? '' : 's'}`);
    }
    if (counts.files > 0) {
      parts.push(`${counts.files} file${counts.files === 1 ? '' : 's'}`);
    }
  }
  parts.push(formatRelativeDate(folder.updatedAt));
  return parts.join(' · ');
}

export function FolderCard({
  folder,
  counts,
  onPress,
  onLongPress,
}: FolderCardProps) {
  const theme = useTheme();
  const subtitle = buildSubtitle(folder, counts);

  return (
    <AnimatedPressable
      style={[styles.row, { borderBottomColor: theme.border }]}
      onPress={onPress}
      onLongPress={onLongPress}
      scaleTo={0.985}
    >
      <IconBadge
        name="folder"
        color={theme.h4}
        backgroundColor={theme.folderIconBg}
      />
      <View style={styles.info}>
        <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
          {folder.name}
        </Text>
        <Text style={[styles.subtitle, { color: theme.muted }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Feather name="chevron-right" size={18} color={theme.muted} />
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 62,
    gap: 14,
  },
  info: {
    flex: 1,
  },
  name: {
    fontSize: 16,
    fontWeight: '600',
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
});
