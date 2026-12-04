import React from 'react';
import { TouchableOpacity, Text, StyleSheet } from 'react-native';
import { useTheme } from '../theme';
import type { Note } from '../data/types';
import { detectTextDirection } from '../editor/direction';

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

  const idx = text.toLowerCase().indexOf(trimmed.toLowerCase());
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

function dirTextStyle(dir: 'ltr' | 'rtl') {
  return {
    textAlign: (dir === 'rtl' ? 'right' : 'left') as 'right' | 'left',
    writingDirection: dir,
  };
}

export function SearchResultCard({
  note,
  query,
  folderPath,
  onPress,
}: SearchResultCardProps) {
  const theme = useTheme();
  const snippet = extractSnippet(note.content, query);
  const titleStyle = dirTextStyle(detectTextDirection(note.title));
  const pathStyle = dirTextStyle(folderPath ? detectTextDirection(folderPath) : 'ltr');
  const snippetStyle = dirTextStyle(detectTextDirection(snippet));

  return (
    <TouchableOpacity
      style={[styles.row, { borderBottomColor: theme.border }]}
      onPress={onPress}
      activeOpacity={0.65}
      accessibilityRole="button"
      accessibilityLabel={note.title}
    >
      <Text style={[styles.title, titleStyle, { color: theme.text }]} numberOfLines={1}>
        <HighlightedText
          text={note.title}
          query={query}
          highlightColor={theme.h4}
          highlightBg={theme.highlight.yellow}
        />
      </Text>
      <Text style={[styles.path, pathStyle, { color: theme.h2 }]} numberOfLines={1}>
        {folderPath ? `Home › ${folderPath}` : 'Home'}
      </Text>
      {snippet.length > 0 ? (
        <Text style={[styles.snippet, snippetStyle, { color: theme.muted }]} numberOfLines={2}>
          <HighlightedText
            text={snippet}
            query={query}
            highlightColor={theme.h4}
            highlightBg={theme.highlight.yellow}
          />
        </Text>
      ) : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 60,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  path: {
    fontSize: 13,
    marginBottom: 4,
  },
  snippet: {
    fontSize: 13.5,
    lineHeight: 19,
  },
});
