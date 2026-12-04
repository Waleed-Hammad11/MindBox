import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
  buildWordDocumentHtml,
  parseWordBuffer,
  type WordDocument,
  type WordHeading,
} from './docx-parser';
import { WebContentFrame } from './WebContentFrame';
import { OfficeFallbackView } from './OfficeFallbackView';

interface WordViewerProps {
  file: FolderFile;
  onScrollY?: (scrollY: number) => void;
}

const MIN_ZOOM = 0.75;
const MAX_ZOOM = 1.75;
const ZOOM_STEP = 0.25;
const SEARCH_DEBOUNCE_MS = 200;

function WordViewerInner({ file, onScrollY }: WordViewerProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const requestKey = `${file.id}:${file.localUri}:${file.extension}`;
  const [loadState, setLoadState] = useState<{
    key: string;
    doc: WordDocument | null;
    error: string | null;
  }>({ key: '', doc: null, error: null });

  const [paperMode, setPaperMode] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [showOutline, setShowOutline] = useState(false);
  const [activeAnchorId, setActiveAnchorId] = useState<string | undefined>(undefined);

  const fileNameRef = useRef(file.name);
  useEffect(() => {
    fileNameRef.current = file.name;
  }, [file.name]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchQuery]);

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
            const parsed = parseWordBuffer(
              bytes,
              fileNameRef.current,
              file.extension,
            );
            if (active) {
              setLoadState({ key: currentKey, doc: parsed, error: null });
            }
          } catch (err) {
            if (active) {
              setLoadState({
                key: currentKey,
                doc: null,
                error:
                  err instanceof Error
                    ? err.message
                    : 'Unable to render this Word document.',
              });
            }
          }
        });
      })
      .catch((err) => {
        if (active) {
          setLoadState({
            key: currentKey,
            doc: null,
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
  const doc = isCurrent ? loadState.doc : null;
  const error = isCurrent ? loadState.error : null;

  const rendered = useMemo(() => {
    if (!doc) return { html: '', matchCount: 0 };
    return buildWordDocumentHtml(doc, theme, {
      paperMode,
      zoom,
      searchQuery: showSearch ? debouncedQuery : undefined,
      anchorId: activeAnchorId,
    });
  }, [doc, theme, paperMode, zoom, showSearch, debouncedQuery, activeAnchorId]);

  const handleSelectHeading = useCallback((heading: WordHeading) => {
    setShowOutline(false);
    setActiveAnchorId(heading.id);
  }, []);

  if (error) {
    return (
      <OfficeFallbackView
        file={file}
        icon="file-text"
        iconColor={theme.h2}
        message={error}
      />
    );
  }

  if (!doc) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.h2} />
        <Text style={[styles.loadingText, { color: theme.muted }]}>
          Loading document offline…
        </Text>
      </View>
    );
  }

  const horizontalPadding = Math.max(10, insets.left, insets.right);
  const zoomPct = `${Math.round(zoom * 100)}%`;

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View
        style={[
          styles.toolbarWrap,
          isLandscape && styles.toolbarCompact,
          {
            backgroundColor: theme.panel2,
            borderBottomColor: theme.border,
            paddingLeft: horizontalPadding,
            paddingRight: horizontalPadding,
          },
        ]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.toolbarRow}
        >
          <TouchableOpacity
            style={[
              styles.toolBtn,
              {
                backgroundColor: paperMode ? theme.accent : theme.surface,
                borderColor: paperMode ? theme.accent : theme.border,
              },
            ]}
            onPress={() => setPaperMode((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={paperMode ? 'Switch to Theme mode' : 'Switch to Paper mode'}
          >
            <Feather
              name={paperMode ? 'file' : 'moon'}
              size={14}
              color={paperMode ? theme.onAccent : theme.text}
            />
            <Text
              style={[
                styles.toolBtnText,
                { color: paperMode ? theme.onAccent : theme.text },
              ]}
            >
              {paperMode ? 'Paper' : 'Theme'}
            </Text>
          </TouchableOpacity>

          <View
            style={[
              styles.zoomGroup,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <TouchableOpacity
              style={styles.zoomBtn}
              onPress={() =>
                setZoom((z) => Math.max(MIN_ZOOM, Math.round((z - ZOOM_STEP) * 100) / 100))
              }
              disabled={zoom <= MIN_ZOOM}
              accessibilityRole="button"
              accessibilityLabel="Zoom out"
            >
              <Feather
                name="minus"
                size={14}
                color={zoom <= MIN_ZOOM ? theme.muted : theme.text}
              />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.zoomResetBtn}
              onPress={() => setZoom(1)}
              accessibilityRole="button"
              accessibilityLabel={`Reset zoom from ${zoomPct}`}
            >
              <Text style={[styles.zoomText, { color: theme.text }]}>{zoomPct}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.zoomBtn}
              onPress={() =>
                setZoom((z) => Math.min(MAX_ZOOM, Math.round((z + ZOOM_STEP) * 100) / 100))
              }
              disabled={zoom >= MAX_ZOOM}
              accessibilityRole="button"
              accessibilityLabel="Zoom in"
            >
              <Feather
                name="plus"
                size={14}
                color={zoom >= MAX_ZOOM ? theme.muted : theme.text}
              />
            </TouchableOpacity>
          </View>

          {doc.headings.length > 0 ? (
            <TouchableOpacity
              style={[
                styles.toolBtn,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
              onPress={() => setShowOutline(true)}
              accessibilityRole="button"
              accessibilityLabel="Open document outline"
            >
              <Feather name="list" size={14} color={theme.text} />
              <Text style={[styles.toolBtnText, { color: theme.text }]}>
                Outline
              </Text>
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={[
              styles.toolBtn,
              {
                backgroundColor: showSearch ? theme.accent : theme.surface,
                borderColor: showSearch ? theme.accent : theme.border,
              },
            ]}
            onPress={() => {
              setShowSearch((prev) => {
                if (prev) {
                  setSearchQuery('');
                  setDebouncedQuery('');
                }
                return !prev;
              });
            }}
            accessibilityRole="button"
            accessibilityLabel="Toggle find in document"
          >
            <Feather
              name="search"
              size={14}
              color={showSearch ? theme.onAccent : theme.text}
            />
            <Text
              style={[
                styles.toolBtnText,
                { color: showSearch ? theme.onAccent : theme.text },
              ]}
            >
              Find
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.toolBtn,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
            onPress={handleOpenExternal}
            accessibilityRole="button"
            accessibilityLabel="Open with external app"
          >
            <Feather name="external-link" size={14} color={theme.text} />
            <Text style={[styles.toolBtnText, { color: theme.text }]}>
              Open App
            </Text>
          </TouchableOpacity>
        </ScrollView>

        {showSearch ? (
          <View style={styles.searchRow}>
            <View
              style={[
                styles.searchBox,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Feather name="search" size={15} color={theme.muted} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Find in document…"
                placeholderTextColor={theme.muted}
                style={[styles.searchInput, { color: theme.text }]}
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
                accessibilityLabel="Find in document"
              />
              {debouncedQuery.trim() ? (
                <View
                  style={[
                    styles.matchBadge,
                    { backgroundColor: theme.accentSoft },
                  ]}
                >
                  <Text style={[styles.matchBadgeText, { color: theme.accent }]}>
                    {rendered.matchCount}
                  </Text>
                </View>
              ) : null}
              {searchQuery ? (
                <TouchableOpacity
                  style={styles.clearBtn}
                  onPress={() => {
                    setSearchQuery('');
                    setDebouncedQuery('');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                >
                  <Feather name="x" size={16} color={theme.muted} />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>

      <WebContentFrame
        html={rendered.html}
        title={doc.title}
        allowScripts={Boolean(activeAnchorId)}
        onScrollY={onScrollY}
      />

      <Modal
        visible={showOutline}
        transparent
        animationType="fade"
        onRequestClose={() => setShowOutline(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View
              style={[
                styles.modalHeader,
                { borderBottomColor: theme.border },
              ]}
            >
              <Text style={[styles.modalTitle, { color: theme.text }]}>
                Document Outline
              </Text>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setShowOutline(false)}
                accessibilityRole="button"
                accessibilityLabel="Close outline"
              >
                <Feather name="x" size={18} color={theme.text} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={doc.headings}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[
                    styles.headingRow,
                    {
                      paddingLeft: 14 + (Math.max(1, item.level) - 1) * 14,
                      borderBottomColor: theme.border,
                    },
                  ]}
                  onPress={() => handleSelectHeading(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`Jump to ${item.text}`}
                >
                  <Text
                    style={[
                      styles.headingText,
                      {
                        color: item.level === 1 ? theme.h1 : theme.text,
                        fontWeight: item.level <= 2 ? '700' : '500',
                      },
                    ]}
                    numberOfLines={2}
                  >
                    {item.text}
                  </Text>
                </TouchableOpacity>
              )}
            />
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

export function WordViewer({ file, onScrollY }: WordViewerProps) {
  return (
    <WordViewerInner
      key={`${file.id}:${file.localUri}`}
      file={file}
      onScrollY={onScrollY}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    padding: 24,
  },
  loadingText: {
    fontSize: 13.5,
  },
  toolbarWrap: {
    borderBottomWidth: 1,
    paddingVertical: 8,
    gap: 8,
  },
  toolbarCompact: {
    paddingVertical: 6,
    gap: 6,
  },
  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 11,
    borderRadius: 9,
    borderWidth: 1,
  },
  toolBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  zoomGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 36,
    borderRadius: 9,
    borderWidth: 1,
    overflow: 'hidden',
  },
  zoomBtn: {
    minWidth: 34,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomResetBtn: {
    paddingHorizontal: 6,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomText: {
    fontSize: 12,
    fontWeight: '600',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 38,
    paddingHorizontal: 10,
    borderRadius: 9,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 6,
  },
  matchBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  matchBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  clearBtn: {
    minWidth: 28,
    minHeight: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '75%',
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  modalCloseBtn: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headingRow: {
    paddingVertical: 11,
    paddingRight: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headingText: {
    fontSize: 13.5,
    lineHeight: 19,
  },
});
