import React, { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import type { Direction, Note } from '../data/types';
import { useResolvedNote } from '../data/markdown-images';
import { useTheme } from '../theme';
import { renderNoteToHTML } from '../reader/template';
import { WebContentFrame } from '../files/WebContentFrame';

interface EditorPreviewProps {
  note: Pick<Note, 'title' | 'format' | 'content'>;
  fontSize: number;
  direction: Direction;
}

export function EditorPreview({ note, fontSize, direction }: EditorPreviewProps) {
  const theme = useTheme();
  const resolvedNote = useResolvedNote(note) ?? note;

  const html = useMemo(
    () =>
      renderNoteToHTML(resolvedNote, theme, {
        fontSize,
        direction,
        includeScript: false,
        includeHeaderStats: false,
      }),
    [resolvedNote, theme, fontSize, direction],
  );

  return (
    <WebContentFrame
      html={html}
      title={note.title || 'Preview'}
      style={styles.container}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
