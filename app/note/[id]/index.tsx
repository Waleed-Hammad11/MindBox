import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Feather } from '@expo/vector-icons';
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
  extractSectionMarkdown,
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
  type ToastTone,
} from '../../../src/components';
import {
  matchHighlights,
  SelectionToolbar,
  HighlightPopup,
  CommentEditorModal,
  NotesPanel,
} from '../../../src/highlights';
import {
  prepareRenderedNoteHtml,
  themeToCssVars,
  ReaderWebView,
  SourceView,
  TocPanel,
  ReaderTopBar,
  getScrollPosition,
  saveScrollPosition,
  type AppToReaderMessage,
  type HtmlViewerMode,
  type PreparedRenderedNote,
  type ReaderWebViewHandle,
  type ReaderToAppMessage,
  type SelectionPayload,
  type TocHeading,
  type ViewMode,
} from '../../../src/reader';

const DIRECTION_ORDER: Direction[] = ['auto', 'rtl', 'ltr'];
const LARGE_NOTE_ASYNC_THRESHOLD = 50_000;
const READY_TIMEOUT_MS = 8_000;
const EMPTY_EXCLUDE_IDS: string[] = [];

async function copyTextSafely(value: string): Promise<boolean> {
  try {
    const result = await Clipboard.setStringAsync(value);
    return result !== false;
  } catch {
    return false;
  }
}

