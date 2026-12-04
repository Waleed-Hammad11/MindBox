import React, { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Feather } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../src/theme';
import { getDB, useNoteStore, useSettingsStore } from '../../../src/state';
import type { FolderFile } from '../../../src/data/types';
import { formatFileSize, stripFileExtension } from '../../../src/data/file-storage';
import {
  pickMarkdownImageAsset,
  saveMarkdownImageFromUri,
} from '../../../src/data/markdown-images';
import { useToast } from '../../../src/hooks/useToast';
import {
  ActionMenu,
  SegmentedControl,
  ShareSheet,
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
  insertImage,
  resolveEditorDirection,
  EditorToolbar,
  EditorPreview,
  copyNoteAsMarkdown,
  exportNoteAsMarkdown,
  sanitizeFilename,
} from '../../../src/editor';
import { exportNoteAsHtml } from '../../../src/editor/export';

type EditorMode = 'edit' | 'preview';

export default function EditorScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const {
    note,
    isDirty,
    notFound,
    loadError,
    loadNote,
    updateTitle,
    updateContent,
    save,
    cleanup,
    clearError,
  } = useNoteStore();
  const { direction, fontSize } = useSettingsStore();
  const { toast, showToast } = useToast(2500);

  const [prevId, setPrevId] = useState(id);
  const [mode, setMode] = useState<EditorMode>('edit');
  const [menuOpen, setMenuOpen] = useState(false);
  const [imageMenuOpen, setImageMenuOpen] = useState(false);
  const [savedImagesOpen, setSavedImagesOpen] = useState(false);
  const [savedImages, setSavedImages] = useState<FolderFile[]>([]);
  const [insertingImage, setInsertingImage] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [hasEdited, setHasEdited] = useState(false);
  const [history, setHistory] = useState<HistoryState>(() => createHistory(''));

  if (prevId !== id) {
    setPrevId(id);
    setMode('edit');
    setMenuOpen(false);
    setShareOpen(false);
    setHasEdited(false);
  }

  const selectionRef = useRef<TextSelection>({ start: 0, end: 0 });
  const historyRef = useRef<HistoryState>(history);
  const initializedNoteIdRef = useRef<string | null>(null);
  const historyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bodyInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);

  const commitHistoryState = (next: HistoryState) => {
    historyRef.current = next;
    setHistory(next);
  };

  useEffect(() => {
    initializedNoteIdRef.current = null;
    if (id) void loadNote(id);
    return () => {
      if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
      cleanup(id);
    };
  }, [id, loadNote, cleanup]);

  useEffect(() => {
    if (note && initializedNoteIdRef.current !== note.id) {
      initializedNoteIdRef.current = note.id;
      const initial = createHistory(note.content);
      commitHistoryState(initial);
      selectionRef.current = {
        start: note.content.length,
        end: note.content.length,
      };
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

  const applyNativeSelection = (nextSelection: TextSelection) => {
    selectionRef.current = nextSelection;
    requestAnimationFrame(() => {
      const input = bodyInputRef.current as unknown as {
        setSelection?: (start: number, end: number) => void;
        setSelectionRange?: (start: number, end: number) => void;
      } | null;
      if (!input) return;
      if (typeof input.setSelection === 'function') {
        input.setSelection(nextSelection.start, nextSelection.end);
      } else if (typeof input.setSelectionRange === 'function') {
        input.setSelectionRange(nextSelection.start, nextSelection.end);
      }
    });
  };

  const scheduleHistoryPush = (content: string) => {
    if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    historyTimerRef.current = setTimeout(() => {
      commitHistoryState(
        pushSnapshot(historyRef.current, {
          content,
          selection: selectionRef.current,
        }),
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

  const handleTitleChange = (nextTitle: string) => {
    setHasEdited(true);
    updateTitle(nextTitle);
  };

  const handleBodyChange = (nextText: string) => {
    const currentContent = useNoteStore.getState().note?.content ?? note?.content;
    if (currentContent === undefined) return;

    setHasEdited(true);
    if (note?.format === 'markdown') {
      const continuation = continueListOnEnter(currentContent, nextText);
      if (continuation) {
        commitImmediateHistory(
          currentContent,
          selectionRef.current,
          continuation.content,
          continuation.selection,
        );
        updateContent(continuation.content);
        applyNativeSelection(continuation.selection);
        return;
      }
    }

    updateContent(nextText);
    scheduleHistoryPush(nextText);
  };

  const commitTransformResult = (
    prevContent: string,
    prevSelection: TextSelection,
    result: { content: string; selection: TextSelection },
  ) => {
    commitImmediateHistory(
      prevContent,
      prevSelection,
      result.content,
      result.selection,
    );
    setHasEdited(true);
    updateContent(result.content);
    bodyInputRef.current?.focus();
    applyNativeSelection(result.selection);
  };

  const handleInsertImageRef = (imageUrl: string, altText?: string) => {
    const currentContent = useNoteStore.getState().note?.content ?? note?.content;
    if (currentContent === undefined) return;
    const prevSelection = selectionRef.current;
    const result = insertImage(currentContent, prevSelection, imageUrl, altText);
    commitTransformResult(currentContent, prevSelection, result);
  };

  const handlePickDeviceImage = async () => {
    if (insertingImage) return;
    setInsertingImage(true);
    try {
      const picked = await pickMarkdownImageAsset();
      if (!picked) return;
      const imgRef = await saveMarkdownImageFromUri(
        picked.uri,
        picked.name,
        picked.mimeType,
      );
      const caption = stripFileExtension(picked.name) || 'image';
      handleInsertImageRef(imgRef, caption);
      showToast('Inserted image', { tone: 'success' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to insert image', {
        tone: 'error',
      });
    } finally {
      setInsertingImage(false);
    }
  };

  const handleOpenSavedImages = async () => {
    try {
      const db = getDB();
      const allFolders = await db.getAllFolders();
      const fileBatches = await Promise.all([
        db.getFiles(null),
        ...allFolders.map((folder) => db.getFiles(folder.id)),
      ]);
      const imageFiles = fileBatches
        .flat()
        .filter((f) => f.fileKind === 'image')
        .sort((a, b) => b.updatedAt - a.updatedAt);
      if (imageFiles.length === 0) {
        showToast('No image files in MindBox yet', { tone: 'info' });
        return;
      }
      setSavedImages(imageFiles);
      setSavedImagesOpen(true);
    } catch {
      showToast('Unable to load saved images', { tone: 'error' });
    }
  };

  const handleSelectSavedImage = async (fileItem: FolderFile) => {
    if (insertingImage) return;
    setInsertingImage(true);
    setSavedImagesOpen(false);
    try {
      const imgRef = await saveMarkdownImageFromUri(
        fileItem.localUri,
        fileItem.name,
        fileItem.mimeType,
      );
      const caption = stripFileExtension(fileItem.name) || 'image';
      handleInsertImageRef(imgRef, caption);
      showToast('Inserted image', { tone: 'success' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to insert image', {
        tone: 'error',
      });
    } finally {
      setInsertingImage(false);
    }
  };

  const handleToolbarAction = (action: ToolbarAction) => {
    if (action === 'image') {
      Keyboard.dismiss();
      setImageMenuOpen(true);
      return;
    }
    const currentContent = useNoteStore.getState().note?.content ?? note?.content;
    if (currentContent === undefined) return;
    const prevSelection = selectionRef.current;
    const result = applyToolbarAction(action, currentContent, prevSelection);
    commitTransformResult(currentContent, prevSelection, result);
  };

  const handleUndo = () => {
    const currentContent = useNoteStore.getState().note?.content ?? note?.content;
    if (currentContent === undefined) return;
    if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    const current = historyRef.current;
    const synced = pushSnapshot(current, {
      content: currentContent,
      selection: selectionRef.current,
    });
    if (!canUndo(synced)) return;
    const next = undoHistory(synced);
    commitHistoryState(next);
    setHasEdited(true);
    updateContent(next.present.content);
    applyNativeSelection(next.present.selection);
  };

  const handleRedo = () => {
    if (!note) return;
    if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    const current = historyRef.current;
    if (!canRedo(current)) return;
    const next = redoHistory(current);
    commitHistoryState(next);
    setHasEdited(true);
    updateContent(next.present.content);
    applyNativeSelection(next.present.selection);
  };

  const handleModeChange = async (nextMode: EditorMode) => {
    if (nextMode === mode) return;
    if (nextMode === 'preview') {
      Keyboard.dismiss();
      await save();
    }
    setMode(nextMode);
  };

  const handleCopySource = async () => {
    if (!note) return;
    if (note.format === 'html') {
      try {
        const ok = await Clipboard.setStringAsync(note.content);
        showToast(ok !== false ? 'Copied Raw HTML' : 'Copy failed', {
          tone: ok !== false ? 'success' : 'error',
        });
      } catch {
        showToast('Copy failed', { tone: 'error' });
      }
      return;
    }
    const ok = await copyNoteAsMarkdown(note);
    showToast(ok ? 'Copied as Markdown' : 'Copy failed', {
      tone: ok ? 'success' : 'error',
    });
  };

  const handleExportSource = async () => {
    if (!note) return;
    const saved = await save();
    if (!saved) {
      showToast('Save failed before export', { tone: 'error' });
      return;
    }
    const ext = note.format === 'html' ? 'html' : 'md';
    const filename = `${sanitizeFilename(note.title)}.${ext}`;
    try {
      if (note.format === 'html') {
        await exportNoteAsHtml(note, theme, { fontSize, direction });
      } else {
        await exportNoteAsMarkdown(note);
      }
      showToast(`Saved ${filename}`, { tone: 'success' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed', {
        tone: 'error',
      });
    }
  };

  const handleOpenShare = async () => {
    if (!note) return;
    const saved = await save();
    if (!saved) {
      showToast('Save failed before sharing', { tone: 'error' });
      return;
    }
    setShareOpen(true);
  };

  const renderFallbackHeader = (titleText: string) => (
    <View
      style={[
        styles.fallbackHeader,
        {
          paddingTop: Math.max(8, insets.top + 4),
          paddingLeft: Math.max(12, insets.left + 8),
          paddingRight: Math.max(12, insets.right + 8),
          backgroundColor: theme.panel,
          borderBottomColor: theme.border,
        },
      ]}
    >
      <TouchableOpacity
        style={styles.iconBtn}
        onPress={() => router.back()}
        accessibilityRole="button"
        accessibilityLabel="Back"
      >
        <Feather name="chevron-left" size={24} color={theme.text} />
      </TouchableOpacity>
      <Text style={[styles.fallbackTitle, { color: theme.text }]} numberOfLines={1}>
        {titleText}
      </Text>
    </View>
  );

  if (notFound) {
    return (
      <ScreenTransition direction="horizontal" style={{ backgroundColor: theme.background }}>
        <View style={[styles.container, { backgroundColor: theme.background }]}>
          {renderFallbackHeader('Note not found')}
          <NoteNotFound onBackHome={() => router.replace('/')} />
        </View>
      </ScreenTransition>
    );
  }

  if (loadError && !note) {
    return (
      <ScreenTransition direction="horizontal" style={{ backgroundColor: theme.background }}>
        <View style={[styles.container, { backgroundColor: theme.background }]}>
          {renderFallbackHeader('Could not open note')}
          <View
            style={[
              styles.recoveryBox,
              {
                paddingLeft: Math.max(28, insets.left + 16),
                paddingRight: Math.max(28, insets.right + 16),
              },
            ]}
          >
            <View
              style={[
                styles.recoveryIconWrap,
                { backgroundColor: theme.callout, borderColor: theme.border },
              ]}
            >
              <Feather name="alert-circle" size={26} color={theme.danger} />
            </View>
            <Text style={[styles.recoveryTitle, { color: theme.text }]}>
              Failed to load note
            </Text>
            <Text style={[styles.recoveryMessage, { color: theme.muted }]}>
              {loadError}
            </Text>
            <View style={styles.recoveryActions}>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => {
                  clearError();
                  if (id) void loadNote(id);
                }}
                style={[styles.recoveryBtn, { backgroundColor: theme.accent }]}
              >
                <Text style={[styles.recoveryBtnText, { color: theme.onAccent }]}>
                  Retry
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => router.back()}
                style={[
                  styles.recoverySecondaryBtn,
                  { backgroundColor: theme.panel2, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.recoveryBtnText, { color: theme.text }]}>
                  Go Back
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </ScreenTransition>
    );
  }

  if (!note) {
    return (
      <ScreenTransition direction="horizontal" style={{ backgroundColor: theme.background }}>
        <View style={[styles.container, { backgroundColor: theme.background }]}>
          {renderFallbackHeader('Opening note…')}
          <View
            style={[
              styles.loadingBox,
              {
                paddingLeft: Math.max(24, insets.left + 16),
                paddingRight: Math.max(24, insets.right + 16),
              },
            ]}
          >
            <ActivityIndicator size="large" color={theme.accent} />
            <Text style={[styles.loadingText, { color: theme.muted }]}>
              Opening note...
            </Text>
          </View>
        </View>
      </ScreenTransition>
    );
  }

  const handleSaveNow = async () => {
    const ok = await save();
    showToast(ok ? 'Saved' : 'Save failed', {
      tone: ok ? 'success' : 'error',
    });
  };

  const handleBackPress = async () => {
    if (isDirty) {
      const ok = await save();
      if (!ok) {
        showToast('Save failed — tap Save to retry', { tone: 'error' });
        return;
      }
    }
    router.back();
  };

  const titleDir = resolveEditorDirection(direction, note.title);
  const bodyDir = resolveEditorDirection(direction, note.content);
  const scaledBodyFont = Math.round((16 * fontSize) / 100);
  const saveStatusText = loadError
    ? 'Save failed'
    : isDirty
      ? 'Saving...'
      : hasEdited
        ? 'Saved'
        : '';

  return (
    <ScreenTransition direction="horizontal" style={{ backgroundColor: theme.background }}>
      <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.header,
          isLandscape && styles.headerCompact,
          {
            backgroundColor: theme.panel,
            paddingTop: isLandscape
              ? Math.max(4, insets.top + 2)
              : Math.max(8, insets.top + 4),
            paddingLeft: Math.max(12, insets.left + 8),
            paddingRight: Math.max(12, insets.right + 8),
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

        <Text
          style={[
            styles.saveStatus,
            { color: loadError ? theme.danger : theme.muted },
          ]}
          numberOfLines={1}
        >
          {saveStatusText}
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

      <View
        style={{
          paddingLeft: insets.left,
          paddingRight: insets.right,
          backgroundColor: theme.panel,
        }}
      >
        <SegmentedControl<EditorMode>
          value={mode}
          onChange={(m) => void handleModeChange(m)}
          options={[
            { value: 'edit', label: 'Edit' },
            { value: 'preview', label: 'Preview' },
          ]}
        />
      </View>

      {mode === 'preview' ? (
        <View
          style={[
            styles.flex,
            {
              paddingBottom: insets.bottom,
              paddingLeft: insets.left,
              paddingRight: insets.right,
            },
          ]}
        >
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
                paddingLeft: Math.max(16, insets.left + 8),
                paddingRight: Math.max(16, insets.right + 8),
              },
            ]}
            value={note.title}
            onChangeText={handleTitleChange}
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
                paddingLeft: Math.max(16, insets.left + 8),
                paddingRight: Math.max(16, insets.right + 8),
              },
              note.format === 'html' && styles.monospace,
            ]}
            value={note.content}
            onChangeText={handleBodyChange}
            onSelectionChange={(e) => {
              selectionRef.current = e.nativeEvent.selection;
            }}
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

          <View
            style={{
              paddingBottom: insets.bottom,
              paddingLeft: insets.left,
              paddingRight: insets.right,
              backgroundColor: theme.panel,
            }}
          >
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
        items={
          note.format === 'html'
            ? [
                {
                  label: 'Share to apps...',
                  icon: 'share-2',
                  onPress: () => void handleOpenShare(),
                },
                {
                  label: 'Copy Raw HTML',
                  icon: 'copy',
                  onPress: () => void handleCopySource(),
                },
                {
                  label: 'Export as .html',
                  icon: 'share',
                  onPress: () => void handleExportSource(),
                },
              ]
            : [
                {
                  label: 'Share to apps...',
                  icon: 'share-2',
                  onPress: () => void handleOpenShare(),
                },
                {
                  label: 'Copy as Markdown',
                  icon: 'copy',
                  onPress: () => void handleCopySource(),
                },
                {
                  label: 'Export as .md',
                  icon: 'share',
                  onPress: () => void handleExportSource(),
                },
              ]
        }
      />

      <ActionMenu
        visible={imageMenuOpen}
        title="Insert Image"
        onClose={() => setImageMenuOpen(false)}
        items={[
          {
            label: 'Pick from Gallery / Files',
            icon: 'image',
            onPress: () => void handlePickDeviceImage(),
          },
          {
            label: 'Choose from Saved Study Images',
            icon: 'folder',
            onPress: () => void handleOpenSavedImages(),
          },
          {
            label: 'Insert Image Markdown Syntax',
            icon: 'code',
            onPress: () => {
              const currentContent =
                useNoteStore.getState().note?.content ?? note?.content;
              if (currentContent === undefined) return;
              const prevSelection = selectionRef.current;
              const result = applyToolbarAction(
                'image',
                currentContent,
                prevSelection,
              );
              commitTransformResult(currentContent, prevSelection, result);
            },
          },
        ]}
      />

      <Modal
        visible={savedImagesOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSavedImagesOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.text }]}>
                Saved Study Images
              </Text>
              <TouchableOpacity
                onPress={() => setSavedImagesOpen(false)}
                style={styles.modalCloseBtn}
                accessibilityRole="button"
                accessibilityLabel="Close saved images"
              >
                <Feather name="x" size={18} color={theme.text} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={savedImages}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[styles.savedImgRow, { borderBottomColor: theme.border }]}
                  onPress={() => void handleSelectSavedImage(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`Insert ${item.name}`}
                >
                  <Feather name="image" size={17} color={theme.accent} />
                  <View style={styles.savedImgInfo}>
                    <Text style={[styles.savedImgName, { color: theme.text }]} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={[styles.savedImgMeta, { color: theme.muted }]}>
                      {`${item.extension.replace(/^\./, '').toUpperCase()} · ${formatFileSize(item.sizeBytes)}`}
                    </Text>
                  </View>
                </TouchableOpacity>
              )}
            />
          </View>
        </View>
      </Modal>

      <ShareSheet
        visible={shareOpen}
        payload={{
          kind: 'note',
          note,
          fontSize,
          direction,
        }}
        onClose={() => setShareOpen(false)}
        onFeedback={(msg, tone) => showToast(msg, { tone: tone ?? 'success' })}
      />

      <Toast
        visible={toast !== null}
        message={toast?.message ?? ''}
        tone={toast?.tone ?? 'success'}
        actionLabel={toast?.actionLabel}
        onAction={toast?.onAction}
      />
      </View>
    </ScreenTransition>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 6,
  },
  headerCompact: {
    paddingBottom: 2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '72%',
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  modalCloseBtn: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedImgRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  savedImgInfo: {
    flex: 1,
    minWidth: 0,
  },
  savedImgName: {
    fontSize: 14,
    fontWeight: '600',
  },
  savedImgMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  fallbackHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  fallbackTitle: {
    flex: 1,
    fontSize: 16.5,
    fontWeight: '700',
  },
  loadingBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    padding: 24,
  },
  loadingText: {
    fontSize: 14,
    fontWeight: '500',
  },
  recoveryBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
    gap: 12,
  },
  recoveryIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  recoveryTitle: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  recoveryMessage: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    maxWidth: 360,
  },
  recoveryActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
    marginTop: 8,
  },
  recoveryBtn: {
    minWidth: 104,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  recoverySecondaryBtn: {
    minWidth: 112,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  recoveryBtnText: {
    fontSize: 14,
    fontWeight: '700',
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
