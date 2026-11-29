import React from 'react';
import { TouchableOpacity, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import { Note } from '../data/types';

interface SearchResultCardProps {
  note: Note;
  query: string;
  folderPath: string;
  onPress: () => void;
}

export function extractSnippet(content: string, query: string): string {
  const cleaned = content.replace(/\n+/g, ' ');
  const trimmed = query.trim();
  if (!trimmed) return cleaned.slice(0, 80);

  const idx = cleaned.toLowerCase().indexOf(trimmed.toLowerCase());
  if (idx === -1) return cleaned.slice(0, 80);

  const start = Math.max(0, idx - 40);
  const end = Math.min(cleaned.length, idx + trimmed.length + 40);
  let snippet = cleaned.slice(start, end);
  if (start > 0) snippet = '...' + snippet;
  if (end < cleaned.length) snippet = snippet + '...';
  return snippet;
}

function HighlightedText({
  text,
  query,
  highlightColor,
  highlightBg,
}: {
  text: string;
  query: string;
  highlightColor: string;
  highlightBg: string;
}) {
  const trimmed = query.trim();
  if (!trimmed) return <>{text}</>;

  const lowerText = text.toLowerCase();
  const lowerQuery = trimmed.toLowerCase();
  const idx = lowerText.indexOf(lowerQuery);
  if (idx === -1) return <>{text}</>;

  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + trimmed.length);
  const after = text.slice(idx + trimmed.length);

  return (
    <>
      {before}
      <Text
        style={{
          color: highlightColor,
          backgroundColor: highlightBg,
          fontWeight: '700',
        }}
      >
        {match}
      </Text>
      {after}
    </>
  );
}

export function SearchResultCard({
  note,
  query,
  folderPath,
  onPress,
}: SearchResultCardProps) {
  const theme = useTheme();
  const snippet = extractSnippet(note.content, query);

  return (
    <TouchableOpacity
      style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
        <HighlightedText
          text={note.title}
          query={query}
          highlightColor={theme.text}
          highlightBg={theme.highlight.yellow}
        />
      </Text>
      <Text style={[styles.path, { color: theme.h2 }]} numberOfLines={1}>
        📁 {folderPath || 'Home'}
      </Text>
      {snippet.length > 0 ? (
        <Text style={[styles.snippet, { color: theme.muted }]} numberOfLines={2}>
          <HighlightedText
            text={snippet}
            query={query}
            highlightColor={theme.text}
            highlightBg={theme.highlight.yellow}
          />
        </Text>
      ) : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 14,
    marginHorizontal: 16,
    marginVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
    minHeight: 52,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  path: {
    fontSize: 12,
    marginBottom: 4,
  },
  snippet: {
    fontSize: 13,
    lineHeight: 18,
  },
});
