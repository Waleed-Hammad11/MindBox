import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
import { createWebBlobUrl } from '../data/file-storage';

interface ImageViewerProps {
  file: FolderFile;
}

export function ImageViewer({ file }: ImageViewerProps) {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const [uri, setUri] = useState<string | null>(
    Platform.OS === 'web' ? null : file.localUri,
  );
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    if (Platform.OS !== 'web') {
      setUri(file.localUri);
      return;
    }
    let active = true;
    let created: string | null = null;
    void createWebBlobUrl(file).then((url) => {
      if (!active) {
        if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
        return;
      }
      created = url;
      setUri(url);
    });
    return () => {
      active = false;
      if (created && created.startsWith('blob:')) URL.revokeObjectURL(created);
    };
  }, [file]);

  if (!uri) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={theme.h2} />
      </View>
    );
  }

  const baseW = Math.max(240, width - 16);
  const baseH = Math.max(260, height - 160);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        horizontal
        contentContainerStyle={styles.hScroll}
        showsHorizontalScrollIndicator={false}
      >
        <ScrollView
          contentContainerStyle={styles.vScroll}
          showsVerticalScrollIndicator={false}
          maximumZoomScale={4}
          minimumZoomScale={1}
        >
          <Image
            source={{ uri }}
            style={{
              width: Math.round(baseW * zoom),
              height: Math.round(baseH * zoom),
            }}
            resizeMode="contain"
          />
        </ScrollView>
      </ScrollView>

      <View
        style={[
          styles.zoomBar,
          { backgroundColor: theme.panel, borderColor: theme.border },
        ]}
      >
        <TouchableOpacity
          style={styles.zoomBtn}
          onPress={() => setZoom((z) => Math.max(0.75, +(z - 0.5).toFixed(2)))}
        >
          <Feather name="zoom-out" size={18} color={theme.text} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.zoomBtn}
          onPress={() => setZoom(1)}
        >
          <Text style={[styles.zoomText, { color: theme.text }]}>
            {Math.round(zoom * 100)}%
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.zoomBtn}
          onPress={() => setZoom((z) => Math.min(4, +(z + 0.5).toFixed(2)))}
        >
          <Feather name="zoom-in" size={18} color={theme.text} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  hScroll: { flexGrow: 1, justifyContent: 'center' },
  vScroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 8 },
  zoomBar: {
    position: 'absolute',
    bottom: 20,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 6,
    elevation: 4,
  },
  zoomBtn: {
    minWidth: 38,
    minHeight: 36,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  zoomText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
