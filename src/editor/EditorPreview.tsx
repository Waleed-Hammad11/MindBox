import React, { useMemo } from 'react';
import { Platform, View, StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import type { Direction, Note } from '../data/types';
import { useTheme } from '../theme';
import { renderNoteToHTML } from '../reader/template';

interface EditorPreviewProps {
  note: Pick<Note, 'title' | 'format' | 'content'>;
  fontSize: number;
  direction: Direction;
}

export function EditorPreview({ note, fontSize, direction }: EditorPreviewProps) {
  const theme = useTheme();

  const html = useMemo(
    () =>
      renderNoteToHTML(note, theme, {
        fontSize,
        direction,
        includeScript: false,
        includeHeaderStats: false,
      }),
    [note, theme, fontSize, direction],
  );

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        {React.createElement('iframe', {
          srcDoc: html,
          sandbox: '',
          title: note.title || 'Preview',
          style: {
            width: '100%',
            height: '100%',
            border: 'none',
            backgroundColor: theme.background,
          },
        })}
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <WebView
        source={{ html }}
        originWhitelist={['about:blank']}
        javaScriptEnabled={false}
        style={[styles.webview, { backgroundColor: theme.background }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  webview: {
    flex: 1,
  },
});
