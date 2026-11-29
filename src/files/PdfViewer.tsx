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
import { useTheme } from '../theme';
import type { FolderFile } from '../data/types';
import { createWebBlobUrl, openFileWithExternalApp } from '../data/file-storage';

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
  const [rendered, setRendered] = useState<{
    uri: string;
    width: number;
    height: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!nativePdf) return;
    let active = true;
    void nativePdf
      .renderPage(fileUri, pageIndex, renderPixelWidth)
      .then((res) => {
        if (active) setRendered(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to render page');
        }
      });
    return () => {
      active = false;
    };
  }, [fileUri, pageIndex, renderPixelWidth]);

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

export function PdfViewer({ file }: PdfViewerProps) {
  const theme = useTheme();
  const { width: screenWidth } = useWindowDimensions();
  const [webUrl, setWebUrl] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [nativeError, setNativeError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [dimmed, setDimmed] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let revokedUrl: string | null = null;
    let active = true;

    void createWebBlobUrl(file).then((url) => {
      if (!active) {
        if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
        return;
      }
      revokedUrl = url;
      setWebUrl(url);
    });

    return () => {
      active = false;
      if (revokedUrl && revokedUrl.startsWith('blob:')) {
        URL.revokeObjectURL(revokedUrl);
      }
    };
  }, [file]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !nativePdf) return;
    let active = true;
    setNativeError(null);
    void nativePdf
      .getPageCount(file.localUri)
      .then((count) => {
        if (active) setPageCount(count);
      })
      .catch((err) => {
        if (active) {
          setNativeError(
            err instanceof Error ? err.message : 'Unable to open PDF.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [file.localUri]);

  if (Platform.OS === 'web') {
    if (!webUrl) {
      return (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.h2} />
        </View>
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

  if (!nativePdf || nativeError) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <Feather name="file-text" size={44} color="#e5636f" />
        <Text style={[styles.fallbackTitle, { color: theme.text }]}>
          {file.name}.pdf
        </Text>
        <Text style={[styles.fallbackSub, { color: theme.muted }]}>
          {nativeError
            ? nativeError
            : 'In-app PDF rendering requires the native Android APK build.'}
        </Text>
        <TouchableOpacity
          style={[styles.primaryBtn, { backgroundColor: theme.h2 }]}
          onPress={() => void openFileWithExternalApp(file)}
          activeOpacity={0.8}
        >
          <Feather name="external-link" size={16} color="#fff" />
          <Text style={styles.primaryBtnText}>Open with PDF App</Text>
        </TouchableOpacity>
      </View>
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

  const baseWidth = Math.max(280, Math.min(screenWidth - 24, 900));
  const displayWidth = Math.round(baseWidth * zoom);
  const renderPixelWidth = Math.min(1800, Math.max(1080, displayWidth * 2));
  const pages = Array.from({ length: pageCount }, (_, i) => i);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.toolbar,
          { backgroundColor: theme.panel, borderBottomColor: theme.border },
        ]}
      >
        <Text style={[styles.pageSummary, { color: theme.muted }]}>
          {pageCount} page{pageCount === 1 ? '' : 's'}
        </Text>
        <View style={styles.toolGroup}>
          <TouchableOpacity
            style={[styles.toolBtn, { backgroundColor: theme.panel3 }]}
            onPress={() => setZoom((z) => Math.max(0.8, +(z - 0.25).toFixed(2)))}
          >
            <Feather name="zoom-out" size={16} color={theme.text} />
          </TouchableOpacity>
          <Text style={[styles.zoomLabel, { color: theme.text }]}>
            {Math.round(zoom * 100)}%
          </Text>
          <TouchableOpacity
            style={[styles.toolBtn, { backgroundColor: theme.panel3 }]}
            onPress={() => setZoom((z) => Math.min(2.25, +(z + 0.25).toFixed(2)))}
          >
            <Feather name="zoom-in" size={16} color={theme.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.toolBtn,
              {
                backgroundColor: dimmed ? theme.h2 : theme.panel3,
                paddingHorizontal: 10,
              },
            ]}
            onPress={() => setDimmed((d) => !d)}
          >
            <Feather name="moon" size={15} color={dimmed ? '#fff' : theme.text} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView horizontal contentContainerStyle={styles.hScrollContent}>
        <FlatList
          data={pages}
          keyExtractor={(p) => String(p)}
          initialNumToRender={3}
          maxToRenderPerBatch={3}
          windowSize={5}
          contentContainerStyle={styles.pagesList}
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
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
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
    minWidth: 34,
    height: 34,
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
    justifyContent: 'center',
  },
  pagesList: {
    paddingVertical: 14,
    paddingHorizontal: 12,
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
  fallbackTitle: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  fallbackSub: {
    fontSize: 13.5,
    textAlign: 'center',
    maxWidth: 300,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 6,
  },
  primaryBtnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
});
