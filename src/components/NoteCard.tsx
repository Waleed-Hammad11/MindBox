import React from 'react';
import { TouchableOpacity, View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { Note } from '../data/types';
import { formatRelativeDate } from '../utils/date';

interface NoteCardProps {
  note: Note;
  onPress: () => void;
  onLongPress: () => void;
}

export function NoteCard({ note, onPress, onLongPress }: NoteCardProps) {
  const theme = useTheme();
  return (
    <TouchableOpacity
      style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
      onPress={onPress}
      onLongPress={onLongPress}
      activeOpacity={0.7}
    >
      <Text style={styles.icon}>📝</Text>
      <View style={styles.info}>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
          {note.title}
        </Text>
        <View style={styles.row}>
          <View
            style={[
              styles.badge,
              { backgroundColor: note.format === 'html' ? theme.h4 : theme.h3 },
            ]}
          >
            <Text style={styles.badgeText}>{note.format === 'html' ? 'HTML' : 'MD'}</Text>
          </View>
          <Text style={[styles.date, { color: theme.muted }]}>
            {formatRelativeDate(note.updatedAt)}
          </Text>
        </View>
      </View>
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
  title: {
    fontSize: 16,
    fontWeight: '500',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 8,
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#fff',
  },
  date: {
    fontSize: 12,
  },
});
