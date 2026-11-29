import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import type { Note } from '../data/types';
import { formatEditedTime } from '../utils/date';
import { IconBadge } from './IconBadge';
import { AnimatedPressable } from './AnimatedPressable';

interface NoteCardProps {
  note: Note;
  onPress: () => void;
  onLongPress: () => void;
}

export function NoteCard({ note, onPress, onLongPress }: NoteCardProps) {
  const theme = useTheme();
  const isHtml = note.format === 'html';
  const formatLabel = isHtml ? 'HTML' : 'Markdown';

  return (
    <AnimatedPressable
      style={[styles.row, { borderBottomColor: theme.border }]}
      onPress={onPress}
      onLongPress={onLongPress}
      scaleTo={0.985}
    >
      <IconBadge
        name={isHtml ? 'code' : 'file-text'}
        color={isHtml ? theme.h4 : theme.h2}
        backgroundColor={isHtml ? theme.htmlIconBg : theme.mdIconBg}
      />
      <View style={styles.info}>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {note.title}
        </Text>
        <Text style={[styles.subtitle, { color: theme.muted }]} numberOfLines={1}>
          {`${formatLabel} · ${formatEditedTime(note.updatedAt)}`}
        </Text>
      </View>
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
  title: {
    fontSize: 16,
    fontWeight: '600',
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
});
