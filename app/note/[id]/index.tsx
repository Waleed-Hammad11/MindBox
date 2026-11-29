import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { View, Text, Linking, StyleSheet } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Direction, Highlight, HighlightColor } from '../../../src/data/types';
import { useTheme } from '../../../src/theme';
import {
  useNoteStore,
  useSettingsStore,
  useFolderStore,
  getDB,
} from '../../../src/state';
import {
  extractTocFromHtml,
  extractSectionMarkdown,
  renderNoteBody,
  renderCommentToHtml,
} from '../../../src/domain/markdown';
import {
  copyNoteAsMarkdown,
  exportNoteAsMarkdown,
  exportNoteAsHtml,
  exportNoteAsPdf,
  buildNotesSummaryMarkdown,
  sanitizeFilename,
} from '../../../src/editor/export';
import { toggleMarkdownTask } from '../../../src/editor/transforms';
import {
  ConfirmDialog,
  MovePicker,
  Toast,
  ScreenTransition,
  NoteNotFound,
} from '../../../src/components';
import {
  matchHighlights,
  SelectionToolbar,
  HighlightPopup,
  CommentEditorModal,
  NotesPanel,
} from '../../../src/highlights';
import {
  renderNoteToHTML,
  themeToCssVars,
  ReaderWebView,
  SourceView,
  TocPanel,
  ReaderTopBar,
  getScrollPosition,
  saveScrollPosition,
  type ReaderWebViewHandle,
  type ReaderToAppMessage,
  type SelectionPayload,
  type TocHeading,
  type ViewMode,
} from '../../../src/reader';

const DIRECTION_ORDER: Direction[] = ['auto', 'rtl', 'ltr'];

function stripHtmlTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

