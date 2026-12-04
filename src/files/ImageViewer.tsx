import React, { useState } from 'react';
import {
  ActivityIndicator,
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
import { useWebBlobUrl } from '../hooks/useWebBlobUrl';
import { OfficeFallbackView } from './OfficeFallbackView';

interface ImageViewerProps {
  file: FolderFile;
}

function ImageViewerInner({ file }: ImageViewerProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  const { url: uri, loading, error: blobError } = useWebBlobUrl(
    file.localUri,
    file.mimeType,
  );
  const [zoom, setZoom] = useState(1);
  const [imgErrState, setImgErrState] = useState<{
    uri: string;
    message: string;
  } | null>(null);

  const imgError =
    uri && imgErrState?.uri === uri ? imgErrState.message : null;

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.h2} />
      </View>
    );
  }

  if (blobError || imgError || !uri) {
    return (
      <OfficeFallbackView
        file={file}
        icon="image"
        iconColor="#8fc37a"
        message={imgError ?? blobError ?? 'Unable to display this image.'}
      />
    );
  }

  const isLandscape = width > height;
  const horizontalInset = insets.left + insets.right;
  const verticalChrome = isLandscape ? 112 : 160;
  const viewportW = Math.max(200, width - horizontalInset);
  const viewportH = Math.max(180, height - insets.top - insets.bottom - verticalChrome);
  const baseW = Math.max(200, viewportW - 16);
  const baseH = viewportH;
  const scaledW = Math.round(baseW * zoom);
  const scaledH = Math.round(baseH * zoom);
  const overflowsX = scaledW + 16 > viewportW;
  const overflowsY = scaledH + 16 > viewportH;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        horizontal
        contentContainerStyle={[
          styles.hScroll,
          !overflowsX && styles.centerContent,
        ]}
        showsHorizontalScrollIndicator={overflowsX}
      >
        <ScrollView
          contentContainerStyle={[
            styles.vScroll,
            !overflowsY && styles.centerContent,
          ]}
          showsVerticalScrollIndicator={overflowsY}
          maximumZoomScale={4}
          minimumZoomScale={1}
        >
          <Image
            source={{ uri }}
            onError={() =>
              setImgErrState({ uri, message: 'Image file could not be decoded.' })
            }
            style={{
              width: scaledW,
              height: scaledH,
            }}
            resizeMode="contain"
          />
        </ScrollView>
      </ScrollView>

      <View
        style={[
          styles.zoomBar,
          {
            backgroundColor: theme.panel,
            borderColor: theme.border,
            bottom: Math.max(isLandscape ? 10 : 20, insets.bottom + 8),
            maxWidth: Math.max(180, viewportW - 16),
          },
        ]}
      >
        <TouchableOpacity
          style={styles.zoomBtn}
          onPress={() => setZoom((z) => Math.max(0.75, +(z - 0.5).toFixed(2)))}
          accessibilityRole="button"
          accessibilityLabel="Zoom out"
        >
          <Feather name="zoom-out" size={18} color={theme.text} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.zoomBtn}
          onPress={() => setZoom(1)}
          accessibilityRole="button"
          accessibilityLabel="Reset zoom"
        >
          <Text style={[styles.zoomText, { color: theme.text }]}>
            {Math.round(zoom * 100)}%
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.zoomBtn}
          onPress={() => setZoom((z) => Math.min(4, +(z + 0.5).toFixed(2)))}
          accessibilityRole="button"
          accessibilityLabel="Zoom in"
        >
          <Feather name="zoom-in" size={18} color={theme.text} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

export function ImageViewer({ file }: ImageViewerProps) {
  return <ImageViewerInner key={file.id} file={file} />;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  hScroll: { flexGrow: 1 },
  vScroll: { flexGrow: 1, padding: 8 },
  centerContent: { justifyContent: 'center', alignItems: 'center' },
  zoomBar: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    gap: 4,
    elevation: 4,
  },
  zoomBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  zoomText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
