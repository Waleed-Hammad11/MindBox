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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Direction } from '../data/types';
import { useTheme } from '../theme';

interface SourceViewProps {
  content: string;
  fontSize: number;
  direction: Direction;
  onCopyFullSource?: () => Promise<boolean> | boolean | void;
  onShareSource?: () => void;
  onScrollProgress?: (ratio: number) => void;
  onScrollY?: (scrollY: number) => void;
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
const MAX_SINGLE_LINE_CHARS = 12_000;
const LONG_LINE_THRESHOLD = 4_000;

function countUtf8Bytes(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export function formatSourceByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  return `${kb >= 10 ? Math.round(kb) : kb.toFixed(1)} KB`;
}

export interface SourceAnalysisResult {
  meta: SourceMetadata;
  chunks: SourceChunk[];
}

/**
 * Computes source metadata and newline-delimited chunks in a single pass
 * without mutating or truncating any line.
 */
export function analyzeAndChunkSource(content: string): SourceAnalysisResult {
  if (!content) {
    return {
      meta: {
        lineCount: 0,
        byteLength: 0,
        sizeLabel: '0 B',
        hasVeryLongLine: false,
      },
      chunks: [],
    };
  }

  const lines = content.split('\n');
  const byteLength = countUtf8Bytes(content);

  let hasVeryLongLine = false;
  const chunks: SourceChunk[] = [];
  let batch: string[] = [];
  let batchChars = 0;
  let chunkStartLine = 0;

  const flushBatch = (nextStartLine: number) => {
    if (batch.length > 0) {
      chunks.push({ key: `c-${chunkStartLine}`, text: batch.join('\n') });
      batch = [];
      batchChars = 0;
    }
    chunkStartLine = nextStartLine;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > LONG_LINE_THRESHOLD) {
      hasVeryLongLine = true;
    }

    if (line.length > MAX_SINGLE_LINE_CHARS) {
      flushBatch(i + 1);
      let offset = 0;
      while (offset < line.length) {
        let end = Math.min(line.length, offset + MAX_SINGLE_LINE_CHARS);
        if (end < line.length) {
          const prevCode = line.charCodeAt(end - 1);
          if (prevCode >= 0xd800 && prevCode <= 0xdbff) {
            end -= 1;
          }
        }
        chunks.push({
          key: `c-${i}-s${offset}`,
          text: line.slice(offset, end),
        });
        offset = end;
      }
      continue;
    }

    batch.push(line);
    batchChars += line.length + 1;

    if (batch.length >= CHUNK_LINES || batchChars >= CHUNK_SOFT_CHAR_LIMIT) {
      flushBatch(i + 1);
    }
  }

  flushBatch(lines.length);

  return {
    meta: {
      lineCount: lines.length,
      byteLength,
      sizeLabel: formatSourceByteSize(byteLength),
      hasVeryLongLine,
    },
    chunks,
  };
}

export function analyzeSourceContent(content: string): SourceMetadata {
  return analyzeAndChunkSource(content).meta;
}

/**
 * Splits raw source strictly on newline boundaries into virtualizable chunks
 * without mutating or truncating any line.
 */
export function buildSourceChunks(content: string): SourceChunk[] {
  return analyzeAndChunkSource(content).chunks;
}

export function SourceView({
  content,
  fontSize,
  direction,
  onCopyFullSource,
  onShareSource,
  onScrollProgress,
  onScrollY,
}: SourceViewProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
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

  const { meta, chunks } = useMemo(() => analyzeAndChunkSource(content), [content]);

  const handleCopySource = async () => {
    if (!content) return;
    let ok = false;
    try {
      if (onCopyFullSource) {
        const res = await onCopyFullSource();
        ok = res !== false;
      } else {
        const res = await Clipboard.setStringAsync(content);
        ok = res !== false;
      }
    } catch {
      ok = false;
    }
    if (!ok) return;
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const y = Math.max(0, contentOffset.y);
    onScrollY?.(y);
    if (!onScrollProgress) return;
    const maxOffset = contentSize.height - layoutMeasurement.height;
    const ratio =
      maxOffset > 0 ? Math.max(0, Math.min(1, y / maxOffset)) : 0;
    onScrollProgress(ratio);
  };

  const webPreStyle: TextStyle | undefined =
    !wrap && Platform.OS === 'web'
      ? ({ whiteSpace: 'pre' } as unknown as TextStyle)
      : undefined;

  const sourceTextStyle: StyleProp<TextStyle> = [
    styles.source,
    !wrap && styles.sourceNoWrap,
    webPreStyle,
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
          {
            backgroundColor: theme.surface,
            borderBottomColor: theme.border,
            paddingLeft: Math.max(14, insets.left + 8),
            paddingRight: Math.max(14, insets.right + 8),
          },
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
            onPress={() => void handleCopySource()}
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

          {onShareSource ? (
            <TouchableOpacity
              style={[
                styles.toolBtn,
                {
                  backgroundColor: theme.panel2,
                  borderColor: theme.border,
                  opacity: content ? 1 : 0.45,
                },
              ]}
              disabled={!content}
              onPress={onShareSource}
              accessibilityRole="button"
              accessibilityLabel="Share source"
            >
              <Feather name="share-2" size={14} color={theme.text} />
              <Text style={[styles.toolBtnText, { color: theme.text }]}>
                Share
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {chunks.length === 0 ? (
        <View
          style={[
            styles.emptyBox,
            {
              paddingLeft: Math.max(28, insets.left + 16),
              paddingRight: Math.max(28, insets.right + 16),
            },
          ]}
        >
          <Feather name="file-text" size={26} color={theme.muted} />
          <Text style={[styles.emptyTitle, { color: theme.text }]}>
            Empty note
          </Text>
          <Text style={[styles.emptySub, { color: theme.muted }]}>
            No raw source content yet. Tap Edit to add content.
          </Text>
        </View>
      ) : wrap ? (
        <FlatList
          data={chunks}
          keyExtractor={(item) => item.key}
          style={styles.list}
          contentContainerStyle={[
            styles.content,
            {
              paddingLeft: Math.max(16, insets.left + 8),
              paddingRight: Math.max(16, insets.right + 8),
            },
          ]}
          initialNumToRender={10}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews={false}
          onScroll={onScrollProgress || onScrollY ? handleScroll : undefined}
          scrollEventThrottle={16}
          renderItem={({ item }) => (
            <Text selectable style={sourceTextStyle}>
              {item.text.length > 0 ? item.text : ' '}
            </Text>
          )}
        />
      ) : (
        <ScrollView
          horizontal
          nestedScrollEnabled
          style={styles.list}
          showsHorizontalScrollIndicator={true}
          contentContainerStyle={styles.hScrollContent}
        >
          <FlatList
            data={chunks}
            keyExtractor={(item) => item.key}
            style={styles.list}
            contentContainerStyle={[
              styles.content,
              {
                paddingLeft: Math.max(16, insets.left + 8),
                paddingRight: Math.max(16, insets.right + 8),
              },
            ]}
            initialNumToRender={10}
            maxToRenderPerBatch={8}
            windowSize={7}
            removeClippedSubviews={false}
            onScroll={onScrollProgress ? handleScroll : undefined}
            scrollEventThrottle={64}
            renderItem={({ item }) => (
              <Text selectable style={sourceTextStyle}>
                {item.text.length > 0 ? item.text : ' '}
              </Text>
            )}
          />
        </ScrollView>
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
    flexGrow: 1,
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
