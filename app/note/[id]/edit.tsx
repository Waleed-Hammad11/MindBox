import React, { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  View,
  TextInput,
  Text,
  TouchableOpacity,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  Alert,
  StyleSheet,
} from 'react-native';
import { useLocalSearchParams, Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../src/theme';
import { useNoteStore, useSettingsStore } from '../../../src/state';
import { ActionMenu } from '../../../src/components/ActionMenu';
import {
  type TextSelection,
  type ToolbarAction,
  type HistoryState,
  createHistory,
  pushSnapshot,
  undoHistory,
  redoHistory,
  canUndo,
  canRedo,
  applyToolbarAction,
  continueListOnEnter,
  resolveEditorDirection,
  EditorToolbar,
  EditorPreview,
  copyNoteAsMarkdown,
  exportNoteAsMarkdown,
} from '../../../src/editor';

type EditorMode = 'edit' | 'preview';

export default function EditorScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();

  const { note, isDirty, loadNote, updateTitle, updateContent, save, cleanup } =
    useNoteStore();
  const { direction, fontSize } = useSettingsStore();

  const [mode, setMode] = useState<EditorMode>('edit');
  const [menuOpen, setMenuOpen] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [selection, setSelection] = useState<TextSelection>({ start: 0, end: 0 });
  const [history, setHistory] = useState<HistoryState>(() => createHistory(''));

  const initializedNoteIdRef = useRef<string | null>(null);
  const historyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bodyInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);

  useEffect(() => {
    if (id) void loadNote(id);
    return () => {
      if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
      if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
      cleanup();
    };
  }, [id, loadNote, cleanup]);

  useEffect(() => {
    if (note && initializedNoteIdRef.current !== note.id) {
      initializedNoteIdRef.current = note.id;
      setHistory(createHistory(note.content));
      setSelection({ start: note.content.length, end: note.content.length });
    }
  }, [note]);

  const showBanner = (msg: string) => {
    setStatusBanner(msg);
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = setTimeout(() => setStatusBanner(null), 2000);
  };

  const scheduleHistoryPush = (content: string, nextSelection: TextSelection) => {
    if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    historyTimerRef.current = setTimeout(() => {
      setHistory((prev) => pushSnapshot(prev, { content, selection: nextSelection }));
    }, 400);
  };

  const commitImmediateHistory = (
    prevContent: string,
    prevSelection: TextSelection,
    nextContent: string,
    nextSelection: TextSelection,
  ) => {
    if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    setHistory((prev) => {
      const withBefore = pushSnapshot(prev, {
        content: prevContent,
        selection: prevSelection,
      });
      return pushSnapshot(withBefore, {
        content: nextContent,
        selection: nextSelection,
      });
    });
  };

  const handleBodyChange = (nextText: string) => {
    if (!note) return;

    if (note.format === 'markdown') {
      const continuation = continueListOnEnter(note.content, nextText);
      if (continuation) {
        commitImmediateHistory(
          note.content,
          selection,
          continuation.content,
          continuation.selection,
        );
        updateContent(continuation.content);
        setSelection(continuation.selection);
        return;
      }
    }

    updateContent(nextText);
    scheduleHistoryPush(nextText, selection);
  };

  const handleToolbarAction = (action: ToolbarAction) => {
    if (!note) return;
    const result = applyToolbarAction(action, note.content, selection);
    commitImmediateHistory(note.content, selection, result.content, result.selection);
    updateContent(result.content);
    setSelection(result.selection);
    bodyInputRef.current?.focus();
  };

  const handleUndo = () => {
    if (!note || !canUndo(history)) return;
    if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    const synced = pushSnapshot(history, { content: note.content, selection });
    const next = undoHistory(synced.past.length > history.past.length ? history : synced);
    setHistory(next);
    updateContent(next.present.content);
    setSelection(next.present.selection);
  };

  const handleRedo = () => {
    if (!note || !canRedo(history)) return;
    if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    const next = redoHistory(history);
    setHistory(next);
    updateContent(next.present.content);
    setSelection(next.present.selection);
  };

  const handleModeChange = async (nextMode: EditorMode) => {
    if (nextMode === mode) return;
    if (nextMode === 'preview') {
      Keyboard.dismiss();
      await save();
    }
    setMode(nextMode);
  };

  const handleCopyMarkdown = async () => {
    if (!note) return;
    const ok = await copyNoteAsMarkdown(note);
    if (ok) {
      showBanner('Copied to clipboard');
    } else {
      Alert.alert('Copy failed', 'Could not access the clipboard.');
    }
  };

  const handleExportMarkdown = async () => {
    if (!note) return;
    await save();
    try {
      await exportNoteAsMarkdown(note);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed';
      Alert.alert('Export failed', msg);
    }
  };

  if (!note) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <Text style={[styles.loading, { color: theme.muted }]}>Loading...</Text>
      </View>
    );
  }

  const titleDir = resolveEditorDirection(direction, note.title);
  const bodyDir = resolveEditorDirection(direction, note.content);
  const scaledBodyFont = Math.round((16 * fontSize) / 100);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => (
            <View style={styles.headerRight}>
              <Text style={[styles.saveStatus, { color: theme.muted }]}>
                {statusBanner ?? (isDirty ? 'Saving...' : 'Saved')}
              </Text>

              <View
                style={[
                  styles.modeToggle,
                  { backgroundColor: theme.background, borderColor: theme.border },
                ]}
              >
                <TouchableOpacity
                  style={[
                    styles.modeBtn,
                    mode === 'edit' && { backgroundColor: theme.h2 },
                  ]}
                  onPress={() => void handleModeChange('edit')}
                  accessibilityLabel="Edit mode"
                >
                  <Text
                    style={[
                      styles.modeText,
                      { color: mode === 'edit' ? '#fff' : theme.text },
                    ]}
                  >
                    Edit
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.modeBtn,
                    mode === 'preview' && { backgroundColor: theme.h2 },
                  ]}
                  onPress={() => void handleModeChange('preview')}
                  accessibilityLabel="Preview mode"
                >
                  <Text
                    style={[
                      styles.modeText,
                      { color: mode === 'preview' ? '#fff' : theme.text },
                    ]}
                  >
                    Preview
                  </Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.moreBtn}
                onPress={() => setMenuOpen(true)}
                accessibilityLabel="Note actions"
              >
                <Text style={[styles.moreText, { color: theme.text }]}>⋯</Text>
              </TouchableOpacity>
            </View>
          ),
        }}
      />

      {mode === 'preview' ? (
        <EditorPreview note={note} fontSize={fontSize} direction={direction} />
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 70}
        >
          <TextInput
            style={[
              styles.titleInput,
              {
                color: theme.h1,
                borderBottomColor: theme.border,
                textAlign: titleDir === 'rtl' ? 'right' : 'left',
                writingDirection: titleDir,
              },
            ]}
            value={note.title}
            onChangeText={updateTitle}
            placeholder="Note title"
            placeholderTextColor={theme.muted}
          />

          <TextInput
            ref={bodyInputRef}
            style={[
              styles.contentInput,
              {
                color: theme.text,
                fontSize: note.format === 'html' ? 14 : scaledBodyFont,
                lineHeight: note.format === 'html' ? 21 : Math.round(scaledBodyFont * 1.55),
                textAlign: note.format === 'html' ? 'left' : bodyDir === 'rtl' ? 'right' : 'left',
                writingDirection: note.format === 'html' ? 'ltr' : bodyDir,
              },
              note.format === 'html' && styles.monospace,
            ]}
            value={note.content}
            onChangeText={handleBodyChange}
            selection={selection}
            onSelectionChange={(e) => setSelection(e.nativeEvent.selection)}
            placeholder={
              note.format === 'html'
                ? 'Write or paste HTML...'
                : 'Start writing in Markdown...'
            }
            placeholderTextColor={theme.muted}
            multiline
            textAlignVertical="top"
            autoCapitalize={note.format === 'html' ? 'none' : 'sentences'}
            autoCorrect={note.format !== 'html'}
            autoFocus
          />

          <View style={{ paddingBottom: insets.bottom }}>
            <EditorToolbar
              format={note.format}
              canUndo={canUndo(history)}
              canRedo={canRedo(history)}
              onAction={handleToolbarAction}
              onUndo={handleUndo}
              onRedo={handleRedo}
            />
          </View>
        </KeyboardAvoidingView>
      )}

      <ActionMenu
        visible={menuOpen}
        title={note.title || 'Note'}
        onClose={() => setMenuOpen(false)}
        items={[
          {
            label: 'Copy as Markdown',
            icon: '📋',
            onPress: () => void handleCopyMarkdown(),
          },
          {
            label: 'Export as .md',
            icon: '📤',
            onPress: () => void handleExportMarkdown(),
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  loading: { padding: 20, textAlign: 'center', marginTop: 40, fontSize: 16 },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  saveStatus: {
    fontSize: 12,
  },
  modeToggle: {
    flexDirection: 'row',
    borderRadius: 8,
    borderWidth: 1,
    overflow: 'hidden',
  },
  modeBtn: {
    paddingHorizontal: 10,
    minHeight: 36,
    minWidth: 54,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modeText: {
    fontSize: 13,
    fontWeight: '600',
  },
  moreBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  moreText: {
    fontSize: 20,
    fontWeight: '700',
  },
  titleInput: {
    fontSize: 20,
    fontWeight: '700',
    padding: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  contentInput: {
    flex: 1,
    padding: 16,
  },
  monospace: {
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
  },
});
