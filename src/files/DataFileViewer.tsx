import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { useTheme } from '../theme';
import type { FolderFile } from '../data/types';
import { readStoredFileText } from '../data/file-storage';
import { renderNoteToHTML } from '../reader/template';
import { renderCsvToHtml } from './csv-parser';

interface DataFileViewerProps {
  file: FolderFile;
}

export function DataFileViewer({ file }: DataFileViewerProps) {
  const theme = useTheme();
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void readStoredFileText(file.localUri)
      .then((content) => {
        if (active) setText(content);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to read file');
        }
      });
    return () => {
      active = false;
    };
  }, [file.localUri]);

  const html = useMemo(() => {
    if (text === null) return '';
    const ext = file.extension.toLowerCase();
    if (ext === '.csv' || ext === '.tsv') {
      return renderCsvToHtml(file.name, text, ext === '.tsv' ? '\t' : ',', theme);
    }
    const lang = ext.replace(/^\./, '') || 'text';
    const fence = '````';
    return renderNoteToHTML(
      {
        title: file.name,
        format: 'markdown',
        content: `${fence}${lang}\n${text}\n${fence}`,
      },
      theme,
      { includeScript: false, includeHeaderStats: false },
    );
  }, [text, file.name, file.extension, theme]);

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={[styles.errText, { color: theme.danger }]}>{error}</Text>
      </View>
    );
  }

  if (!html) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={theme.h2} />
      </View>
    );
  }

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        {React.createElement('iframe', {
          srcDoc: html,
          sandbox: '',
          title: file.name,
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
        style={[styles.container, { backgroundColor: theme.background }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  errText: { fontSize: 14, textAlign: 'center' },
});
