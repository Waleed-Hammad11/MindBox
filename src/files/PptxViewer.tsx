import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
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
import {
  parsePptxBuffer,
  type PptxDeck,
  type PptxSlide,
  type PptxSlideBlock,
} from './pptx-parser';
import { OfficeFallbackView } from './OfficeFallbackView';

interface PptxViewerProps {
  file: FolderFile;
}

const MIN_ZOOM = 0.75;
const MAX_ZOOM = 2.0;
const ZOOM_STEP = 0.25;

const SlideSeparator = () => <View style={styles.separator} />;

function SlideImage({
  uri,
  alt,
  zoom,
  fallbackAspect,
}: {
  uri: string;
  alt?: string;
  zoom: number;
  fallbackAspect: number;
}) {
  const theme = useTheme();
  const [imgState, setImgState] = useState<{
    uri: string;
    naturalAspect: number | null;
    failed: boolean;
  }>({ uri: '', naturalAspect: null, failed: false });

  const isCurrent = imgState.uri === uri;
  const failed = isCurrent ? imgState.failed : false;
  const naturalAspect = isCurrent ? imgState.naturalAspect : null;

  if (failed) {
    return (
      <View
        style={[
          styles.imageFallback,
          { backgroundColor: theme.panel3, borderColor: theme.border },
        ]}
      >
        <Feather name="image" size={18} color={theme.muted} />
        <Text style={[styles.imageFallbackText, { color: theme.muted }]}>
          {alt || 'Image unavailable'}
        </Text>
      </View>
    );
  }

  const ratio =
    naturalAspect && naturalAspect > 0 ? naturalAspect : fallbackAspect;

  return (
    <Image
      source={{ uri }}
      accessibilityLabel={alt ?? 'Slide image'}
      resizeMode="contain"
      onLoad={(e) => {
        const src = e.nativeEvent?.source;
        if (src && src.width > 0 && src.height > 0) {
          setImgState({
            uri,
            naturalAspect: src.width / src.height,
            failed: false,
          });
        }
      }}
      onError={() =>
        setImgState({ uri, naturalAspect: null, failed: true })
      }
      style={[
        styles.slideImage,
        {
          aspectRatio: ratio,
          maxHeight: Math.round(420 * zoom),
          backgroundColor: theme.panel3,
        },
      ]}
    />
  );
}

