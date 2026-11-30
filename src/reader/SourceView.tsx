import React, { useMemo } from 'react';
import { FlatList, Text, Platform, StyleSheet } from 'react-native';
import type { Direction } from '../data/types';
import { useTheme } from '../theme';
import { resolveEditorDirection } from '../editor/direction';

interface SourceViewProps {
  content: string;
  fontSize: number;
  direction: Direction;
}

const CHUNK_LINES = 40;
const MAX_LINE_CHARS = 8000;

export function SourceView({
  content,
  fontSize,
  direction,
}: SourceViewProps) {
  const theme = useTheme();
  const resolvedDir = resolveEditorDirection(direction, content.slice(0, 2000));
  const scaledSize = Math.round((14.5 * fontSize) / 100);

  const chunks = useMemo(() => {
    const raw = content || '(Empty note)';
    const lines = raw.split('\n');
    const out: Array<{ key: string; text: string }> = [];
    for (let i = 0; i < lines.length; i += CHUNK_LINES) {
      const slice = lines
        .slice(i, i + CHUNK_LINES)
        .map((line) =>
          line.length > MAX_LINE_CHARS
            ? `${line.slice(0, MAX_LINE_CHARS)} …[long line]`
            : line,
        );
      out.push({ key: `c-${i}`, text: slice.join('\n') });
    }
    return out;
  }, [content]);

  return (
    <FlatList
      data={chunks}
      keyExtractor={(item) => item.key}
      style={[styles.container, { backgroundColor: theme.background }]}
      contentContainerStyle={styles.content}
      initialNumToRender={10}
      maxToRenderPerBatch={8}
      windowSize={7}
      removeClippedSubviews={Platform.OS === 'android'}
      renderItem={({ item }) => (
        <Text
          selectable
          style={[
            styles.source,
            {
              color: theme.text,
              fontSize: scaledSize,
              lineHeight: Math.round(scaledSize * 1.65),
              textAlign: resolvedDir === 'rtl' ? 'right' : 'left',
              writingDirection: resolvedDir,
            },
          ]}
        >
          {item.text.length > 0 ? item.text : ' '}
        </Text>
      )}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 48,
  },
  source: {
    fontFamily: Platform.select({
      ios: 'Menlo',
      android: 'monospace',
      default: 'monospace',
    }),
  },
});