export default function ReaderScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { id, imported } = useLocalSearchParams<{ id: string; imported?: string }>();

  const { note, notFound, loadError, loadNote, clearError } = useNoteStore();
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
  const [htmlMode, setHtmlMode] = useState<HtmlViewerMode>('reader');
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

  const [prepared, setPrepared] = useState<
    (PreparedRenderedNote & { renderId: string }) | null
  >(null);
  const [preparing, setPreparing] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [renderRetryTick, setRenderRetryTick] = useState(0);
  const [loadRetryTick, setLoadRetryTick] = useState(0);

  const [pendingLink, setPendingLink] = useState<string | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    tone: ToastTone;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);

  const webViewRef = useRef<ReaderWebViewHandle | null>(null);
  const webViewReadyRef = useRef(false);
  const activeRenderIdRef = useRef<string | undefined>(undefined);
  const activeScrollRatioRef = useRef(0);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readyWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestScrollRef = useRef(0);
  const hasLoadedCleanlyRef = useRef(false);
  const loadSeqRef = useRef(0);
  const renderSeqRef = useRef(0);
  const lastModeNoteIdRef = useRef<string | null>(null);
  const pendingCommandRef = useRef<{
    noteId: string;
    message: AppToReaderMessage;
  } | null>(null);

  const latestThemeRef = useRef(theme);
  const latestThemeModeRef = useRef(themeMode);
  const latestFontSizeRef = useRef(fontSize);
  const latestDirectionRef = useRef(direction);
  const initialHighlightsRef = useRef<Highlight[]>([]);
  const latestHighlightsRef = useRef<Highlight[]>([]);
  const shownImportToastRef = useRef(false);
  const skipHtmlReloadContentRef = useRef<string | null>(null);
  const latestNoteRef = useRef(note);
  const latestIdRef = useRef(id);
  const bakedSettingsRef = useRef<{
    isInteractive: boolean;
    themeMode: string;
    fontSize: number;
    direction: Direction;
    highlightsCount: number;
  } | null>(null);

  latestNoteRef.current = note;
  latestIdRef.current = id;
  latestThemeRef.current = theme;
  latestThemeModeRef.current = themeMode;
  latestFontSizeRef.current = fontSize;
  latestDirectionRef.current = direction;
  latestHighlightsRef.current = highlights;

  const showToast = useCallback(
    (
      message: string,
      tone: ToastTone = 'success',
      actionLabel?: string,
      onAction?: () => void,
    ) => {
      setToast({ message, tone, actionLabel, onAction });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setToast(null), 3200);
    },
    [],
  );

  const clearWatchdog = useCallback(() => {
    if (readyWatchdogRef.current !== null) {
      clearTimeout(readyWatchdogRef.current);
      readyWatchdogRef.current = null;
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      let active = true;
      const seq = ++loadSeqRef.current;
      hasLoadedCleanlyRef.current = false;
      webViewReadyRef.current = false;
      activeRenderIdRef.current = undefined;
      clearWatchdog();
      setRenderError(null);
      setInitialScrollRatio(null);

      const db = getDB();
      void Promise.all([
        loadNote(id),
        getScrollPosition(id).catch(() => 0),
        db.getHighlights(id).catch(() => [] as Highlight[]),
      ])
        .then(([, savedRatio, loadedHighlights]) => {
          if (!active || loadSeqRef.current !== seq) return;
          const stateAfterLoad = useNoteStore.getState();
          const loadedOk = !stateAfterLoad.notFound && !stateAfterLoad.loadError;
          hasLoadedCleanlyRef.current = loadedOk;
          latestScrollRef.current = savedRatio;
          activeScrollRatioRef.current = savedRatio;
          initialHighlightsRef.current = loadedHighlights;
          setHighlights(loadedHighlights);
          setProgress(savedRatio);
          setInitialScrollRatio(savedRatio);
        })
        .catch(() => {
          if (!active || loadSeqRef.current !== seq) return;
          setInitialScrollRatio(0);
        });

      return () => {
        active = false;
        clearWatchdog();
        if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        if (hasLoadedCleanlyRef.current) {
          void saveScrollPosition(id, latestScrollRef.current);
        }
      };
    }, [id, loadNote, loadRetryTick, clearWatchdog]),
  );

  // Safe default: HTML notes open in Safe Reader ('reader') unless user opts into Original layout.
  useEffect(() => {
    if (!note) return;
    if (lastModeNoteIdRef.current !== note.id) {
      lastModeNoteIdRef.current = note.id;
      pendingCommandRef.current = null;
      setHtmlMode('reader');
      setViewMode('rendered');
      setRenderError(null);
    }
  }, [note]);

  useEffect(() => {
    if (!note || imported !== '1' || shownImportToastRef.current) return;
    shownImportToastRef.current = true;
    showToast(`Imported "${note.title}"`, 'success');
  }, [note, imported, showToast]);

  // Single-pass note preparation; skipped completely in Source mode and protected against errors.
  useEffect(() => {
    if (viewMode !== 'rendered') {
      clearWatchdog();
      setPreparing(false);
      return;
    }

    if (!note || initialScrollRatio === null) {
      setPrepared(null);
      return;
    }

    if (
      skipHtmlReloadContentRef.current !== null &&
      note.content === skipHtmlReloadContentRef.current
    ) {
      skipHtmlReloadContentRef.current = null;
      return;
    }

    const computePrepared = () => {
      try {
        const targetHtmlMode = note.format === 'html' ? htmlMode : 'reader';
        const isInteractive =
          note.format === 'html' && targetHtmlMode === 'interactive';
        const nextRenderId = `${note.id}:${targetHtmlMode}:${++renderSeqRef.current}`;
        const hasLeadingH1 =
          note.format === 'html'
            ? /<h1\b/i.test(note.content)
            : /^\s*#\s+/m.test(note.content);

        const next = prepareRenderedNoteHtml(note, latestThemeRef.current, {
          fontSize: latestFontSizeRef.current,
          direction: latestDirectionRef.current,
          initialScrollRatio: activeScrollRatioRef.current,
          highlights: isInteractive ? [] : initialHighlightsRef.current,
          includeScript: true,
          includeHeaderStats: false,
          suppressDuplicateTitle: hasLeadingH1,
          htmlMode: targetHtmlMode,
          renderId: nextRenderId,
        });

        bakedSettingsRef.current = {
          isInteractive,
          themeMode: latestThemeModeRef.current,
          fontSize: latestFontSizeRef.current,
          direction: latestDirectionRef.current,
          highlightsCount: isInteractive
            ? 0
            : initialHighlightsRef.current.length,
        };
        webViewReadyRef.current = false;
        activeRenderIdRef.current = nextRenderId;
        setRenderError(null);
        setPrepared({ ...next, renderId: nextRenderId });
        setHeadings(next.headings);
        setActiveHeadingId(next.headings[0]?.id ?? null);
        setPreparing(false);
      } catch (err) {
        clearWatchdog();
        setPreparing(false);
        setPrepared(null);
        setRenderError(
          err instanceof Error
            ? `Unable to prepare document: ${err.message}`
            : 'Unable to prepare document.',
        );
      }
    };

    const isLarge = (note.content?.length ?? 0) >= LARGE_NOTE_ASYNC_THRESHOLD;
    if (!isLarge) {
      computePrepared();
      return;
    }

    let cancelled = false;
    setPreparing(true);
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const rafId = requestAnimationFrame(() => {
      timerId = setTimeout(() => {
        if (!cancelled) computePrepared();
      }, 16);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [
    note?.id,
    note?.title,
    note?.content,
    note?.format,
    initialScrollRatio,
    htmlMode,
    viewMode,
    renderRetryTick,
    clearWatchdog,
  ]);

  // Watchdog: if the WebView never sends READY in rendered mode, surface recovery UI cleanly.
  useEffect(() => {
    clearWatchdog();
    if (
      viewMode !== 'rendered' ||
      preparing ||
      renderError !== null ||
      !prepared?.html
    ) {
      return;
    }
    const expectedRenderId = prepared.renderId;
    readyWatchdogRef.current = setTimeout(() => {
      if (
        !webViewReadyRef.current &&
        activeRenderIdRef.current === expectedRenderId
      ) {
        setRenderError(
          'Document viewer timed out before becoming ready. You can retry, open Reading view, or view raw source.',
        );
      }
    }, READY_TIMEOUT_MS);

    return () => clearWatchdog();
  }, [
    viewMode,
    preparing,
    renderError,
    prepared?.renderId,
    prepared?.html,
    clearWatchdog,
  ]);

  const hasHtmlScripts = useMemo(
    () =>
      Boolean(
        note?.format === 'html' &&
          /<script\b|\bon[a-z]+\s*=/i.test(note.content),
      ),
    [note?.format, note?.content],
  );

  const sourceLineCount = useMemo(
    () => (note?.content ? note.content.split('\n').length : 0),
    [note?.content],
  );

  const isOriginalMode =
    note?.format === 'html' &&
    viewMode === 'rendered' &&
    htmlMode === 'interactive';

  const matchedHighlights = useMemo(() => {
    if (highlights.length === 0 || viewMode !== 'rendered' || isOriginalMode) {
      return highlights.map((h) => ({ highlight: h, start: 0, end: 0, found: true }));
    }
    return matchHighlights(prepared?.plainText ?? '', highlights);
  }, [prepared?.plainText, highlights, viewMode, isOriginalMode]);

  const pushHighlightsToWebView = useCallback((list: Highlight[]) => {
    if (
      !webViewReadyRef.current ||
      (latestNoteRef.current?.format === 'html' &&
        bakedSettingsRef.current?.isInteractive)
    ) {
      return;
    }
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
    if (
      !webViewReadyRef.current ||
      bakedSettingsRef.current?.isInteractive
    ) {
      return;
    }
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
    try {
      const next = await getDB().getHighlights(id);
      setHighlights(next);
    } catch {
      showToast('Failed to refresh highlights', 'error');
    }
  }, [id, showToast]);

  const handleCreateHighlight = async (
    sel: SelectionPayload,
    color: HighlightColor,
    comment: string | null = null,
  ) => {
    if (!id) return;
    try {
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
    } catch {
      showToast('Could not save highlight', 'error');
    }
  };

  const handleUpdateHighlightColor = async (
    hlId: string,
    color: HighlightColor,
  ) => {
    try {
      await getDB().updateHighlight(hlId, { color });
      setEditingHighlight((prev) =>
        prev && prev.id === hlId ? { ...prev, color } : prev,
      );
      await reloadHighlights();
    } catch {
      showToast('Could not update highlight color', 'error');
    }
  };

  const handleUpdateHighlightComment = async (
    hlId: string,
    comment: string | null,
  ) => {
    try {
      await getDB().updateHighlight(hlId, { comment });
      await reloadHighlights();
    } catch {
      showToast('Could not save comment', 'error');
    }
  };

  const handleDeleteHighlight = async (hlId: string) => {
    try {
      await getDB().deleteHighlight(hlId);
      await reloadHighlights();
      showToast('Highlight removed', 'info');
    } catch {
      showToast('Could not delete highlight', 'error');
    }
  };

  // Stable callback (uses refs) so ReaderWebView memoization stays intact across scroll & state changes.
  const handleWebViewMessage = useCallback(
    (msg: ReaderToAppMessage) => {
      if (
        msg.renderId !== undefined &&
        activeRenderIdRef.current !== undefined &&
        msg.renderId !== activeRenderIdRef.current
      ) {
        return;
      }

      switch (msg.type) {
        case 'READY': {
          clearWatchdog();
          webViewReadyRef.current = true;
          const baked = bakedSettingsRef.current;

          if (!baked?.isInteractive) {
            if (!baked || baked.themeMode !== latestThemeModeRef.current) {
              webViewRef.current?.sendMessage({
                type: 'SET_THEME',
                mode: latestThemeModeRef.current,
                cssVars: themeToCssVars(latestThemeRef.current),
              });
            }
            if (!baked || baked.fontSize !== latestFontSizeRef.current) {
              webViewRef.current?.sendMessage({
                type: 'SET_FONT_SIZE',
                percent: latestFontSizeRef.current,
              });
            }
            if (!baked || baked.direction !== latestDirectionRef.current) {
              webViewRef.current?.sendMessage({
                type: 'SET_DIRECTION',
                direction: latestDirectionRef.current,
              });
            }
            if (
              !baked ||
              baked.highlightsCount !== latestHighlightsRef.current.length
            ) {
              pushHighlightsToWebView(latestHighlightsRef.current);
            }
          } else {
            if (latestFontSizeRef.current !== 100) {
              webViewRef.current?.sendMessage({
                type: 'SET_FONT_SIZE',
                percent: latestFontSizeRef.current,
              });
            }
            if (latestDirectionRef.current !== 'auto') {
              webViewRef.current?.sendMessage({
                type: 'SET_DIRECTION',
                direction: latestDirectionRef.current,
              });
            }
          }

          const queued = pendingCommandRef.current;
          if (queued && queued.noteId === latestIdRef.current) {
            pendingCommandRef.current = null;
            setTimeout(() => {
              webViewRef.current?.sendMessage(queued.message);
            }, 30);
          }
          break;
        }
        case 'TOC':
          setHeadings(msg.headings);
          break;
        case 'ACTIVE_HEADING':
          setActiveHeadingId(msg.headingId);
          break;
        case 'SCROLL_PROGRESS': {
          latestScrollRef.current = msg.progress;
          activeScrollRatioRef.current = msg.progress;
          setProgress(msg.progress);
          const noteId = latestIdRef.current;
          if (noteId) {
            if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
            scrollTimerRef.current = setTimeout(() => {
              void saveScrollPosition(noteId, msg.progress);
            }, 300);
          }
          break;
        }
        case 'SELECTION':
          setSelection(msg.payload);
          break;
        case 'SELECTION_CLEARED':
          setSelection((prev) => (prev === null ? prev : null));
          break;
        case 'HIGHLIGHT_TAPPED': {
          const found = latestHighlightsRef.current.find(
            (h) => h.id === msg.highlightId,
          );
          if (found) setEditingHighlight(found);
          break;
        }
        case 'COPY_CODE':
          void copyTextSafely(msg.code).then((ok) =>
            showToast(
              ok ? 'Code copied' : 'Failed to copy code to clipboard',
              ok ? 'success' : 'error',
            ),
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
            void getDB()
              .updateNote(currentNote.id, { content: nextContent })
              .catch(() => showToast('Failed to save checkbox change', 'error'));
          }
          break;
        }
      }
    },
    [clearWatchdog, pushHighlightsToWebView, showToast],
  );

  const handleWebViewError = useCallback(
    (reason: string) => {
      clearWatchdog();
      webViewReadyRef.current = false;
      setRenderError(reason || 'Document viewer crashed or stopped responding.');
    },
    [clearWatchdog],
  );

  const handleCycleDirection = () => {
    const idx = DIRECTION_ORDER.indexOf(direction);
    const next = DIRECTION_ORDER[(idx + 1) % DIRECTION_ORDER.length];
    void setDirection(next);
  };

  const handleCopyMarkdown = async () => {
    if (!note) return;
    const ok = await copyNoteAsMarkdown(note, highlights);
    showToast(
      ok ? 'Copied as Markdown' : 'Copy to clipboard failed',
      ok ? 'success' : 'error',
    );
  };

  const handleCopyRawSource = async () => {
    if (!note) return;
    const ok = await copyTextSafely(note.content);
    showToast(
      ok
        ? note.format === 'html'
          ? 'Raw HTML copied'
          : 'Full source copied'
        : 'Copy to clipboard failed',
      ok ? 'success' : 'error',
    );
  };

  const handleExportMarkdown = async () => {
    if (!note) return;
    const filename = `${sanitizeFilename(note.title)}.md`;
    try {
      await exportNoteAsMarkdown(note, highlights);
      showToast(`Saved ${filename}`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Export failed',
        'error',
      );
    }
  };

  const handleExportHtml = async () => {
    if (!note) return;
    const filename = `${sanitizeFilename(note.title)}.html`;
    try {
      await exportNoteAsHtml(note, theme, { fontSize, direction, highlights });
      showToast(`Saved ${filename}`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Export failed',
        'error',
      );
    }
  };

  const handleExportPdf = async () => {
    if (!note) return;
    try {
      await exportNoteAsPdf(note, theme, { fontSize, direction, highlights });
      showToast('PDF ready', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'PDF export failed',
        'error',
      );
    }
  };

  const handleCopySection = async (headingId: string) => {
    if (!note) return;
    const section = extractSectionMarkdown(note, headings, headingId);
    if (!section) {
      showToast('Section text unavailable to copy', 'warning');
      return;
    }
    const ok = await copyTextSafely(section);
    showToast(
      ok
        ? note.format === 'html'
          ? 'Section copied'
          : 'Section copied as Markdown'
        : 'Copy to clipboard failed',
      ok ? 'success' : 'error',
    );
  };

  const dispatchReaderJump = useCallback(
    (
      message: AppToReaderMessage,
      options: { forceReading?: boolean } = {},
    ) => {
      if (!note) return;
      const needsModeSwitch =
        viewMode !== 'rendered' ||
        Boolean(options.forceReading && htmlMode !== 'reader');

      if (!needsModeSwitch && webViewReadyRef.current && webViewRef.current) {
        webViewRef.current.sendMessage(message);
        return;
      }

      pendingCommandRef.current = { noteId: note.id, message };
      webViewReadyRef.current = false;
      setRenderError(null);
      if (options.forceReading && htmlMode !== 'reader') {
        setHtmlMode('reader');
      }
      if (viewMode !== 'rendered') {
        setViewMode('rendered');
      }
    },
    [note, viewMode, htmlMode],
  );

  const renderFallbackHeader = (titleText: string) => (
    <View
      style={[
        styles.fallbackHeader,
        {
          paddingTop: insets.top + 8,
          backgroundColor: theme.surface,
          borderBottomColor: theme.border,
        },
      ]}
    >
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Go back"
        onPress={() => router.back()}
        style={styles.fallbackBackBtn}
      >
        <Feather name="chevron-left" size={24} color={theme.text} />
      </TouchableOpacity>
      <Text
        numberOfLines={1}
        style={[styles.fallbackHeaderTitle, { color: theme.text }]}
      >
        {titleText}
      </Text>
    </View>
  );

  if (notFound) {
    return (
      <ScreenTransition
        direction="horizontal"
        style={{ backgroundColor: theme.background }}
      >
        <View style={[styles.container, { backgroundColor: theme.background }]}>
          {renderFallbackHeader('Note not found')}
          <NoteNotFound onBackHome={() => router.replace('/')} />
        </View>
      </ScreenTransition>
    );
  }

  if (loadError && !note) {
    return (
      <ScreenTransition
        direction="horizontal"
        style={{ backgroundColor: theme.background }}
      >
        <View style={[styles.container, { backgroundColor: theme.background }]}>
          {renderFallbackHeader('Could not open note')}
          <View style={styles.recoveryBox}>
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
                  setLoadRetryTick((t) => t + 1);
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

  if (!note || initialScrollRatio === null) {
    return (
      <ScreenTransition
        direction="horizontal"
        style={{ backgroundColor: theme.background }}
      >
        <View style={[styles.container, { backgroundColor: theme.background }]}>
          {renderFallbackHeader('Opening note…')}
          <View style={styles.preparingBox}>
            <ActivityIndicator size="large" color={theme.accent} />
            <Text style={[styles.preparingText, { color: theme.muted }]}>
              Opening note...
            </Text>
          </View>
        </View>
      </ScreenTransition>
    );
  }

  return (
    <ScreenTransition
      direction="horizontal"
      style={{ backgroundColor: theme.background }}
    >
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
            setRenderError(null);
            if (m === 'source') {
              webViewReadyRef.current = false;
            }
            setViewMode(m);
          }}
          isHtmlNote={note.format === 'html'}
          htmlMode={htmlMode}
          onChangeHtmlMode={(nextMode) => {
            webViewReadyRef.current = false;
            setSelection(null);
            setRenderError(null);
            setHtmlMode(nextMode);
          }}
          hasHtmlScripts={hasHtmlScripts}
          sourceLineCount={sourceLineCount}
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
          onSelectDirection={(dir) => void setDirection(dir)}
          themeMode={themeMode}
          onSelectTheme={(mode) => void setTheme(mode)}
          onCopyMarkdown={() => void handleCopyMarkdown()}
          onCopySource={() => void handleCopyRawSource()}
          onExportMarkdown={() => void handleExportMarkdown()}
          onExportHtml={() => void handleExportHtml()}
          onExportPdf={() => void handleExportPdf()}
        />

        {viewMode === 'rendered' ? (
          renderError ? (
            <View style={styles.recoveryBox}>
              <View
                style={[
                  styles.recoveryIconWrap,
                  { backgroundColor: theme.callout, borderColor: theme.border },
                ]}
              >
                <Feather name="alert-triangle" size={26} color={theme.h4} />
              </View>
              <Text style={[styles.recoveryTitle, { color: theme.text }]}>
                Viewer interrupted
              </Text>
              <Text style={[styles.recoveryMessage, { color: theme.muted }]}>
                {renderError}
              </Text>
              <View style={styles.recoveryActions}>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => {
                    webViewReadyRef.current = false;
                    setRenderError(null);
                    setRenderRetryTick((t) => t + 1);
                  }}
                  style={[styles.recoveryBtn, { backgroundColor: theme.accent }]}
                >
                  <Text
                    style={[styles.recoveryBtnText, { color: theme.onAccent }]}
                  >
                    Retry
                  </Text>
                </TouchableOpacity>
                {note.format === 'html' && htmlMode !== 'reader' ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => {
                      webViewReadyRef.current = false;
                      setRenderError(null);
                      setHtmlMode('reader');
                    }}
                    style={[
                      styles.recoverySecondaryBtn,
                      { backgroundColor: theme.panel2, borderColor: theme.border },
                    ]}
                  >
                    <Text style={[styles.recoveryBtnText, { color: theme.text }]}>
                      Open in Reading
                    </Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => {
                    webViewReadyRef.current = false;
                    setRenderError(null);
                    setViewMode('source');
                  }}
                  style={[
                    styles.recoverySecondaryBtn,
                    { backgroundColor: theme.panel2, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.recoveryBtnText, { color: theme.text }]}>
                    View Source
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : preparing || !prepared?.html ? (
            <View style={styles.preparingBox}>
              <ActivityIndicator size="large" color={theme.accent} />
              <Text style={[styles.preparingText, { color: theme.muted }]}>
                Preparing document...
              </Text>
            </View>
          ) : (
            <ReaderWebView
              ref={webViewRef}
              html={prepared.html}
              renderId={prepared.renderId}
              allowScriptsSandbox={isOriginalMode}
              onMessage={handleWebViewMessage}
              onLoadError={handleWebViewError}
            />
          )
        ) : (
          <SourceView
            content={note.content}
            fontSize={fontSize}
            direction={direction}
            onCopyFullSource={() => void handleCopyRawSource()}
            onScrollProgress={(ratio) => setProgress(ratio)}
          />
        )}

        <SelectionToolbar
          visible={
            viewMode === 'rendered' &&
            !isOriginalMode &&
            selection !== null
          }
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
            void copyTextSafely(selection.exact).then((ok) => {
              setSelection(null);
              webViewRef.current?.sendMessage({ type: 'CLEAR_SELECTION' });
              showToast(
                ok ? 'Selection copied' : 'Failed to copy selection',
                ok ? 'success' : 'error',
              );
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
          unsupportedModeReason={
            isOriginalMode
              ? "Outline follows headings detected in the author's layout."
              : viewMode === 'source'
                ? 'Selecting a heading opens Reading view and jumps there.'
                : null
          }
          onSelectHeading={(headingId) =>
            dispatchReaderJump({ type: 'SCROLL_TO_HEADING', headingId })
          }
          onCopySection={(headingId) => void handleCopySection(headingId)}
          onClose={() => setTocVisible(false)}
        />

        <NotesPanel
          visible={notesVisible}
          items={matchedHighlights}
          unsupportedInOriginal={isOriginalMode}
          onSwitchToReading={() => {
            webViewReadyRef.current = false;
            setSelection(null);
            setRenderError(null);
            setHtmlMode('reader');
            setViewMode('rendered');
            setNotesVisible(false);
          }}
          onGoTo={(hlId) =>
            dispatchReaderJump(
              { type: 'SCROLL_TO_HIGHLIGHT', highlightId: hlId },
              { forceReading: true },
            )
          }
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
            void copyTextSafely(md).then((ok) =>
              showToast(
                ok
                  ? 'Highlights copied as Markdown'
                  : 'Copy to clipboard failed',
                ok ? 'success' : 'error',
              ),
            );
          }}
          onClose={() => setNotesVisible(false)}
        />

        <MovePicker
          visible={moveOpen}
          itemTitle={note.title}
          excludeIds={EMPTY_EXCLUDE_IDS}
          onSelect={async (targetFolderId) => {
            try {
              await moveItem('note', note.id, targetFolderId);
              setMoveOpen(false);
              showToast('Note moved', 'success');
            } catch {
              showToast('Could not move note', 'error');
            }
          }}
          onCancel={() => setMoveOpen(false)}
        />

        <ConfirmDialog
          visible={deleteOpen}
          title={`Delete "${note.title}"?`}
          message="This permanently deletes this note and its highlights. This cannot be undone."
          onConfirm={async () => {
            try {
              await deleteNote(note.id);
              setDeleteOpen(false);
              router.back();
            } catch {
              setDeleteOpen(false);
              showToast('Could not delete note', 'error');
            }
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
  fallbackHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  fallbackBackBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fallbackHeaderTitle: {
    flex: 1,
    fontSize: 16.5,
    fontWeight: '700',
  },
  preparingBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    padding: 24,
  },
  preparingText: {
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
});