function PptxViewerInner({ file }: PptxViewerProps) {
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
  const [zoom, setZoom] = useState(1);
  const [showNotes, setShowNotes] = useState(true);
  const [currentSlide, setCurrentSlide] = useState(1);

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

  const hasAnyNotes = useMemo(
    () => Boolean(deck?.slides.some((s) => Boolean(s.notes))),
    [deck],
  );

  const viewabilityConfig = useMemo(
    () => ({ viewAreaCoveragePercentThreshold: 35 }),
    [],
  );
  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: { item?: unknown }[] }) => {
      const first = viewableItems[0]?.item as PptxSlide | undefined;
      if (first?.index) {
        setCurrentSlide(first.index);
      }
    },
    [],
  );

  const horizontalPadding = Math.max(12, insets.left, insets.right);
  const availableWidth = Math.max(240, windowWidth - horizontalPadding * 2);
  const baseCardWidth = Math.min(availableWidth, 760);
  const cardWidth = Math.round(baseCardWidth * zoom);
  const aspectRatio =
    deck?.aspectRatio && deck.aspectRatio > 0 ? deck.aspectRatio : 16 / 9;
  const minCardHeight = Math.max(180, Math.round(cardWidth / aspectRatio));

  const renderBlock = useCallback(
    (block: PptxSlideBlock, idx: number) => {
      if (block.type === 'heading') {
        return (
          <Text
            key={idx}
            style={[
              styles.slideHeading,
              { color: theme.h2, fontSize: Math.round(19 * zoom) },
            ]}
          >
            {block.text}
          </Text>
        );
      }
      if (block.type === 'paragraph') {
        return (
          <Text
            key={idx}
            style={[
              styles.slideParagraph,
              { color: theme.text, fontSize: Math.round(14.5 * zoom) },
            ]}
          >
            {block.text}
          </Text>
        );
      }
      if (block.type === 'bullet') {
        const indent = Math.min(4, block.level) * Math.round(14 * zoom);
        return (
          <View key={idx} style={[styles.bulletRow, { paddingStart: indent }]}>
            <Text
              style={[
                styles.bulletDot,
                { color: theme.accent, fontSize: Math.round(14.5 * zoom) },
              ]}
            >
              {block.level > 0 ? '◦' : '•'}
            </Text>
            <Text
              style={[
                styles.bulletText,
                { color: theme.text, fontSize: Math.round(14 * zoom) },
              ]}
            >
              {block.text}
            </Text>
          </View>
        );
      }
      if (block.type === 'table') {
        return (
          <ScrollView
            key={idx}
            horizontal
            showsHorizontalScrollIndicator
            style={[styles.tableWrap, { borderColor: theme.border }]}
          >
            <View>
              {block.rows.map((row, rIdx) => (
                <View
                  key={rIdx}
                  style={[
                    styles.tableRow,
                    {
                      backgroundColor:
                        rIdx === 0
                          ? theme.panel
                          : rIdx % 2 === 1
                            ? theme.surface
                            : theme.panel3,
                      borderBottomColor: theme.border,
                    },
                  ]}
                >
                  {row.map((cell, cIdx) => (
                    <Text
                      key={cIdx}
                      style={[
                        styles.tableCell,
                        {
                          color: rIdx === 0 ? theme.h4 : theme.text,
                          fontWeight: rIdx === 0 ? '700' : '400',
                          borderRightColor: theme.border,
                          fontSize: Math.round(12.5 * zoom),
                        },
                      ]}
                    >
                      {cell}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          </ScrollView>
        );
      }
      return (
        <SlideImage
          key={idx}
          uri={block.uri}
          alt={block.alt}
          zoom={zoom}
          fallbackAspect={aspectRatio}
        />
      );
    },
    [aspectRatio, theme, zoom],
  );

  const renderSlide = useCallback(
    ({ item }: { item: PptxSlide }) => {
      const isZoomedWide = cardWidth > availableWidth;
      return (
        <ScrollView
          horizontal
          scrollEnabled={isZoomedWide}
          showsHorizontalScrollIndicator={isZoomedWide}
          contentContainerStyle={[
            styles.zoomScrollContent,
            !isZoomedWide && styles.slideCenterGrow,
          ]}
        >
          <View
            style={[
              styles.slideCard,
              {
                width: cardWidth,
                minHeight: minCardHeight,
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <View style={styles.slideHeader}>
              <Text style={[styles.slideNumBadge, { color: theme.muted }]}>
                Slide {item.index}
              </Text>
            </View>

            {item.blocks.length === 0 ? (
              <Text style={[styles.emptySlideText, { color: theme.muted }]}>
                No text or media on this slide.
              </Text>
            ) : (
              <View style={styles.blocksWrap}>
                {item.blocks.map((block, idx) => renderBlock(block, idx))}
              </View>
            )}

            {showNotes && item.notes ? (
              <View
                style={[
                  styles.notesBox,
                  { backgroundColor: theme.panel2, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.notesLabel, { color: theme.h4 }]}>
                  Speaker Notes
                </Text>
                <Text
                  style={[
                    styles.notesText,
                    { color: theme.muted, fontSize: Math.round(13 * zoom) },
                  ]}
                >
                  {item.notes}
                </Text>
              </View>
            ) : null}
          </View>
        </ScrollView>
      );
    },
    [availableWidth, cardWidth, minCardHeight, renderBlock, showNotes, theme, zoom],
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
          isLandscape && styles.toolbarCompact,
          {
            backgroundColor: theme.panel2,
            borderBottomColor: theme.border,
            paddingLeft: horizontalPadding,
            paddingRight: horizontalPadding,
          },
        ]}
      >
        <Text style={[styles.slideCounter, { color: theme.text }]}>
          Slide {currentSlide} / {deck.slides.length}
        </Text>

        <View style={styles.toolbarActions}>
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

          <Text style={[styles.zoomLabel, { color: theme.muted }]}>
            {Math.round(zoom * 100)}%
          </Text>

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

          {hasAnyNotes ? (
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
            style={[styles.toolTextBtn, { borderColor: theme.border }]}
            onPress={handleOpenExternal}
            accessibilityRole="button"
            accessibilityLabel="Open with external app"
          >
            <Feather name="external-link" size={15} color={theme.text} />
            <Text style={[styles.toolText, { color: theme.text }]}>Open App</Text>
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        data={deck.slides}
        keyExtractor={(item) => String(item.index)}
        renderItem={renderSlide}
        contentContainerStyle={[
          styles.listContent,
          { paddingLeft: horizontalPadding, paddingRight: horizontalPadding },
        ]}
        ItemSeparatorComponent={SlideSeparator}
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        initialNumToRender={4}
        maxToRenderPerBatch={6}
        windowSize={5}
      />
    </View>
  );
}

export function PptxViewer({ file }: PptxViewerProps) {
  return <PptxViewerInner key={file.id} file={file} />;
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
    paddingVertical: 6,
    gap: 6,
  },
  slideCounter: {
    fontSize: 13,
    fontWeight: '700',
  },
  toolbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  toolBtn: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  zoomLabel: {
    fontSize: 12.5,
    minWidth: 40,
    textAlign: 'center',
    fontWeight: '600',
  },
  toolTextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    minWidth: 44,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
  },
  toolText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  listContent: {
    paddingVertical: 16,
  },
  separator: { height: 16 },
  zoomScrollContent: {
    paddingBottom: 4,
  },
  slideCenterGrow: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  slideCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 18,
    justifyContent: 'flex-start',
  },
  slideHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  slideNumBadge: {
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  blocksWrap: {
    gap: 8,
  },
  slideHeading: {
    fontWeight: '700',
    lineHeight: 26,
    marginBottom: 4,
  },
  slideParagraph: {
    lineHeight: 21,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  bulletDot: {
    fontWeight: '700',
    lineHeight: 21,
  },
  bulletText: {
    flex: 1,
    lineHeight: 21,
  },
  tableWrap: {
    borderWidth: 1,
    borderRadius: 8,
    marginVertical: 4,
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tableCell: {
    minWidth: 96,
    maxWidth: 220,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  slideImage: {
    width: '100%',
    borderRadius: 8,
    marginVertical: 4,
  },
  imageFallback: {
    width: '100%',
    minHeight: 72,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 12,
    marginVertical: 4,
  },
  imageFallbackText: {
    fontSize: 12.5,
  },
  emptySlideText: {
    fontSize: 13,
    fontStyle: 'italic',
  },
  notesBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  notesLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 4,
  },
  notesText: {
    lineHeight: 19,
  },
});
