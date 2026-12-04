import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme';
import type { FolderFile } from '../data/types';
import { readStoredFileText } from '../data/file-storage';
import { renderNoteToHTML } from '../reader/template';
import { renderCsvToHtml } from './csv-parser';
import { WebContentFrame } from './WebContentFrame';

interface DataFileViewerProps {
  file: FolderFile;
  onScrollY?: (scrollY: number) => void;
}

export function DataFileViewer({ file, onScrollY }: DataFileViewerProps) {
  const theme = useTheme();
  const [loadState, setLoadState] = useState<{
    uri: string;
    text: string | null;
    error: string | null;
  }>({ uri: '', text: null, error: null });

  useEffect(() => {
    let active = true;
    const targetUri = file.localUri;
    void readStoredFileText(targetUri)
      .then((content) => {
        if (active) setLoadState({ uri: targetUri, text: content, error: null });
      })
      .catch((err) => {
        if (active) {
          setLoadState({
            uri: targetUri,
            text: null,
            error: err instanceof Error ? err.message : 'Unable to read file',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [file.localUri]);

  const text = loadState.uri === file.localUri ? loadState.text : null;
  const error = loadState.uri === file.localUri ? loadState.error : null;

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
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <Text style={[styles.errText, { color: theme.danger }]}>{error}</Text>
      </View>
    );
  }

  if (!html) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.h2} />
      </View>
    );
  }

  return (
    <WebContentFrame
      html={html}
      title={file.name}
      onScrollY={onScrollY}
      style={styles.container}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  errText: { fontSize: 14, textAlign: 'center' },
});
