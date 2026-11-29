import React, { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  View,
  TextInput,
  Text,
  TouchableOpacity,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  StyleSheet,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../src/theme';
import { useNoteStore, useSettingsStore } from '../../../src/state';
import {
  ActionMenu,
  SegmentedControl,
  Toast,
  ScreenTransition,
  NoteNotFound,
  AnimatedPressable,
} from '../../../src/components';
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
  sanitizeFilename,
} from '../../../src/editor';

type EditorMode = 'edit' | 'preview';

export default function EditorScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const { note, isDirty, notFound, loadNote, updateTitle, updateContent, save, cleanup } =
    useNoteStore();
  const { direction, fontSize } = useSettingsStore();

  const [mode, setMode] = useState<EditorMode>('edit');
  const [menuOpen, setMenuOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [selection, setSelection] = useState<TextSelection>({ start: 0, end: 0 });
  const [history, setHistory] = useState<HistoryState>(() => createHistory(''));

  const historyRef = useRef<HistoryState>(history);
  const initializedNoteIdRef = useRef<string | null>(null);
  const historyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bodyInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);

  const commitHistoryState = (next: HistoryState) => {
    historyRef.current = next;
    setHistory(next);
  };

  useEffect(() => {
    if (id) void loadNote(id);
    return () => {
      if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      cleanup();
    };
  }, [id, loadNote, cleanup]);

  useEffect(() => {
    if (note && initializedNoteIdRef.current !== note.id) {
      initializedNoteIdRef.current = note.id;
      const initial = createHistory(note.content);
      commitHistoryState(initial);
      setSelection({ start: note.content.length, end: note.content.length });
    }
  }, [note]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const handleBeforeUnload = () => {
      void save();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [save]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 2500);
  };

  const scheduleHistoryPush = (content: string, nextSelection: TextSelection) => {
    if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    historyTimerRef.current = setTimeout(() => {
      commitHistoryState(
        pushSnapshot(historyRef.current, { content, selection: nextSelection }),
      );
    }, 400);
  };

  const commitImmediateHistory = (
    prevContent: string,
    prevSelection: TextSelection,
    nextContent: string,
    nextSelection: TextSelection,
  ) => {
    if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    const withBefore = pushSnapshot(historyRef.current, {
      content: prevContent,
      selection: prevSelection,
    });
    const withAfter = pushSnapshot(withBefore, {
      content: nextContent,
      selection: nextSelection,
    });
    commitHistoryState(withAfter);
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
    if (!note) return;
    if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    const current = historyRef.current;
    const synced = pushSnapshot(current, { content: note.content, selection });
    if (!canUndo(synced)) return;
    const next = undoHistory(synced);
    commitHistoryState(next);
    updateContent(next.present.content);
    setSelection(next.present.selection);
  };

  const handleRedo = () => {
    if (!note) return;
    if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    const current = historyRef.current;
    if (!canRedo(current)) return;
    const next = redoHistory(current);
    commitHistoryState(next);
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
    showToast(ok ? 'Copied as Markdown' : 'Copy failed');
  };

  const handleExportMarkdown = async () => {
    if (!note) return;
    await save();
    const filename = `${sanitizeFilename(note.title)}.md`;
    try {
      await exportNoteAsMarkdown(note);
      showToast(`Saved ${filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed');
    }
  };

  if (notFound) {
    return (
      <ScreenTransition direction="horizontal" style={{ backgroundColor: theme.background }}>
        <NoteNotFound onBackHome={() => router.replace('/')} />
      </ScreenTransition>
    );
  }

  if (!note) {
    return (
      <ScreenTransition direction="horizontal" style={{ backgroundColor: theme.background }}>
        <View style={[styles.container, { backgroundColor: theme.background }]} />
      </ScreenTransition>
    );
  }

  const handleSaveNow = async () => {
    await save();
    showToast('Saved');
  };

  const handleBackPress = async () => {
    await save();
    router.back();
  };

  const titleDir = resolveEditorDirection(direction, note.title);
  const bodyDir = resolveEditorDirection(direction, note.content);
  const scaledBodyFont = Math.round((16 * fontSize) / 100);

  return (
    <ScreenTransition direction="horizontal" style={{ backgroundColor: theme.background }}>
      <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.panel,
            paddingTop: Math.max(8, insets.top + 4),
          },
        ]}
      >
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => void handleBackPress()}
          accessibilityLabel="Back"
        >
          <Feather name="chevron-left" size={24} color={theme.text} />
        </TouchableOpacity>

        <Text style={[styles.saveStatus, { color: theme.muted }]} numberOfLines={1}>
          {isDirty ? 'Saving...' : 'Saved · just now'}
        </Text>

        <AnimatedPressable
          style={[
            styles.savePill,
            {
              backgroundColor: isDirty ? theme.h2 : theme.panel3,
              borderColor: isDirty ? theme.h2 : theme.border,
            },
          ]}
          onPress={() => void handleSaveNow()}
          accessibilityLabel="Save"
        >
          <Feather
            name="check"
            size={14}
            color={isDirty ? '#fff' : theme.muted}
          />
          <Text
            style={[
              styles.savePillText,
              { color: isDirty ? '#fff' : theme.text },
            ]}
          >
            Save
          </Text>
        </AnimatedPressable>

        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() =>
            void handleModeChange(mode === 'edit' ? 'preview' : 'edit')
          }
          accessibilityLabel="Toggle preview"
        >
          <Feather
            name={mode === 'preview' ? 'edit-2' : 'eye'}
            size={19}
            color={mode === 'preview' ? theme.h2 : theme.text}
          />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => setMenuOpen(true)}
          accessibilityLabel="Note actions"
        >
          <Feather name="more-vertical" size={20} color={theme.text} />
        </TouchableOpacity>
      </View>

      <SegmentedControl<EditorMode>
        value={mode}
        onChange={(m) => void handleModeChange(m)}
        options={[
          { value: 'edit', label: 'Edit' },
          { value: 'preview', label: 'Preview' },
        ]}
      />

      {mode === 'preview' ? (
        <View style={[styles.flex, { paddingBottom: insets.bottom }]}>
          <EditorPreview note={note} fontSize={fontSize} direction={direction} />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
        >
          <TextInput
            style={[
              styles.titleInput,
              {
                color: theme.text,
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
                lineHeight:
                  note.format === 'html' ? 21 : Math.round(scaledBodyFont * 1.55),
                textAlign:
                  note.format === 'html'
                    ? 'left'
                    : bodyDir === 'rtl'
                      ? 'right'
                      : 'left',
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
            icon: 'copy',
            onPress: () => void handleCopyMarkdown(),
          },
          {
            label: 'Export as .md',
            icon: 'share',
            onPress: () => void handleExportMarkdown(),
          },
        ]}
      />

      <Toast visible={toastMessage !== null} message={toastMessage ?? ''} />
      </View>
    </ScreenTransition>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  loading: { padding: 20, textAlign: 'center', marginTop: 40, fontSize: 16 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingBottom: 6,
  },
  iconBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveStatus: {
    flex: 1,
    fontSize: 14,
    marginHorizontal: 6,
  },
  savePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    marginRight: 4,
  },
  savePillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  titleInput: {
    fontSize: 22,
    fontWeight: '700',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
  },
  contentInput: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 16,
  },
  monospace: {
    fontFamily: Platform.select({
      ios: 'Menlo',
      android: 'monospace',
      default: 'monospace',
    }),
  },
});
