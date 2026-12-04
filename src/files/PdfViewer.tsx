import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  NativeModules,
  Platform,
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
import { useWebBlobUrl } from '../hooks/useWebBlobUrl';
import { OfficeFallbackView } from './OfficeFallbackView';

interface NativePdfRenderer {
  getPageCount: (uri: string) => Promise<number>;
  renderPage: (
    uri: string,
    pageIndex: number,
    targetWidth: number,
  ) => Promise<{ uri: string; width: number; height: number; pageCount: number }>;
}

const nativePdf = (NativeModules as Record<string, NativePdfRenderer | undefined>)
  .MindBoxPdfRenderer;

interface PdfViewerProps {
  file: FolderFile;
  onScrollY?: (scrollY: number) => void;
}

function PdfPageItem({
  fileUri,
  pageIndex,
  displayWidth,
  renderPixelWidth,
  dimmed,
}: {
  fileUri: string;
  pageIndex: number;
  displayWidth: number;
  renderPixelWidth: number;
  dimmed: boolean;
}) {
  const theme = useTheme();
  const requestKey = `${fileUri}:${pageIndex}:${renderPixelWidth}`;
  const [pageState, setPageState] = useState<{
    key: string;
    rendered: { uri: string; width: number; height: number } | null;
    error: string | null;
  }>({ key: '', rendered: null, error: null });

  useEffect(() => {
    if (!nativePdf) return;
    let active = true;
    void nativePdf
      .renderPage(fileUri, pageIndex, renderPixelWidth)
      .then((res) => {
        if (active) setPageState({ key: requestKey, rendered: res, error: null });
      })
      .catch((err) => {
        if (active) {
          setPageState({
            key: requestKey,
            rendered: null,
            error: err instanceof Error ? err.message : 'Unable to render page',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [fileUri, pageIndex, renderPixelWidth, requestKey]);

  const isCurrent = pageState.key === requestKey;
  const rendered = isCurrent ? pageState.rendered : null;
  const error = isCurrent ? pageState.error : null;

  const aspect =
    rendered && rendered.width > 0 ? rendered.height / rendered.width : 1.414;
  const cardHeight = Math.round(displayWidth * aspect);

  return (
    <View
      style={[
        styles.pageContainer,
        {
          width: displayWidth,
          height: cardHeight,
          backgroundColor: dimmed ? '#d4d4d8' : '#ffffff',
          borderColor: theme.border,
        },
      ]}
    >
      {rendered ? (
        <Image
          source={{ uri: rendered.uri }}
          style={[styles.pageImage, dimmed && styles.dimmedPage]}
          resizeMode="contain"
        />
      ) : error ? (
        <Text style={[styles.pageStatus, { color: theme.danger }]}>{error}</Text>
      ) : (
        <ActivityIndicator color={theme.h2} />
      )}
      <View style={styles.pageBadge}>
        <Text style={styles.pageBadgeText}>{pageIndex + 1}</Text>
      </View>
    </View>
  );
}

function PdfViewerInner({ file, onScrollY }: PdfViewerProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const isLandscape = screenWidth > screenHeight;
  const isWeb = Platform.OS === 'web';

  const {
    url: webUrl,
    loading: webLoading,
    error: webError,
  } = useWebBlobUrl(isWeb ? file.localUri : '', file.mimeType);

  const [nativeState, setNativeState] = useState<{
    uri: string;
    pageCount: number | null;
    error: string | null;
  }>({ uri: '', pageCount: null, error: null });
  const [zoom, setZoom] = useState(1);
  const [dimmed, setDimmed] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'android' || !nativePdf) return;
    let active = true;
    const targetUri = file.localUri;
    void nativePdf
      .getPageCount(targetUri)
      .then((count) => {
        if (active) setNativeState({ uri: targetUri, pageCount: count, error: null });
      })
      .catch((err) => {
        if (active) {
          setNativeState({
            uri: targetUri,
            pageCount: null,
            error: err instanceof Error ? err.message : 'Unable to open PDF.',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [file.localUri]);

  if (isWeb) {
    if (webLoading) {
      return (
        <View style={[styles.center, { backgroundColor: theme.background }]}>
          <ActivityIndicator size="large" color={theme.h2} />
        </View>
      );
    }
    if (webError || !webUrl) {
      return (
        <OfficeFallbackView
          file={file}
          icon="file-text"
          iconColor="#e5636f"
          message={webError ?? 'Unable to load PDF preview.'}
          buttonLabel="Open with PDF App"
        />
      );
    }
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        {React.createElement('iframe', {
          src: webUrl,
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

  const isCurrentNative = nativeState.uri === file.localUri;
  const pageCount = isCurrentNative ? nativeState.pageCount : null;
  const nativeError = isCurrentNative ? nativeState.error : null;

  if (!nativePdf || nativeError) {
    return (
      <OfficeFallbackView
        file={file}
        icon="file-text"
        iconColor="#e5636f"
        message={
          nativeError ??
          'In-app PDF rendering requires the native Android APK build.'
        }
        buttonLabel="Open with PDF App"
      />
    );
  }

  if (pageCount === null) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.h2} />
        <Text style={[styles.loadingText, { color: theme.muted }]}>
          Loading PDF pages...
        </Text>
      </View>
    );
  }

  const availableWidth = Math.max(240, screenWidth - insets.left - insets.right - 24);
  const baseWidth = Math.min(availableWidth, 900);
  const displayWidth = Math.round(baseWidth * zoom);
  // Quantize to 240px buckets so minor layout/zoom changes reuse cached page PNGs
  const renderPixelWidth = Math.min(
    1800,
    Math.max(960, Math.round((displayWidth * 2) / 240) * 240),
  );
  const isOverflowing = displayWidth > availableWidth;
  const pages = Array.from({ length: pageCount }, (_, i) => i);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.toolbar,
          isLandscape && styles.toolbarCompact,
          {
            backgroundColor: theme.panel,
            borderBottomColor: theme.border,
            paddingLeft: Math.max(14, insets.left + 8),
            paddingRight: Math.max(14, insets.right + 8),
          },
        ]}
      >
        <Text style={[styles.pageSummary, { color: theme.muted }]}>
          {pageCount} page{pageCount === 1 ? '' : 's'}
        </Text>
        <View style={styles.toolGroup}>
          <TouchableOpacity
            style={[styles.toolBtn, { backgroundColor: theme.panel3 }]}
            onPress={() => setZoom((z) => Math.max(0.8, +(z - 0.25).toFixed(2)))}
            accessibilityRole="button"
            accessibilityLabel="Zoom out"
          >
            <Feather name="zoom-out" size={16} color={theme.text} />
          </TouchableOpacity>
          <Text style={[styles.zoomLabel, { color: theme.text }]}>
            {Math.round(zoom * 100)}%
          </Text>
          <TouchableOpacity
            style={[styles.toolBtn, { backgroundColor: theme.panel3 }]}
            onPress={() => setZoom((z) => Math.min(2.25, +(z + 0.25).toFixed(2)))}
            accessibilityRole="button"
            accessibilityLabel="Zoom in"
          >
            <Feather name="zoom-in" size={16} color={theme.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.toolBtn,
              {
                backgroundColor: dimmed ? theme.accent : theme.panel3,
                paddingHorizontal: 10,
              },
            ]}
            onPress={() => setDimmed((d) => !d)}
            accessibilityRole="button"
            accessibilityState={{ selected: dimmed }}
            accessibilityLabel="Toggle night dim mode"
          >
            <Feather
              name="moon"
              size={16}
              color={dimmed ? theme.onAccent : theme.text}
            />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        horizontal
        scrollEnabled={isOverflowing}
        showsHorizontalScrollIndicator={isOverflowing}
        contentContainerStyle={[
          styles.hScrollContent,
          !isOverflowing && styles.hScrollCentered,
        ]}
      >
        <FlatList
          data={pages}
          keyExtractor={(p) => String(p)}
          initialNumToRender={3}
          maxToRenderPerBatch={3}
          windowSize={5}
          onScroll={
            onScrollY
              ? (e) => onScrollY(Math.max(0, e.nativeEvent.contentOffset.y))
              : undefined
          }
          scrollEventThrottle={16}
          contentContainerStyle={[
            styles.pagesList,
            {
              paddingLeft: Math.max(12, insets.left + 8),
              paddingRight: Math.max(12, insets.right + 8),
            },
          ]}
          renderItem={({ item: pageIndex }) => (
            <PdfPageItem
              fileUri={file.localUri}
              pageIndex={pageIndex}
              displayWidth={displayWidth}
              renderPixelWidth={renderPixelWidth}
              dimmed={dimmed}
            />
          )}
        />
      </ScrollView>
    </View>
  );
}

export function PdfViewer({ file, onScrollY }: PdfViewerProps) {
  return <PdfViewerInner key={file.id} file={file} onScrollY={onScrollY} />;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  toolbarCompact: {
    paddingVertical: 6,
  },
  pageSummary: {
    fontSize: 13,
    fontWeight: '600',
  },
  toolGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toolBtn: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  zoomLabel: {
    fontSize: 13,
    fontWeight: '600',
    minWidth: 44,
    textAlign: 'center',
  },
  hScrollContent: {
    flexGrow: 1,
  },
  hScrollCentered: {
    justifyContent: 'center',
  },
  pagesList: {
    paddingVertical: 14,
    gap: 14,
    alignItems: 'center',
  },
  pageContainer: {
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pageImage: {
    width: '100%',
    height: '100%',
  },
  dimmedPage: {
    opacity: 0.85,
  },
  pageBadge: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  pageBadgeText: {
    color: '#fff',
    fontSize: 11.5,
    fontWeight: '700',
  },
  pageStatus: {
    fontSize: 13,
    padding: 12,
    textAlign: 'center',
  },
  loadingText: {
    fontSize: 14,
  },
});
