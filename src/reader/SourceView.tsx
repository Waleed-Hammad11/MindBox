import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
  Platform,
  StyleSheet,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import type { Direction } from '../data/types';
import { useTheme } from '../theme';

interface SourceViewProps {
  content: string;
  fontSize: number;
  direction: Direction;
  onCopyFullSource?: () => void;
  onScrollProgress?: (ratio: number) => void;
}

export interface SourceChunk {
  key: string;
  text: string;
}

export interface SourceMetadata {
  lineCount: number;
  byteLength: number;
  sizeLabel: string;
  hasVeryLongLine: boolean;
}

const CHUNK_LINES = 60;
const CHUNK_SOFT_CHAR_LIMIT = 16_000;
const LONG_LINE_THRESHOLD = 4_000;

export function formatSourceByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return `${kb >= 10 ? Math.round(kb) : kb.toFixed(1)} KB`;
}

export function analyzeSourceContent(content: string): SourceMetadata {
  if (!content) {
    return {
      lineCount: 0,
      byteLength: 0,
      sizeLabel: '0 B',
      hasVeryLongLine: false,
    };
  }
  const lines = content.split('\n');
  const byteLength =
    typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(content).length
      : content.length;
  const hasVeryLongLine = lines.some((line) => line.length > LONG_LINE_THRESHOLD);

  return {
    lineCount: lines.length,
    byteLength,
    sizeLabel: formatSourceByteSize(byteLength),
    hasVeryLongLine,
  };
}

/**
 * Splits raw source strictly on newline boundaries into virtualizable chunks
 * without mutating or truncating any line.
 */
export function buildSourceChunks(content: string): SourceChunk[] {
  if (!content) return [];
  const lines = content.split('\n');
  const out: SourceChunk[] = [];
  let batch: string[] = [];
  let batchChars = 0;
  let chunkStartLine = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    batch.push(line);
    batchChars += line.length + 1;

    const reachedLineCap = batch.length >= CHUNK_LINES;
    const reachedCharCap = batchChars >= CHUNK_SOFT_CHAR_LIMIT;
    if (reachedLineCap || reachedCharCap) {
      out.push({ key: `c-${chunkStartLine}`, text: batch.join('\n') });
      batch = [];
      batchChars = 0;
      chunkStartLine = i + 1;
    }
  }

  if (batch.length > 0) {
    out.push({ key: `c-${chunkStartLine}`, text: batch.join('\n') });
  }

  return out;
}

