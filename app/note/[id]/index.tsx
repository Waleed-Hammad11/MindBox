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
import type {
  Direction,
  Highlight,
  HighlightColor,
  Note,
} from '../../../src/data/types';
import { useTheme } from '../../../src/theme';
import {
  useNoteStore,
  useSettingsStore,
  useFolderStore,
  getDB,
} from '../../../src/state';
import { useToast } from '../../../src/hooks/useToast';
import { useAutoHideHeader } from '../../../src/hooks/useAutoHideHeader';
import { useResolvedNote } from '../../../src/data/markdown-images';
import {
  extractSectionMarkdown,
  renderCommentToHtml,
} from '../../../src/domain/markdown';
import { maskHtmlBlocks } from '../../../src/domain/markdown/sanitize';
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
  buildAllHighlightsShareText,
  buildQuoteShareText,
} from '../../../src/data/share-outgoing';
import {
  CollapsibleHeader,
  ConfirmDialog,
  MovePicker,
  ShareSheet,
  type ShareSheetPayload,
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

function getHighlightsSignature(list: Highlight[]): string {
  return list
    .map((h) => `${h.id}:${h.color}:${h.comment ?? ''}`)
    .join('|');
}

function hasLeadingH1InNote(
  format: 'markdown' | 'html',
  content: string,
): boolean {
  if (!content) return false;
  const { masked } = maskHtmlBlocks(content, { includeCode: true });
  if (format === 'html') {
    return /<h1\b/i.test(masked);
  }
  const lines = masked.split('\n');
  let fenceChar: '`' | '~' | null = null;
  let fenceLen = 0;
  for (const rawLine of lines) {
    const line = rawLine.replace(/\r$/, '');
    if (fenceChar) {
      const closeMatch = line.match(/^\s{0,3}(`+|~+)\s*$/);
      if (
        closeMatch &&
        closeMatch[1][0] === fenceChar &&
        closeMatch[1].length >= fenceLen
      ) {
        fenceChar = null;
        fenceLen = 0;
      }
      continue;
    }
    const fenceMatch = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (
      fenceMatch &&
      !(fenceMatch[1][0] === '`' && fenceMatch[2].includes('`'))
    ) {
      fenceChar = fenceMatch[1][0] as '`' | '~';
      fenceLen = fenceMatch[1].length;
      continue;
    }
    if (/^\s{0,3}#\s+\S/.test(line) || /<h1\b/i.test(line)) {
      return true;
    }
  }
  return false;
}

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

  const { note, notFound, loadError, loadNote, saveNoteContent, clearError } =
    useNoteStore();
  const { moveItem, deleteNote } = useFolderStore();
  const {
    theme: themeMode,
    fontSize,
    direction,
    setTheme,
    setFontSize,
    setDirection,
  } = useSettingsStore();
  const { toast, showToast } = useToast(3200);

  const [prevId, setPrevId] = useState(id);
  const [retainedNote, setRetainedNote] = useState<Note | null>(null);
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
    (PreparedRenderedNote & { renderId: string; sourceKey: string }) | null
  >(null);
  const [preparing, setPreparing] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [renderRetryTick, setRenderRetryTick] = useState(0);

  const [pendingLink, setPendingLink] = useState<string | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [sharePayload, setSharePayload] = useState<ShareSheetPayload | null>(null);

  if (prevId !== id) {
    setPrevId(id);
    setRetainedNote(null);
    setInitialScrollRatio(null);
    setPrepared(null);
    setRenderError(null);
    setPreparing(false);
    setViewMode('rendered');
    setSelection(null);
    setSharePayload(null);
  } else if (note && note.id === id && note !== retainedNote) {
    setRetainedNote(note);
  }

  const activeNote =
    notFound || (loadError && !note)
      ? null
      : note && note.id === id
        ? note
        : retainedNote && retainedNote.id === id
          ? retainedNote
          : null;
  const resolvedRenderNote = useResolvedNote(activeNote);

  const hasReaderOverlay =
    tocVisible ||
    notesVisible ||
    moveOpen ||
    deleteOpen ||
    sharePayload !== null ||
    selection !== null ||
    editingHighlight !== null ||
    commentEditorTarget !== null ||
    pendingLink !== null;

  const { headerHidden, onScrollY, resetHeader } = useAutoHideHeader({
    hasOpenOverlay: hasReaderOverlay,
  });
  const onScrollYRef = useRef(onScrollY);
  useEffect(() => {
    onScrollYRef.current = onScrollY;
  }, [onScrollY]);

  const webViewRef = useRef<ReaderWebViewHandle | null>(null);
  const webViewReadyRef = useRef(false);
  const activeRenderIdRef = useRef<string | undefined>(undefined);
  const activeScrollRatioRef = useRef(0);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
  const latestNoteRef = useRef(activeNote);
  const latestIdRef = useRef(id);
  const initialScrollRatioRef = useRef(initialScrollRatio);
  const preparedSourceKeyRef = useRef<string | null>(null);
  const viewModeRef = useRef<ViewMode>(viewMode);
  const isScreenFocusedRef = useRef(true);
  const bakedSettingsRef = useRef<{
    isInteractive: boolean;
    themeMode: string;
    fontSize: number;
    direction: Direction;
    highlightsSignature: string;
  } | null>(null);

  useEffect(() => {
    latestNoteRef.current = activeNote;
    latestIdRef.current = id;
    latestThemeRef.current = theme;
    latestThemeModeRef.current = themeMode;
    latestFontSizeRef.current = fontSize;
    latestDirectionRef.current = direction;
    latestHighlightsRef.current = highlights;
    initialScrollRatioRef.current = initialScrollRatio;
    preparedSourceKeyRef.current = prepared?.sourceKey ?? null;
    viewModeRef.current = viewMode;
  }, [
    activeNote,
    id,
    theme,
    themeMode,
    fontSize,
    direction,
    highlights,
    initialScrollRatio,
    prepared?.sourceKey,
    viewMode,
  ]);

  const clearWatchdog = useCallback(() => {
    if (readyWatchdogRef.current !== null) {
      clearTimeout(readyWatchdogRef.current);
      readyWatchdogRef.current = null;
    }
  }, []);

  const runSessionLoad = useCallback(
    (targetId: string) => {
      const seq = ++loadSeqRef.current;
      hasLoadedCleanlyRef.current = false;
      clearWatchdog();
      setRenderError(null);

      const db = getDB();
      void Promise.all([
        loadNote(targetId),
        getScrollPosition(targetId).catch(() => 0),
        db.getHighlights(targetId).catch(() => [] as Highlight[]),
      ])
        .then(([, savedRatio, loadedHighlights]) => {
          if (!isScreenFocusedRef.current || loadSeqRef.current !== seq) {
            return;
          }
          const stateAfterLoad = useNoteStore.getState();
          const loadedOk =
            !stateAfterLoad.notFound && !stateAfterLoad.loadError;
          hasLoadedCleanlyRef.current = loadedOk;
          initialHighlightsRef.current = loadedHighlights;
          setHighlights(loadedHighlights);
          if (initialScrollRatioRef.current === null) {
            latestScrollRef.current = savedRatio;
            activeScrollRatioRef.current = savedRatio;
            setProgress(savedRatio);
            setInitialScrollRatio(savedRatio);
          }
        })
        .catch(() => {
          if (!isScreenFocusedRef.current || loadSeqRef.current !== seq) {
            return;
          }
          if (initialScrollRatioRef.current === null) {
            setInitialScrollRatio(0);
          }
        });
    },
    [loadNote, clearWatchdog],
  );

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      isScreenFocusedRef.current = true;
      runSessionLoad(id);

      return () => {
        isScreenFocusedRef.current = false;
        clearWatchdog();
        if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
        if (hasLoadedCleanlyRef.current) {
          void saveScrollPosition(id, latestScrollRef.current);
        }
      };
    }, [id, runSessionLoad, clearWatchdog]),
  );

  // HTML notes open in Original ('interactive') layout; Markdown notes open in Reading ('reader') view.
  useEffect(() => {
    if (!activeNote) return;
    if (lastModeNoteIdRef.current !== activeNote.id) {
      lastModeNoteIdRef.current = activeNote.id;
      pendingCommandRef.current = null;
      setHtmlMode(activeNote.format === 'html' ? 'interactive' : 'reader');
      setViewMode('rendered');
      setRenderError(null);
    }
  }, [activeNote]);

  useEffect(() => {
    if (!activeNote || imported !== '1' || shownImportToastRef.current) return;
    shownImportToastRef.current = true;
    showToast(`Imported "${activeNote.title}"`, { tone: 'success' });
  }, [activeNote, imported, showToast]);

  const activeId = activeNote?.id;
  const activeTitle = activeNote?.title ?? '';
  const activeContent = resolvedRenderNote?.content ?? activeNote?.content ?? '';
  const activeFormat = activeNote?.format;

  // Single-pass note preparation cached across Original/Reading <-> Source toggles and unchanged Edit -> Back.
  useEffect(() => {
    if (!activeId || !activeFormat || initialScrollRatio === null) {
      return;
    }

    if (
      skipHtmlReloadContentRef.current !== null &&
      activeContent === skipHtmlReloadContentRef.current
    ) {
      skipHtmlReloadContentRef.current = null;
      return;
    }

    const targetHtmlMode = activeFormat === 'html' ? htmlMode : 'reader';
    const nextSourceKey = `${activeId}::${activeFormat}::${targetHtmlMode}::${renderRetryTick}::${activeTitle}::${activeContent}`;
    if (preparedSourceKeyRef.current === nextSourceKey) {
      return;
    }

    const computePrepared = () => {
      try {
        const isInteractive =
          activeFormat === 'html' && targetHtmlMode === 'interactive';
        const nextRenderId = `${activeId}:${targetHtmlMode}:${++renderSeqRef.current}`;
        const hasLeadingH1 = hasLeadingH1InNote(activeFormat, activeContent);

        const next = prepareRenderedNoteHtml(
          {
            title: activeTitle,
            format: activeFormat,
            content: activeContent,
          },
          latestThemeRef.current,
          {
            fontSize: latestFontSizeRef.current,
            direction: latestDirectionRef.current,
            initialScrollRatio: activeScrollRatioRef.current,
            highlights: isInteractive ? [] : initialHighlightsRef.current,
            includeScript: true,
            includeHeaderStats: false,
            suppressDuplicateTitle: hasLeadingH1,
            htmlMode: targetHtmlMode,
            renderId: nextRenderId,
          },
        );

        bakedSettingsRef.current = {
          isInteractive,
          themeMode: latestThemeModeRef.current,
          fontSize: latestFontSizeRef.current,
          direction: latestDirectionRef.current,
          highlightsSignature: isInteractive
            ? ''
            : getHighlightsSignature(initialHighlightsRef.current),
        };
        webViewReadyRef.current = false;
        activeRenderIdRef.current = nextRenderId;
        preparedSourceKeyRef.current = nextSourceKey;
        setRenderError(null);
        setPrepared({
          ...next,
          renderId: nextRenderId,
          sourceKey: nextSourceKey,
        });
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

    const isLarge = activeContent.length >= LARGE_NOTE_ASYNC_THRESHOLD;
    if (!isLarge) {
      computePrepared();
      return;
    }

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const rafId = requestAnimationFrame(() => {
      if (cancelled) return;
      setPreparing(true);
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
    activeId,
    activeTitle,
    activeContent,
    activeFormat,
    initialScrollRatio,
    htmlMode,
    renderRetryTick,
    clearWatchdog,
  ]);

  // Watchdog: arms only when visible in rendered mode and WebView has not yet signaled READY.
  useEffect(() => {
    clearWatchdog();
    if (
      viewMode !== 'rendered' ||
      preparing ||
      renderError !== null ||
      !prepared?.html ||
      webViewReadyRef.current
    ) {
      return;
    }
    const expectedRenderId = prepared.renderId;
    readyWatchdogRef.current = setTimeout(() => {
      if (
        !webViewReadyRef.current &&
        viewModeRef.current === 'rendered' &&
        activeRenderIdRef.current === expectedRenderId
      ) {
        setRenderError(
          'Document viewer timed out before becoming ready. You can retry or view raw source.',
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

  const sourceLineCount = useMemo(
    () => (activeContent ? activeContent.split('\n').length : 0),
    [activeContent],
  );

  const isOriginalMode =
    activeNote?.format === 'html' && htmlMode === 'interactive';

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
      showToast('Failed to refresh highlights', { tone: 'error' });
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
      showToast('Could not save highlight', { tone: 'error' });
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
      showToast('Could not update highlight color', { tone: 'error' });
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
      showToast('Could not save comment', { tone: 'error' });
    }
  };

  const handleDeleteHighlight = async (hlId: string) => {
    try {
      await getDB().deleteHighlight(hlId);
      await reloadHighlights();
      showToast('Highlight removed', { tone: 'info' });
    } catch {
      showToast('Could not delete highlight', { tone: 'error' });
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
              baked.highlightsSignature !==
                getHighlightsSignature(latestHighlightsRef.current)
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
          if (typeof msg.scrollY === 'number') {
            onScrollYRef.current(msg.scrollY);
          }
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
              { tone: ok ? 'success' : 'error' },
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
            void saveNoteContent(currentNote.id, nextContent).then((ok) => {
              if (!ok) {
                showToast('Failed to save checkbox change', { tone: 'error' });
              }
            });
          }
          break;
        }
      }
    },
    [clearWatchdog, pushHighlightsToWebView, saveNoteContent, showToast],
  );

  const handleWebViewError = useCallback(
    (reason: string) => {
      clearWatchdog();
      webViewReadyRef.current = false;
      setRenderError(reason || 'Document viewer crashed or stopped responding.');
    },
    [clearWatchdog],
  );

  const handleWebViewLoadComplete = useCallback(
    (loadedRenderId?: string) => {
      if (
        loadedRenderId !== undefined &&
        activeRenderIdRef.current !== undefined &&
        loadedRenderId !== activeRenderIdRef.current
      ) {
        return;
      }
      if (webViewReadyRef.current || viewModeRef.current !== 'rendered') {
        return;
      }
      clearWatchdog();
      readyWatchdogRef.current = setTimeout(() => {
        if (
          !webViewReadyRef.current &&
          viewModeRef.current === 'rendered' &&
          activeRenderIdRef.current === loadedRenderId
        ) {
          setRenderError(
            'Document viewer timed out before becoming ready. You can retry or view raw source.',
          );
        }
      }, 1500);
    },
    [clearWatchdog],
  );

  const handleCycleDirection = () => {
    const idx = DIRECTION_ORDER.indexOf(direction);
    const next = DIRECTION_ORDER[(idx + 1) % DIRECTION_ORDER.length];
    void setDirection(next);
  };

  const handleCopyMarkdown = async () => {
    if (!activeNote) return;
    const ok = await copyNoteAsMarkdown(activeNote, highlights);
    showToast(
      ok ? 'Copied as Markdown' : 'Copy to clipboard failed',
      { tone: ok ? 'success' : 'error' },
    );
  };

  const handleCopyRawSource = async (): Promise<boolean> => {
    if (!activeNote) return false;
    const ok = await copyTextSafely(activeNote.content);
    showToast(
      ok
        ? activeNote.format === 'html'
          ? 'Raw HTML copied'
          : 'Full source copied'
        : 'Copy to clipboard failed',
      { tone: ok ? 'success' : 'error' },
    );
    return ok;
  };

  const handleExportMarkdown = async () => {
    if (!activeNote) return;
    const filename = `${sanitizeFilename(activeNote.title)}.md`;
    try {
      await exportNoteAsMarkdown(activeNote, highlights);
      showToast(`Saved ${filename}`, { tone: 'success' });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Export failed',
        { tone: 'error' },
      );
    }
  };

  const handleExportHtml = async () => {
    if (!activeNote) return;
    const filename = `${sanitizeFilename(activeNote.title)}.html`;
    try {
      await exportNoteAsHtml(activeNote, theme, { fontSize, direction, highlights });
      showToast(`Saved ${filename}`, { tone: 'success' });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Export failed',
        { tone: 'error' },
      );
    }
  };

  const handleExportPdf = async () => {
    if (!activeNote) return;
    try {
      await exportNoteAsPdf(activeNote, theme, { fontSize, direction, highlights });
      showToast('PDF ready', { tone: 'success' });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'PDF export failed',
        { tone: 'error' },
      );
    }
  };

  const handleCopySection = async (headingId: string) => {
    if (!activeNote) return;
    const section = extractSectionMarkdown(activeNote, headings, headingId);
    if (!section) {
      showToast('Section text unavailable to copy', { tone: 'warning' });
      return;
    }
    const ok = await copyTextSafely(section);
    showToast(
      ok
        ? activeNote.format === 'html'
          ? 'Section copied'
          : 'Section copied as Markdown'
        : 'Copy to clipboard failed',
      { tone: ok ? 'success' : 'error' },
    );
  };

  const dispatchReaderJump = useCallback(
    (
      message: AppToReaderMessage,
      options: { forceReading?: boolean } = {},
    ) => {
      if (!activeNote) return;
      const needsHtmlModeSwitch = Boolean(
        options.forceReading && htmlMode !== 'reader',
      );

      if (!needsHtmlModeSwitch && webViewReadyRef.current && webViewRef.current) {
        if (viewMode !== 'rendered') {
          setViewMode('rendered');
        }
        webViewRef.current.sendMessage(message);
        return;
      }

      pendingCommandRef.current = { noteId: activeNote.id, message };
      webViewReadyRef.current = false;
      setRenderError(null);
      if (needsHtmlModeSwitch) {
        setHtmlMode('reader');
      }
      if (viewMode !== 'rendered') {
        setViewMode('rendered');
      }
    },
    [activeNote, viewMode, htmlMode],
  );

  const renderFallbackHeader = (titleText: string) => (
    <View
      style={[
        styles.fallbackHeader,
        {
          paddingTop: insets.top + 8,
          paddingLeft: Math.max(10, insets.left),
          paddingRight: Math.max(10, insets.right),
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
                  setInitialScrollRatio(null);
                  if (id) runSessionLoad(id);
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

  if (!activeNote || initialScrollRatio === null) {
    return (
      <ScreenTransition
        direction="horizontal"
        style={{ backgroundColor: theme.background }}
      >
        <View style={[styles.container, { backgroundColor: theme.background }]}>
          {renderFallbackHeader('Opening note…')}
          <View
            style={[
              styles.preparingBox,
              {
                paddingLeft: Math.max(24, insets.left + 16),
                paddingRight: Math.max(24, insets.right + 16),
              },
            ]}
          >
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
        <CollapsibleHeader hidden={headerHidden}>
          <ReaderTopBar
            title={activeNote.title}
            progress={progress}
            viewMode={viewMode}
            onToggleViewMode={(m) => {
              resetHeader();
              setSelection(null);
              setRenderError(null);
              if (m === 'source') {
                webViewRef.current?.sendMessage({ type: 'CLEAR_SELECTION' });
              }
              setViewMode(m);
            }}
            isHtmlNote={activeNote.format === 'html'}
            htmlMode={htmlMode}
            onChangeHtmlMode={(nextMode) => {
              resetHeader();
              webViewReadyRef.current = false;
              setSelection(null);
              setRenderError(null);
              setHtmlMode(nextMode);
            }}
            sourceLineCount={sourceLineCount}
            onBack={() => router.back()}
            onOpenToc={() => setTocVisible(true)}
            highlightCount={highlights.length}
            onOpenNotes={() => setNotesVisible(true)}
            onEdit={() => router.push(`/note/${activeNote.id}/edit`)}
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
            onShare={() =>
              setSharePayload({
                kind: 'note',
                note: activeNote,
                highlights,
                fontSize,
                direction,
              })
            }
            onExportMarkdown={() => void handleExportMarkdown()}
            onExportHtml={() => void handleExportHtml()}
            onExportPdf={() => void handleExportPdf()}
          />
        </CollapsibleHeader>

        <View style={styles.viewerStage}>
          {renderError ? (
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
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => {
                    setRenderError(null);
                    webViewRef.current?.sendMessage({ type: 'CLEAR_SELECTION' });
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
            <View
              style={[
                styles.preparingBox,
                {
                  paddingLeft: Math.max(24, insets.left + 16),
                  paddingRight: Math.max(24, insets.right + 16),
                },
              ]}
            >
              <ActivityIndicator size="large" color={theme.accent} />
              <Text style={[styles.preparingText, { color: theme.muted }]}>
                Preparing document...
              </Text>
            </View>
          ) : (
            <View
              collapsable={false}
              style={[
                styles.stageLayer,
                viewMode === 'rendered' ? styles.stageVisible : styles.stageHidden,
              ]}
              pointerEvents={viewMode === 'rendered' ? 'auto' : 'none'}
              importantForAccessibility={
                viewMode === 'rendered' ? 'yes' : 'no-hide-descendants'
              }
            >
              <ReaderWebView
                ref={webViewRef}
                html={prepared.html}
                renderId={prepared.renderId}
                allowScriptsSandbox={isOriginalMode}
                hidden={viewMode !== 'rendered'}
                onMessage={handleWebViewMessage}
                onLoadError={handleWebViewError}
                onLoadComplete={handleWebViewLoadComplete}
              />
            </View>
          )}

          {viewMode === 'source' ? (
            <View
              style={[
                StyleSheet.absoluteFill,
                styles.sourceOverlay,
                { backgroundColor: theme.background },
              ]}
            >
              <SourceView
                content={activeNote.content}
                fontSize={fontSize}
                direction={direction}
                onCopyFullSource={handleCopyRawSource}
                onScrollY={onScrollY}
                onShareSource={() =>
                  setSharePayload({
                    kind: 'text',
                    title: activeNote.title || 'Note Source',
                    subtitle:
                      activeNote.format === 'html'
                        ? 'Raw HTML source'
                        : 'Markdown source',
                    text: activeNote.content,
                  })
                }
              />
            </View>
          ) : null}
        </View>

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
                { tone: ok ? 'success' : 'error' },
              );
            });
          }}
          onShareSelection={() => {
            if (!selection) return;
            const quoteText = buildQuoteShareText(
              selection.exact,
              null,
              activeNote.title,
            );
            setSelection(null);
            webViewRef.current?.sendMessage({ type: 'CLEAR_SELECTION' });
            setSharePayload({
              kind: 'text',
              title: 'Share selected quote',
              subtitle: activeNote.title,
              text: quoteText,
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
          onShare={(hl) =>
            setSharePayload({
              kind: 'text',
              title: 'Share highlight',
              subtitle: activeNote.title,
              text: buildQuoteShareText(hl.exact, hl.comment, activeNote.title),
            })
          }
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
            viewMode === 'source'
              ? activeNote.format === 'html'
                ? 'Selecting a heading opens Original view and jumps there.'
                : 'Selecting a heading opens Reading view and jumps there.'
              : isOriginalMode
                ? "Outline follows headings detected in the author's layout."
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
            const md = buildNotesSummaryMarkdown(activeNote.title, highlights);
            void copyTextSafely(md).then((ok) =>
              showToast(
                ok
                  ? 'Highlights copied as Markdown'
                  : 'Copy to clipboard failed',
                { tone: ok ? 'success' : 'error' },
              ),
            );
          }}
          onShareAllNotes={() => {
            const summaryText = buildAllHighlightsShareText(
              activeNote.title,
              highlights,
            );
            setNotesVisible(false);
            setSharePayload({
              kind: 'text',
              title: 'Share highlights',
              subtitle: `${highlights.length} saved highlight${highlights.length === 1 ? '' : 's'}`,
              text: summaryText,
            });
          }}
          onClose={() => setNotesVisible(false)}
        />

        <MovePicker
          visible={moveOpen}
          itemTitle={activeNote.title}
          excludeIds={EMPTY_EXCLUDE_IDS}
          onSelect={async (targetFolderId) => {
            try {
              await moveItem('note', activeNote.id, targetFolderId);
              setMoveOpen(false);
              showToast('Note moved', { tone: 'success' });
            } catch {
              showToast('Could not move note', { tone: 'error' });
            }
          }}
          onCancel={() => setMoveOpen(false)}
        />

        <ConfirmDialog
          visible={deleteOpen}
          title={`Delete "${activeNote.title}"?`}
          message="This permanently deletes this note and its highlights. This cannot be undone."
          onConfirm={async () => {
            try {
              await deleteNote(activeNote.id);
              setDeleteOpen(false);
              router.back();
            } catch {
              setDeleteOpen(false);
              showToast('Could not delete note', { tone: 'error' });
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
            if (!url) return;
            void Linking.canOpenURL(url)
              .then((supported) => {
                if (!supported) {
                  showToast('Cannot open this link on this device', {
                    tone: 'warning',
                  });
                  return;
                }
                return Linking.openURL(url);
              })
              .catch(() => {
                showToast('Could not open link', { tone: 'error' });
              });
          }}
          onCancel={() => setPendingLink(null)}
        />

        <ShareSheet
          visible={sharePayload !== null}
          payload={sharePayload}
          onClose={() => setSharePayload(null)}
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
  viewerStage: {
    flex: 1,
    position: 'relative',
  },
  stageLayer: {
    flex: 1,
  },
  stageVisible: {
    opacity: 1,
    zIndex: 1,
    elevation: 1,
  },
  stageHidden: {
    opacity: 0,
    zIndex: 0,
    elevation: 0,
  },
  sourceOverlay: {
    zIndex: 4,
    elevation: 4,
  },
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
