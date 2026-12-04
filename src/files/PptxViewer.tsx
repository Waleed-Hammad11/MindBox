import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import type { FolderFile } from '../data/types';
import { openFileWithExternalApp, readStoredFileBytes } from '../data/file-storage';
import { parsePptxBuffer, type PptxDeck, type PptxSlide } from './pptx-parser';
import { buildPptxDeckHtml, buildPptxSlideHtml } from './pptx-renderer';
import { OfficeFallbackView } from './OfficeFallbackView';
import { WebContentFrame } from './WebContentFrame';

interface PptxViewerProps {
  file: FolderFile;
  onScrollY?: (scrollY: number) => void;
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.25;

function PptxViewerInner({ file, onScrollY }: PptxViewerProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const isLandscape = windowWidth > windowHeight;

  const requestKey = `${file.id}:${file.localUri}:${file.extension}`;
  const [loadState, setLoadState] = useState<{
    key: string;
    deck: PptxDeck | null;
    error: string | null;
  }>({ key: '', deck: null, error: null });

  const [currentSlide, setCurrentSlide] = useState(1);
  const [viewMode, setViewMode] = useState<'slide' | 'scroll'>('slide');
  const [zoom, setZoom] = useState(1);
  const [showNotes, setShowNotes] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [stageSize, setStageSize] = useState<{ width: number; height: number } | null>(null);

  const filmstripRef = useRef<FlatList<PptxSlide>>(null);
  const fileNameRef = useRef(file.name);
  useEffect(() => {
    fileNameRef.current = file.name;
  }, [file.name]);

  useEffect(() => {
    let active = true;
    let rafId: number | null = null;
    const currentKey = requestKey;

    void readStoredFileBytes(file.localUri)
      .then((bytes) => {
        if (!active) return;
        rafId = requestAnimationFrame(() => {
          if (!active) return;
          try {
            const parsed = parsePptxBuffer(
              bytes,
              fileNameRef.current,
              file.extension,
            );
            if (active) {
              setLoadState({ key: currentKey, deck: parsed, error: null });
            }
          } catch (err) {
            if (active) {
              setLoadState({
                key: currentKey,
                deck: null,
                error:
                  err instanceof Error
                    ? err.message
                    : 'Unable to render this PowerPoint presentation.',
              });
            }
          }
        });
      })
      .catch((err) => {
        if (active) {
          setLoadState({
            key: currentKey,
            deck: null,
            error: err instanceof Error ? err.message : 'Unable to read file.',
          });
        }
      });

    return () => {
      active = false;
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [file.localUri, file.extension, requestKey]);

  const handleOpenExternal = useCallback(() => {
    void openFileWithExternalApp(file).catch((err) => {
      Alert.alert(
        'Cannot open file',
        err instanceof Error ? err.message : 'No compatible app found.',
      );
    });
  }, [file]);

  const isCurrent = loadState.key === requestKey;
  const deck = isCurrent ? loadState.deck : null;
  const error = isCurrent ? loadState.error : null;

  const totalSlides = deck?.slides.length ?? 0;
  const clampedSlide = totalSlides > 0 ? Math.max(1, Math.min(totalSlides, currentSlide)) : 1;
  const activeSlide = deck?.slides[clampedSlide - 1];

  const hasAnyNotes = useMemo(
    () => Boolean(deck?.slides.some((s) => Boolean(s.notes))),
    [deck],
  );

  const goToSlide = useCallback(
    (nextIndex: number) => {
      if (totalSlides === 0) return;
      const target = Math.max(1, Math.min(totalSlides, nextIndex));
      setCurrentSlide(target);
      filmstripRef.current?.scrollToIndex({
        index: target - 1,
        animated: true,
        viewPosition: 0.5,
      });
    },
    [totalSlides],
  );

  const horizontalPadding = Math.max(10, insets.left, insets.right);
  const availW = stageSize?.width ?? Math.max(240, windowWidth);
  const availH = stageSize?.height ?? Math.max(200, windowHeight * 0.65);

  const effectiveScale = useMemo(() => {
    if (!deck) return 1;
    const sw = deck.slideWidthPt > 0 ? deck.slideWidthPt : 720;
    const sh = deck.slideHeightPt > 0 ? deck.slideHeightPt : 405;
    const pad = 24;
    const usableW = Math.max(160, availW - pad);
    const usableH = Math.max(120, availH - pad);
    const fitScale =
      viewMode === 'slide'
        ? Math.min(usableW / sw, usableH / sh)
        : usableW / sw;
    return Math.max(0.15, fitScale * zoom);
  }, [availH, availW, deck, viewMode, zoom]);

  const html = useMemo(() => {
    if (!deck) return '';
    const options = { scale: effectiveScale, stageBg: theme.background };
    return viewMode === 'slide'
      ? buildPptxSlideHtml(deck, clampedSlide - 1, options)
      : buildPptxDeckHtml(deck, options);
  }, [clampedSlide, deck, effectiveScale, theme.background, viewMode]);

  const renderFilmstripItem = useCallback(
    ({ item }: { item: PptxSlide }) => {
      const selected = item.index === clampedSlide;
      return (
        <TouchableOpacity
          onPress={() => goToSlide(item.index)}
          accessibilityRole="button"
          accessibilityLabel={`Jump to slide ${item.index}`}
          accessibilityState={{ selected }}
          style={[
            styles.thumbCard,
            {
              backgroundColor: selected ? theme.accentSoft : theme.surface,
              borderColor: selected ? theme.h2 : theme.border,
            },
          ]}
        >
          <Text
            style={[
              styles.thumbIndex,
              { color: selected ? theme.h2 : theme.muted },
            ]}
          >
            Slide {item.index}
          </Text>
          {item.title ? (
            <Text
              numberOfLines={1}
              style={[styles.thumbTitle, { color: theme.text }]}
            >
              {item.title}
            </Text>
          ) : null}
        </TouchableOpacity>
      );
    },
    [clampedSlide, goToSlide, theme.accentSoft, theme.border, theme.h2, theme.muted, theme.surface, theme.text],
  );

  if (error) {
    return (
      <OfficeFallbackView
        file={file}
        icon="airplay"
        iconColor={theme.h2}
        message={error}
      />
    );
  }

  if (!deck) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.h2} />
        <Text style={[styles.loadingText, { color: theme.muted }]}>
          Rendering slides offline…
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.toolbar,
          (isLandscape || isFullscreen) && styles.toolbarCompact,
          {
            backgroundColor: theme.panel2,
            borderBottomColor: theme.border,
            paddingLeft: horizontalPadding,
            paddingRight: horizontalPadding,
          },
        ]}
      >
        <View style={styles.navGroup}>
          {viewMode === 'slide' ? (
            <TouchableOpacity
              style={[styles.toolBtn, { borderColor: theme.border }]}
              onPress={() => goToSlide(clampedSlide - 1)}
              disabled={clampedSlide <= 1}
              accessibilityRole="button"
              accessibilityLabel="Previous slide"
            >
              <Feather
                name="chevron-left"
                size={18}
                color={clampedSlide <= 1 ? theme.muted : theme.text}
              />
            </TouchableOpacity>
          ) : null}