export function SourceView({
  content,
  fontSize,
  direction,
  onCopyFullSource,
  onScrollProgress,
}: SourceViewProps) {
  const theme = useTheme();
  const [wrap, setWrap] = useState(true);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Literal code/HTML tags stay LTR unless the user explicitly chooses RTL reading mode.
  const resolvedDir: 'rtl' | 'ltr' = direction === 'rtl' ? 'rtl' : 'ltr';
  const scaledSize = Math.round((14.5 * fontSize) / 100);

  const meta = useMemo(() => analyzeSourceContent(content), [content]);
  const chunks = useMemo(() => buildSourceChunks(content), [content]);

  const handleCopySource = () => {
    if (!content) return;
    if (onCopyFullSource) {
      onCopyFullSource();
    } else {
      void Clipboard.setStringAsync(content);
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!onScrollProgress) return;
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const maxOffset = contentSize.height - layoutMeasurement.height;
    const ratio =
      maxOffset > 0 ? Math.max(0, Math.min(1, contentOffset.y / maxOffset)) : 0;
    onScrollProgress(ratio);
  };

  const sourceTextStyle: StyleProp<TextStyle> = [
    styles.source,
    !wrap && styles.sourceNoWrap,
    {
      color: theme.text,
      fontSize: scaledSize,
      lineHeight: Math.round(scaledSize * 1.65),
      textAlign: resolvedDir === 'rtl' ? 'right' : 'left',
      writingDirection: resolvedDir,
    },
  ];

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View
        style={[
          styles.toolbar,
          { backgroundColor: theme.surface, borderBottomColor: theme.border },
        ]}
      >
        <View style={styles.metaGroup}>
          <Text style={[styles.metaText, { color: theme.muted }]} numberOfLines={1}>
            {`${meta.lineCount} ${meta.lineCount === 1 ? 'line' : 'lines'} · ${meta.sizeLabel}`}
          </Text>
          {meta.hasVeryLongLine ? (
            <View
              style={[
                styles.longLineBadge,
                { backgroundColor: theme.goldCallout, borderColor: theme.goldBorder },
              ]}
            >
              <Text style={[styles.longLineText, { color: theme.text }]}>
                Long line (&gt;4K)
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.toolbarActions}>
          <TouchableOpacity
            style={[
              styles.toolBtn,
              {
                backgroundColor: wrap ? theme.accentSoft : theme.panel2,
                borderColor: wrap ? theme.accent : theme.border,
              },
            ]}
            onPress={() => setWrap((w) => !w)}
            accessibilityRole="switch"
            accessibilityState={{ checked: wrap }}
            accessibilityLabel="Wrap long lines"
          >
            <Feather
              name="corner-down-left"
              size={14}
              color={wrap ? theme.accent : theme.muted}
            />
            <Text
              style={[
                styles.toolBtnText,
                { color: wrap ? theme.accent : theme.text },
              ]}
            >
              Wrap
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.toolBtn,
              {
                backgroundColor: copied ? theme.accentSoft : theme.panel2,
                borderColor: copied ? theme.accent : theme.border,
                opacity: content ? 1 : 0.45,
              },
            ]}
            disabled={!content}
            onPress={handleCopySource}
            accessibilityRole="button"
            accessibilityLabel="Copy full source"
          >
            <Feather
              name={copied ? 'check' : 'copy'}
              size={14}
              color={copied ? theme.accent : theme.text}
            />
            <Text
              style={[
                styles.toolBtnText,
                { color: copied ? theme.accent : theme.text },
              ]}
            >
              {copied ? 'Copied' : 'Copy Full Source'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {chunks.length === 0 ? (
        <View style={styles.emptyBox}>
          <Feather name="file-text" size={26} color={theme.muted} />
          <Text style={[styles.emptyTitle, { color: theme.text }]}>
            Empty note
          </Text>
          <Text style={[styles.emptySub, { color: theme.muted }]}>
            No raw source content yet. Tap Edit to add content.
          </Text>
        </View>
      ) : (
        <FlatList
          data={chunks}
          keyExtractor={(item) => item.key}
          style={styles.list}
          contentContainerStyle={styles.content}
          initialNumToRender={10}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews={Platform.OS === 'android'}
          onScroll={onScrollProgress ? handleScroll : undefined}
          scrollEventThrottle={64}
          renderItem={({ item }) => {
            const textNode = (
              <Text selectable style={sourceTextStyle}>
                {item.text.length > 0 ? item.text : ' '}
              </Text>
            );

            if (wrap) return textNode;

            return (
              <ScrollView
                horizontal
                nestedScrollEnabled
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.hScrollContent}
              >
                {textNode}
              </ScrollView>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  toolbar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  metaGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  metaText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  longLineBadge: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  longLineText: {
    fontSize: 11,
    fontWeight: '700',
  },
  toolbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 9,
    borderWidth: 1,
  },
  toolBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  list: {
    flex: 1,
  },
  content: {
    padding: 16,
    paddingBottom: 48,
  },
  hScrollContent: {
    minWidth: '100%',
  },
  source: {
    fontFamily: Platform.select({
      ios: 'Menlo',
      android: 'monospace',
      default: 'monospace',
    }),
  },
  sourceNoWrap: {
    flexShrink: 0,
  },
  emptyBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  emptySub: {
    fontSize: 14,
    textAlign: 'center',
  },
});