export default function ReaderScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id, imported } = useLocalSearchParams<{ id: string; imported?: string }>();

  const { note, notFound, loadNote } = useNoteStore();
  const { moveItem, deleteNote } = useFolderStore();
  const {
    theme: themeMode,
    fontSize,
    direction,
    setTheme,
    setFontSize,
    setDirection,
  } = useSettingsStore();

  const [viewMode, setViewMode] = useState<ViewMode>('rendered');
  const [tocVisible, setTocVisible] = useState(false);
  const [notesVisible, setNotesVisible] = useState(false);
  const [headings, setHeadings] = useState<TocHeading[]>([]);
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [initialScrollRatio, setInitialScrollRatio] = useState<number | null>(null);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [selection, setSelection] = useState<SelectionPayload | null>(null);
  const [editingHighlight, setEditingHighlight] = useState<Highlight | null>(null);
  const [commentEditorTarget, setCommentEditorTarget] = useState<{
    highlight?: Highlight;
    pendingSelection?: SelectionPayload;
  } | null>(null);

  const [pendingLink, setPendingLink] = useState<string | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);

  const webViewRef = useRef<ReaderWebViewHandle | null>(null);
  const webViewReadyRef = useRef(false);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestScrollRef = useRef(0);

  const latestThemeRef = useRef(theme);
  const latestFontSizeRef = useRef(fontSize);
  const latestDirectionRef = useRef(direction);
  const initialHighlightsRef = useRef<Highlight[]>([]);
  const shownImportToastRef = useRef(false);
  const skipHtmlReloadContentRef = useRef<string | null>(null);
  const cachedHtmlRef = useRef<string>('');
  const latestNoteRef = useRef(note);
  latestNoteRef.current = note;
  latestThemeRef.current = theme;
  latestFontSizeRef.current = fontSize;
  latestDirectionRef.current = direction;

  const showToast = useCallback(
    (message: string, actionLabel?: string, onAction?: () => void) => {
      setToast({ message, actionLabel, onAction });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setToast(null), 3000);
    },
    [],
  );

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      webViewReadyRef.current = false;
      const db = getDB();

      void Promise.all([
        loadNote(id),
        getScrollPosition(id),
        db.getHighlights(id),
      ]).then(([, savedRatio, loadedHighlights]) => {
        latestScrollRef.current = savedRatio;
        initialHighlightsRef.current = loadedHighlights;
        setHighlights(loadedHighlights);
        setProgress(savedRatio);
        setInitialScrollRatio(savedRatio);
      });

      return () => {
        if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        void saveScrollPosition(id, latestScrollRef.current);
      };
    }, [id, loadNote]),
  );

  const plainBodyText = useMemo(() => {
    if (!note) return '';
    return stripHtmlTags(renderNoteBody(note));
  }, [note?.id, note?.content, note?.format]);

  const matchedHighlights = useMemo(
    () => matchHighlights(plainBodyText, highlights),
    [plainBodyText, highlights],
  );

  useEffect(() => {
    if (!note || imported !== '1' || shownImportToastRef.current) return;
    shownImportToastRef.current = true;
    showToast(`Imported "${note.title}"`);
  }, [note, imported, showToast]);

  useEffect(() => {
    if (!note) return;
    const body = renderNoteBody(note);
    const extracted = extractTocFromHtml(body);
    setHeadings(extracted);
    setActiveHeadingId(extracted[0]?.id ?? null);
  }, [note?.id, note?.content, note?.format]);

  const html = useMemo(() => {
    if (!note || initialScrollRatio === null) return '';
    if (
      skipHtmlReloadContentRef.current !== null &&
      note.content === skipHtmlReloadContentRef.current &&
      cachedHtmlRef.current
    ) {
      skipHtmlReloadContentRef.current = null;
      return cachedHtmlRef.current;
    }
    const generated = renderNoteToHTML(note, latestThemeRef.current, {
      fontSize: latestFontSizeRef.current,
      direction: latestDirectionRef.current,
      initialScrollRatio,
      highlights: initialHighlightsRef.current,
      includeScript: true,
      includeHeaderStats: true,
    });
    cachedHtmlRef.current = generated;
    return generated;
  }, [note?.id, note?.title, note?.content, note?.format, initialScrollRatio]);

  const pushHighlightsToWebView = useCallback((list: Highlight[]) => {
    if (!webViewReadyRef.current) return;
    webViewRef.current?.sendMessage({
      type: 'SET_HIGHLIGHTS',
      highlights: list.map((h) => ({
        ...h,
        renderedCommentHtml:
          h.comment && h.comment.trim() ? renderCommentToHtml(h.comment) : '',
      })),
    });
  }, []);

  useEffect(() => {
    pushHighlightsToWebView(highlights);
  }, [highlights, pushHighlightsToWebView]);

  useEffect(() => {
    if (!webViewReadyRef.current) return;
    webViewRef.current?.sendMessage({
      type: 'SET_THEME',
      mode: themeMode,
      cssVars: themeToCssVars(theme),
    });
  }, [theme, themeMode]);

  useEffect(() => {
    if (!webViewReadyRef.current) return;
    webViewRef.current?.sendMessage({
      type: 'SET_FONT_SIZE',
      percent: fontSize,
    });
  }, [fontSize]);

  useEffect(() => {
    if (!webViewReadyRef.current) return;
    webViewRef.current?.sendMessage({
      type: 'SET_DIRECTION',
      direction,
    });
  }, [direction]);

  const reloadHighlights = useCallback(async () => {
    if (!id) return;
    const next = await getDB().getHighlights(id);
    setHighlights(next);
  }, [id]);

  const handleCreateHighlight = async (
    sel: SelectionPayload,
    color: HighlightColor,
    comment: string | null = null,
  ) => {
    if (!id) return;
    await getDB().createHighlight({
      noteId: id,
      color,
      comment,
      exact: sel.exact,
      prefix: sel.prefix,
      suffix: sel.suffix,
    });
    setSelection(null);
    webViewRef.current?.sendMessage({ type: 'CLEAR_SELECTION' });
    await reloadHighlights();
  };

  const handleUpdateHighlightColor = async (
    hlId: string,
    color: HighlightColor,
  ) => {
    await getDB().updateHighlight(hlId, { color });
    setEditingHighlight((prev) =>
      prev && prev.id === hlId ? { ...prev, color } : prev,
    );
    await reloadHighlights();
  };

  const handleUpdateHighlightComment = async (
    hlId: string,
    comment: string | null,
  ) => {
    await getDB().updateHighlight(hlId, { comment });
    await reloadHighlights();
  };

  const handleDeleteHighlight = async (hlId: string) => {
    await getDB().deleteHighlight(hlId);
    await reloadHighlights();
    showToast('Highlight removed');
  };

  const handleWebViewMessage = useCallback(
    (msg: ReaderToAppMessage) => {
      switch (msg.type) {
        case 'READY':
          webViewReadyRef.current = true;
          webViewRef.current?.sendMessage({
            type: 'SET_THEME',
            mode: themeMode,
            cssVars: themeToCssVars(theme),
          });
          webViewRef.current?.sendMessage({
            type: 'SET_FONT_SIZE',
            percent: fontSize,
          });
          webViewRef.current?.sendMessage({
            type: 'SET_DIRECTION',
            direction,
          });
          pushHighlightsToWebView(highlights);
          break;
        case 'TOC':
          setHeadings(msg.headings);
          break;
        case 'ACTIVE_HEADING':
          setActiveHeadingId(msg.headingId);
          break;
        case 'SCROLL_PROGRESS':
          latestScrollRef.current = msg.progress;
          setProgress(msg.progress);
          if (id) {
            if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
            scrollTimerRef.current = setTimeout(() => {
              void saveScrollPosition(id, msg.progress);
            }, 300);
          }
          break;
        case 'SELECTION':
          setSelection(msg.payload);
          break;
        case 'SELECTION_CLEARED':
          setSelection(null);
          break;
        case 'HIGHLIGHT_TAPPED': {
          const found = highlights.find((h) => h.id === msg.highlightId);
          if (found) setEditingHighlight(found);
          break;
        }
        case 'COPY_CODE':
          void Clipboard.setStringAsync(msg.code).then(() =>
            showToast('Code copied'),
          );
          break;
        case 'LINK_TAPPED':
          setPendingLink(msg.url);
          break;
        case 'TOGGLE_CHECKBOX': {
          const currentNote = latestNoteRef.current;
          if (!currentNote || currentNote.format !== 'markdown') break;
          const nextContent = toggleMarkdownTask(
            currentNote.content,
            msg.taskIndex,
            msg.checked,
          );
          if (nextContent !== currentNote.content) {
            skipHtmlReloadContentRef.current = nextContent;
            useNoteStore.setState((state) =>
              state.note && state.note.id === currentNote.id
                ? { ...state, note: { ...state.note, content: nextContent } }
                : state,
            );
            void getDB().updateNote(currentNote.id, { content: nextContent });
          }
          break;
        }
      }
    },
    [id, theme, themeMode, fontSize, direction, highlights, pushHighlightsToWebView],
  );

  const handleCycleDirection = () => {
    const idx = DIRECTION_ORDER.indexOf(direction);
    const next = DIRECTION_ORDER[(idx + 1) % DIRECTION_ORDER.length];
    void setDirection(next);
  };

  const handleCopyMarkdown = async () => {
    if (!note) return;
    const ok = await copyNoteAsMarkdown(note, highlights);
    showToast(ok ? 'Copied as Markdown' : 'Copy failed');
  };

  const handleExportMarkdown = async () => {
    if (!note) return;
    const filename = `${sanitizeFilename(note.title)}.md`;
    try {
      await exportNoteAsMarkdown(note, highlights);
      showToast(`Saved ${filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed');
    }
  };

  const handleExportHtml = async () => {
    if (!note) return;
    const filename = `${sanitizeFilename(note.title)}.html`;
    try {
      await exportNoteAsHtml(note, theme, { fontSize, direction, highlights });
      showToast(`Saved ${filename}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed');
    }
  };

  const handleExportPdf = async () => {
    if (!note) return;
    try {
      await exportNoteAsPdf(note, theme, { fontSize, direction, highlights });
      showToast('PDF ready');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PDF export failed');
    }
  };

  const handleCopySection = async (headingId: string) => {
    if (!note) return;
    const section = extractSectionMarkdown(note, headings, headingId);
    if (!section) return;
    await Clipboard.setStringAsync(section);
    showToast('Section copied as Markdown');
  };

  if (notFound) {
    return (
      <ScreenTransition direction="horizontal" style={{ backgroundColor: theme.background }}>
        <NoteNotFound onBackHome={() => router.replace('/')} />
      </ScreenTransition>
    );
  }

  if (!note || initialScrollRatio === null) {
    return (
      <ScreenTransition direction="horizontal" style={{ backgroundColor: theme.background }}>
        <View style={[styles.container, { backgroundColor: theme.background }]} />
      </ScreenTransition>
    );
  }

  return (
    <ScreenTransition direction="horizontal" style={{ backgroundColor: theme.background }}>
      <View
        style={[
          styles.container,
          { backgroundColor: theme.background, paddingBottom: insets.bottom },
        ]}
      >
      <ReaderTopBar
        title={note.title}
        progress={progress}
        viewMode={viewMode}
        onToggleViewMode={(m) => {
          setSelection(null);
          setViewMode(m);
        }}
        onBack={() => router.back()}
        onOpenToc={() => setTocVisible(true)}
        highlightCount={highlights.length}
        onOpenNotes={() => setNotesVisible(true)}
        onEdit={() => router.push(`/note/${note.id}/edit`)}
        onMoveNote={() => setMoveOpen(true)}
        onDeleteNote={() => setDeleteOpen(true)}
        fontSize={fontSize}
        onFontSmaller={() => void setFontSize(fontSize - 10)}
        onFontReset={() => void setFontSize(100)}
        onFontBigger={() => void setFontSize(fontSize + 10)}
        direction={direction}
        onCycleDirection={handleCycleDirection}
        themeMode={themeMode}
        onSelectTheme={(mode) => void setTheme(mode)}
        onCopyMarkdown={() => void handleCopyMarkdown()}
        onExportMarkdown={() => void handleExportMarkdown()}
        onExportHtml={() => void handleExportHtml()}
        onExportPdf={() => void handleExportPdf()}
      />

      {viewMode === 'rendered' ? (
        <ReaderWebView
          ref={webViewRef}
          html={html}
          onMessage={handleWebViewMessage}
        />
      ) : (
        <SourceView
          content={note.content}
          fontSize={fontSize}
          direction={direction}
        />
      )}

      <SelectionToolbar
        visible={viewMode === 'rendered' && selection !== null}
        onPickColor={(color) => {
          if (selection) void handleCreateHighlight(selection, color, null);
        }}
        onComment={() => {
          if (selection) {
            setCommentEditorTarget({ pendingSelection: selection });
          }
        }}
        onCopySelectionMd={() => {
          if (!selection) return;
          void Clipboard.setStringAsync(selection.exact).then(() => {
            setSelection(null);
            webViewRef.current?.sendMessage({ type: 'CLEAR_SELECTION' });
            showToast('Selection copied');
          });
        }}
        onDismiss={() => {
          setSelection(null);
          webViewRef.current?.sendMessage({ type: 'CLEAR_SELECTION' });
        }}
      />

      <HighlightPopup
        highlight={editingHighlight}
        onChangeColor={(hlId, color) => void handleUpdateHighlightColor(hlId, color)}
        onSaveComment={(hlId, comment) =>
          void handleUpdateHighlightComment(hlId, comment)
        }
        onOpenFullEditor={(hl) => setCommentEditorTarget({ highlight: hl })}
        onDelete={(hlId) => void handleDeleteHighlight(hlId)}
        onClose={() => setEditingHighlight(null)}
      />

      <CommentEditorModal
        visible={commentEditorTarget !== null}
        quotedText={
          commentEditorTarget?.highlight?.exact ??
          commentEditorTarget?.pendingSelection?.exact ??
          ''
        }
        initialComment={commentEditorTarget?.highlight?.comment ?? ''}
        isExisting={Boolean(commentEditorTarget?.highlight)}
        onAutosave={(comment) => {
          if (commentEditorTarget?.highlight) {
            void handleUpdateHighlightComment(
              commentEditorTarget.highlight.id,
              comment,
            );
          }
        }}
        onSave={(comment) => {
          if (commentEditorTarget?.highlight) {
            void handleUpdateHighlightComment(
              commentEditorTarget.highlight.id,
              comment,
            );
          } else if (commentEditorTarget?.pendingSelection) {
            void handleCreateHighlight(
              commentEditorTarget.pendingSelection,
              'yellow',
              comment,
            );
          }
        }}
        onClose={() => setCommentEditorTarget(null)}
      />

      <TocPanel
        visible={tocVisible}
        headings={headings}
        activeHeadingId={activeHeadingId}
        onSelectHeading={(headingId) => {
          if (viewMode !== 'rendered') setViewMode('rendered');
          webViewRef.current?.sendMessage({
            type: 'SCROLL_TO_HEADING',
            headingId,
          });
        }}
        onCopySection={(headingId) => void handleCopySection(headingId)}
        onClose={() => setTocVisible(false)}
      />

      <NotesPanel
        visible={notesVisible}
        items={matchedHighlights}
        onGoTo={(hlId) => {
          if (viewMode !== 'rendered') setViewMode('rendered');
          webViewRef.current?.sendMessage({
            type: 'SCROLL_TO_HIGHLIGHT',
            highlightId: hlId,
          });
        }}
        onEdit={(hl) => {
          setNotesVisible(false);
          setEditingHighlight(hl);
        }}
        onOpenEditor={(hl) => {
          setNotesVisible(false);
          setCommentEditorTarget({ highlight: hl });
        }}
        onDelete={(hlId) => void handleDeleteHighlight(hlId)}
        onCopyAllNotes={() => {
          const md = buildNotesSummaryMarkdown(note.title, highlights);
          void Clipboard.setStringAsync(md).then(() =>
            showToast('Highlights copied as Markdown'),
          );
        }}
        onClose={() => setNotesVisible(false)}
      />

      <MovePicker
        visible={moveOpen}
        itemTitle={note.title}
        excludeIds={[]}
        onSelect={async (targetFolderId) => {
          await moveItem('note', note.id, targetFolderId);
          setMoveOpen(false);
          showToast('Note moved');
        }}
        onCancel={() => setMoveOpen(false)}
      />

      <ConfirmDialog
        visible={deleteOpen}
        title={`Delete "${note.title}"?`}
        message="This permanently deletes this note and its highlights. This cannot be undone."
        onConfirm={async () => {
          await deleteNote(note.id);
          setDeleteOpen(false);
          router.back();
        }}
        onCancel={() => setDeleteOpen(false)}
      />

      <ConfirmDialog
        visible={pendingLink !== null}
        title="Open in browser?"
        message="This link leaves MindBox and needs internet:"
        linkPreview={pendingLink ?? ''}
        confirmLabel="Open"
        confirmTone="primary"
        onConfirm={() => {
          const url = pendingLink;
          setPendingLink(null);
          if (url) void Linking.openURL(url);
        }}
        onCancel={() => setPendingLink(null)}
      />

      <Toast
        visible={toast !== null}
        message={toast?.message ?? ''}
        actionLabel={toast?.actionLabel}
        onAction={toast?.onAction}
      />
      </View>
    </ScreenTransition>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loading: { padding: 20, textAlign: 'center', marginTop: 40, fontSize: 16 },
});