          <Text style={[styles.slideCounter, { color: theme.text }]}>
            Slide {clampedSlide} / {totalSlides}
          </Text>

          {viewMode === 'slide' ? (
            <TouchableOpacity
              style={[styles.toolBtn, { borderColor: theme.border }]}
              onPress={() => goToSlide(clampedSlide + 1)}
              disabled={clampedSlide >= totalSlides}
              accessibilityRole="button"
              accessibilityLabel="Next slide"
            >
              <Feather
                name="chevron-right"
                size={18}
                color={clampedSlide >= totalSlides ? theme.muted : theme.text}
              />
            </TouchableOpacity>
          ) : null}
        </View>

        <View style={styles.toolbarActions}>
          <TouchableOpacity
            style={[
              styles.toolTextBtn,
              {
                borderColor: theme.border,
                backgroundColor: viewMode === 'scroll' ? theme.accentSoft : 'transparent',
              },
            ]}
            onPress={() =>
              setViewMode((m) => (m === 'slide' ? 'scroll' : 'slide'))
            }
            accessibilityRole="button"
            accessibilityLabel={
              viewMode === 'slide' ? 'Switch to scroll view' : 'Switch to slide view'
            }
          >
            <Feather
              name={viewMode === 'slide' ? 'layers' : 'square'}
              size={15}
              color={viewMode === 'scroll' ? theme.h2 : theme.text}
            />
            <Text
              style={[
                styles.toolText,
                { color: viewMode === 'scroll' ? theme.h2 : theme.text },
              ]}
            >
              {viewMode === 'slide' ? 'Slide' : 'Scroll'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.toolBtn, { borderColor: theme.border }]}
            onPress={() =>
              setZoom((z) => Math.max(MIN_ZOOM, +(z - ZOOM_STEP).toFixed(2)))
            }
            disabled={zoom <= MIN_ZOOM}
            accessibilityRole="button"
            accessibilityLabel="Zoom out"
          >
            <Feather
              name="zoom-out"
              size={16}
              color={zoom <= MIN_ZOOM ? theme.muted : theme.text}
            />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.toolTextBtn, { borderColor: theme.border }]}
            onPress={() => setZoom(1)}
            accessibilityRole="button"
            accessibilityLabel="Fit slide to screen"
          >
            <Text style={[styles.toolText, { color: theme.text }]}>
              {zoom === 1 ? 'Fit' : `${Math.round(zoom * 100)}%`}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.toolBtn, { borderColor: theme.border }]}
            onPress={() =>
              setZoom((z) => Math.min(MAX_ZOOM, +(z + ZOOM_STEP).toFixed(2)))
            }
            disabled={zoom >= MAX_ZOOM}
            accessibilityRole="button"
            accessibilityLabel="Zoom in"
          >
            <Feather
              name="zoom-in"
              size={16}
              color={zoom >= MAX_ZOOM ? theme.muted : theme.text}
            />
          </TouchableOpacity>

          {hasAnyNotes && !isFullscreen ? (
            <TouchableOpacity
              style={[
                styles.toolTextBtn,
                {
                  borderColor: showNotes ? theme.h2 : theme.border,
                  backgroundColor: showNotes ? theme.accentSoft : 'transparent',
                },
              ]}
              onPress={() => setShowNotes((v) => !v)}
              accessibilityRole="button"
              accessibilityState={{ selected: showNotes }}
              accessibilityLabel="Toggle speaker notes"
            >
              <Feather
                name="message-square"
                size={15}
                color={showNotes ? theme.h2 : theme.muted}
              />
              <Text
                style={[
                  styles.toolText,
                  { color: showNotes ? theme.h2 : theme.text },
                ]}
              >
                Notes
              </Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={[
              styles.toolBtn,
              {
                borderColor: isFullscreen ? theme.h2 : theme.border,
                backgroundColor: isFullscreen ? theme.accentSoft : 'transparent',
              },
            ]}
            onPress={() => setIsFullscreen((f) => !f)}
            accessibilityRole="button"
            accessibilityState={{ selected: isFullscreen }}
            accessibilityLabel={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          >
            <Feather
              name={isFullscreen ? 'minimize-2' : 'maximize-2'}
              size={16}
              color={isFullscreen ? theme.h2 : theme.text}
            />
          </TouchableOpacity>

          {!isFullscreen ? (
            <TouchableOpacity
              style={[styles.toolTextBtn, { borderColor: theme.border }]}
              onPress={handleOpenExternal}
              accessibilityRole="button"
              accessibilityLabel="Open with external app"
            >
              <Feather name="external-link" size={15} color={theme.text} />
              <Text style={[styles.toolText, { color: theme.text }]}>Open App</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      <View
        style={styles.stageContainer}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          if (width > 0 && height > 0) {
            setStageSize((prev) =>
              prev && prev.width === width && prev.height === height
                ? prev
                : { width, height },
            );
          }
        }}
      >
        <WebContentFrame
          html={html}
          title={deck.title}
          allowScripts={false}
          onScrollY={viewMode === 'scroll' ? onScrollY : undefined}
          style={styles.webFrame}
        />
      </View>

      {showNotes && !isFullscreen && activeSlide?.notes ? (
        <View
          style={[
            styles.notesDrawer,
            {
              backgroundColor: theme.panel2,
              borderTopColor: theme.border,
              paddingLeft: horizontalPadding,
              paddingRight: horizontalPadding,
            },
          ]}
        >
          <View style={styles.notesHeader}>
            <Text style={[styles.notesLabel, { color: theme.h4 }]}>
              Speaker Notes — Slide {clampedSlide}
            </Text>
            <TouchableOpacity
              onPress={() => setShowNotes(false)}
              accessibilityRole="button"
              accessibilityLabel="Close speaker notes"
            >
              <Feather name="x" size={16} color={theme.muted} />
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.notesScroll}>
            <Text style={[styles.notesText, { color: theme.text }]}>
              {activeSlide.notes}
            </Text>
          </ScrollView>
        </View>
      ) : null}

      {viewMode === 'slide' && !isFullscreen && totalSlides > 1 ? (
        <View
          style={[
            styles.filmstripBar,
            {
              backgroundColor: theme.panel2,
              borderTopColor: theme.border,
              paddingBottom: Math.max(8, insets.bottom),
            },
          ]}
        >
          <FlatList
            ref={filmstripRef}
            data={deck.slides}
            horizontal
            showsHorizontalScrollIndicator={false}
            keyExtractor={(item) => String(item.index)}
            renderItem={renderFilmstripItem}
            contentContainerStyle={[
              styles.filmstripContent,
              { paddingLeft: horizontalPadding, paddingRight: horizontalPadding },
            ]}
            onScrollToIndexFailed={() => {
              // Ignore out-of-range scroll during initial layout
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

export function PptxViewer({ file, onScrollY }: PptxViewerProps) {
  return <PptxViewerInner key={file.id} file={file} onScrollY={onScrollY} />;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 13.5,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  toolbarCompact: {
    paddingVertical: 4,
    gap: 6,
  },
  navGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  slideCounter: {
    fontSize: 13,
    fontWeight: '700',
    minWidth: 72,
    textAlign: 'center',
  },
  toolbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  toolBtn: {
    minWidth: 40,
    minHeight: 40,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  toolTextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    minWidth: 40,
    minHeight: 40,
    borderRadius: 8,
    borderWidth: 1,
  },
  toolText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  stageContainer: {
    flex: 1,
  },
  webFrame: {
    flex: 1,
  },
  notesDrawer: {
    maxHeight: 150,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingVertical: 8,
  },
  notesHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  notesLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  notesScroll: {
    maxHeight: 110,
  },
  notesText: {
    fontSize: 13,
    lineHeight: 19,
  },
  filmstripBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
  },
  filmstripContent: {
    gap: 8,
  },
  thumbCard: {
    minWidth: 84,
    maxWidth: 140,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
  },
  thumbIndex: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  thumbTitle: {
    fontSize: 11,
    marginTop: 2,
  },
});
