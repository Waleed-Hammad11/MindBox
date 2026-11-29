import React from 'react';
import { ScrollView, Text, Platform, StyleSheet } from 'react-native';
import type { Direction } from '../data/types';
import { useTheme } from '../theme';
import { resolveEditorDirection } from '../editor/direction';

interface SourceViewProps {
  content: string;
  fontSize: number;
  direction: Direction;
}

export function SourceView({
  content,
  fontSize,
  direction,
}: SourceViewProps) {
  const theme = useTheme();
  const resolvedDir = resolveEditorDirection(direction, content);
  const scaledSize = Math.round((14.5 * fontSize) / 100);
  const lines = (content || '(Empty note)').split('\n');

  const getLineColor = (line: string) => {
    if (/^#\s/.test(line)) return theme.h1;
    if (/^##\s/.test(line)) return theme.h2;
    if (/^###\s/.test(line)) return theme.h3;
    if (/^####\s/.test(line)) return theme.h4;
    if (/^>\s/.test(line)) return theme.muted;
    return theme.text;
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.background }]}
      contentContainerStyle={styles.content}
    >
      {lines.map((line, i) => (
        <Text
          key={i}
          selectable
          style={[
            styles.source,
            {
              color: getLineColor(line),
              fontSize: scaledSize,
              lineHeight: Math.round(scaledSize * 1.65),
              textAlign: resolvedDir === 'rtl' ? 'right' : 'left',
              writingDirection: resolvedDir,
            },
          ]}
        >
          {line.length > 0 ? line : ' '}
        </Text>
      ))}
    </ScrollView>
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
