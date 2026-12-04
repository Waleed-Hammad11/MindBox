import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
  buildXlsxSheetRender,
  parseXlsxBuffer,
  type XlsxWorkbook,
} from './xlsx-parser';
import { WebContentFrame } from './WebContentFrame';
import { OfficeFallbackView } from './OfficeFallbackView';

interface XlsxViewerProps {
  file: FolderFile;
  onScrollY?: (scrollY: number) => void;
}

const PAGE_SIZE = 500;
const FILTER_DEBOUNCE_MS = 200;

function XlsxViewerInner({ file, onScrollY }: XlsxViewerProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const requestKey = `${file.id}:${file.localUri}:${file.extension}`;
  const [loadState, setLoadState] = useState<{
    key: string;
    workbook: XlsxWorkbook | null;
    error: string | null;
  }>({ key: '', workbook: null, error: null });
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [filterQuery, setFilterQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [page, setPage] = useState(1);

  const fileNameRef = useRef(file.name);
  useEffect(() => {
    fileNameRef.current = file.name;
  }, [file.name]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(filterQuery);
      setPage(1);
    }, FILTER_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [filterQuery]);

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
            const parsed = parseXlsxBuffer(
              bytes,
              fileNameRef.current,
              file.extension,
            );
            if (active) {
              setLoadState({ key: currentKey, workbook: parsed, error: null });
            }
          } catch (err) {
            if (active) {
              setLoadState({
                key: currentKey,
                workbook: null,
                error:
                  err instanceof Error
                    ? err.message
                    : 'Unable to render this Excel workbook.',
              });
            }
          }
        });
      })
      .catch((err) => {
        if (active) {
          setLoadState({
            key: currentKey,
            workbook: null,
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
    void openFileWithExternalApp(file).catch(() => {
      // Handled inside OfficeFallbackView or external opener
    });
  }, [file]);

  const isCurrent = loadState.key === requestKey;
  const workbook = isCurrent ? loadState.workbook : null;
  const error = isCurrent ? loadState.error : null;

  const activeSheet =
    workbook?.sheets[activeSheetIdx] ?? workbook?.sheets[0] ?? null;

  const renderResult = useMemo(() => {
    if (!activeSheet) {
      return { html: '', matchingRows: 0, totalRows: 0 };
    }
    return buildXlsxSheetRender(activeSheet, theme, {
      filterQuery: debouncedQuery,
      page,
      pageSize: PAGE_SIZE,
    });
  }, [activeSheet, theme, debouncedQuery, page]);

  const totalPages = Math.max(
    1,
    Math.ceil(renderResult.matchingRows / PAGE_SIZE),
  );
  const safePage = Math.min(page, totalPages);

  if (error) {
    return (
      <OfficeFallbackView
        file={file}
        icon="grid"
        iconColor={theme.h2}
        message={error}
      />
    );
  }

  if (!workbook || !activeSheet) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.h2} />
        <Text style={[styles.loadingText, { color: theme.muted }]}>
          Loading spreadsheet offline…
        </Text>
      </View>
    );
  }

  const horizontalPadding = Math.max(10, insets.left, insets.right);
  const isTruncated = Boolean(
    activeSheet.truncatedRows || activeSheet.truncatedCols,
  );

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View
        style={[
          styles.controlsWrap,
          isLandscape && styles.controlsWrapCompact,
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
          contentContainerStyle={styles.tabsRow}
          accessibilityRole="tablist"
        >
          {workbook.sheets.map((sheet, idx) => {
            const isActive = idx === activeSheetIdx;
            return (
              <TouchableOpacity
                key={`${sheet.name}-${idx}`}
                onPress={() => {
                  setActiveSheetIdx(idx);
                  setPage(1);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={`Sheet ${sheet.name}`}
                style={[
                  styles.sheetTab,
                  {
                    backgroundColor: isActive ? theme.accent : theme.surface,
                    borderColor: isActive ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.sheetTabText,
                    { color: isActive ? theme.onAccent : theme.text },
                  ]}
                  numberOfLines={1}
                >
                  {sheet.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.filterRow}>
          <View
            style={[
              styles.searchBox,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Feather name="search" size={15} color={theme.muted} />
            <TextInput
              value={filterQuery}
              onChangeText={setFilterQuery}
              placeholder="Filter rows…"
              placeholderTextColor={theme.muted}
              style={[styles.searchInput, { color: theme.text }]}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Filter spreadsheet rows"
            />
            {filterQuery ? (
              <TouchableOpacity
                style={styles.clearBtn}
                onPress={() => {
                  setFilterQuery('');
                  setDebouncedQuery('');
                  setPage(1);
                }}
                accessibilityRole="button"
                accessibilityLabel="Clear filter"
              >
                <Feather name="x" size={16} color={theme.muted} />
              </TouchableOpacity>
            ) : null}
          </View>

          <View
            style={[
              styles.badge,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.badgeText, { color: theme.muted }]}>
              {activeSheet.rowCount}×{activeSheet.colCount}
            </Text>
          </View>

          <TouchableOpacity
            style={[styles.openAppBtn, { borderColor: theme.border }]}
            onPress={handleOpenExternal}
            accessibilityRole="button"
            accessibilityLabel="Open with external app"
          >
            <Feather name="external-link" size={15} color={theme.text} />
            {!isLandscape ? (
              <Text style={[styles.openAppText, { color: theme.text }]}>
                Open App
              </Text>
            ) : null}
          </TouchableOpacity>
        </View>

        {isTruncated ? (
          <Text style={[styles.truncNote, { color: theme.h4 }]}>
            Large sheet preview capped at 5,000 rows × 256 columns. Open in an external app to view all data.
          </Text>
        ) : null}

        {totalPages > 1 ? (
          <View style={styles.paginationRow}>
            <TouchableOpacity
              style={[styles.pageBtn, { borderColor: theme.border }]}
              onPress={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
              accessibilityRole="button"
              accessibilityLabel="Previous page"
            >
              <Feather
                name="chevron-left"
                size={16}
                color={safePage <= 1 ? theme.muted : theme.text}
              />
              <Text
                style={[
                  styles.pageBtnText,
                  { color: safePage <= 1 ? theme.muted : theme.text },
                ]}
              >
                Prev
              </Text>
            </TouchableOpacity>

            <Text style={[styles.pageInfo, { color: theme.muted }]}>
              Page {safePage} / {totalPages} ({renderResult.matchingRows} rows)
            </Text>

            <TouchableOpacity
              style={[styles.pageBtn, { borderColor: theme.border }]}
              onPress={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage >= totalPages}
              accessibilityRole="button"
              accessibilityLabel="Next page"
            >
              <Text
                style={[
                  styles.pageBtnText,
                  { color: safePage >= totalPages ? theme.muted : theme.text },
                ]}
              >
                Next
              </Text>
              <Feather
                name="chevron-right"
                size={16}
                color={safePage >= totalPages ? theme.muted : theme.text}
              />
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      <WebContentFrame
        html={renderResult.html}
        title={file.name}
        onScrollY={onScrollY}
        style={styles.webWrap}
      />
    </KeyboardAvoidingView>
  );
}

export function XlsxViewer({ file, onScrollY }: XlsxViewerProps) {
  return <XlsxViewerInner key={file.id} file={file} onScrollY={onScrollY} />;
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
  controlsWrap: {
    paddingVertical: 8,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  controlsWrapCompact: {
    paddingVertical: 6,
    gap: 6,
  },
  tabsRow: {
    gap: 6,
    alignItems: 'center',
  },
  sheetTab: {
    paddingHorizontal: 14,
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    maxWidth: 180,
  },
  sheetTabText: {
    fontSize: 13,
    fontWeight: '600',
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    paddingStart: 10,
    minHeight: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 6,
  },
  clearBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badge: {
    paddingHorizontal: 10,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  openAppBtn: {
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
  openAppText: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  truncNote: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 12,
    minWidth: 44,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
  },
  pageBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
  pageInfo: {
    fontSize: 12.5,
    fontWeight: '600',
  },
  webWrap: {
    flex: 1,
  },
});
