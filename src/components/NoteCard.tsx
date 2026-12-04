import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import type { Note } from '../data/types';
import { detectTextDirection } from '../editor/direction';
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
  const insets = useSafeAreaInsets();
  const isHtml = note.format === 'html';
  const formatLabel = isHtml ? 'HTML' : 'Markdown';
  const subtitle = `${formatLabel} · ${formatEditedTime(note.updatedAt)}`;
  const titleDirection = detectTextDirection(note.title);

  return (
    <AnimatedPressable
      style={[
        styles.row,
        {
          borderBottomColor: theme.border,
          paddingLeft: 16 + insets.left,
          paddingRight: 16 + insets.right,
        },
      ]}
      onPress={onPress}
      onLongPress={onLongPress}
      scaleTo={0.985}
      accessibilityRole="button"
      accessibilityLabel={`Note ${note.title}, ${subtitle}`}
      accessibilityHint="Double tap and hold for options"
    >
      <IconBadge
        name={isHtml ? 'code' : 'file-text'}
        color={isHtml ? theme.h4 : theme.h2}
        backgroundColor={isHtml ? theme.htmlIconBg : theme.mdIconBg}
      />
      <View style={styles.info}>
        <Text
          style={[
            styles.title,
            { color: theme.text, writingDirection: titleDirection },
          ]}
          numberOfLines={1}
        >
          {note.title}
        </Text>
        <Text style={[styles.subtitle, { color: theme.muted }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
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
