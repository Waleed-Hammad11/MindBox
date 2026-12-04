import React, { useState, useCallback, useRef, useEffect, type ComponentRef } from 'react';
import {
  View,
  TextInput,
  FlatList,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../src/theme';
import type { FolderFile, Note } from '../src/data/types';
import { formatFileSize } from '../src/data/file-storage';
import { detectTextDirection } from '../src/editor/direction';
import { getDB } from '../src/state';
import {
  SearchBar,
  SearchResultCard,
  ScreenTransition,
  IconBadge,
  getFileVisualMeta,
} from '../src/components';

type SearchResultItem =
  | {
      kind: 'note';
      key: string;
      note: Note;
      folderPath: string;
      updatedAt: number;
    }
  | {
      kind: 'file';
      key: string;
      file: FolderFile;
      folderPath: string;
      updatedAt: number;
    };

export default function SearchScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const searchSeqRef = useRef(0);

  useEffect(() => {
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 200);
    return () => {
      clearTimeout(focusTimer);
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const doSearch = useCallback(async (q: string) => {
    const reqId = ++searchSeqRef.current;
    const trimmed = q.trim();
    if (!trimmed) {
      setResults([]);
      setSearching(false);
      setHasSearched(false);
      return;
    }
    setSearching(true);
    setHasSearched(true);
    try {
      const db = getDB();
      const [notes, files] = await Promise.all([
        db.searchNotes(trimmed),
        db.searchFiles(trimmed),
      ]);
      if (reqId !== searchSeqRef.current) return;

      const folderPromiseCache = new Map<string, Promise<string>>();
      const resolveFolderPath = (folderId: string | null): Promise<string> => {
        if (!folderId) return Promise.resolve('');
        const existing = folderPromiseCache.get(folderId);
        if (existing) return existing;
        const pending = db
          .getFolderPath(folderId)
          .then((path) => path.map((f) => f.name).join(' › '));
        folderPromiseCache.set(folderId, pending);
        return pending;
      };

      const noteItems: SearchResultItem[] = await Promise.all(
        notes.map(async (note) => ({
          kind: 'note' as const,
          key: `note-${note.id}`,
          note,
          folderPath: await resolveFolderPath(note.folderId),
          updatedAt: note.updatedAt,
        })),
      );

      const fileItems: SearchResultItem[] = await Promise.all(
        files.map(async (file) => ({
          kind: 'file' as const,
          key: `file-${file.id}`,
          file,
          folderPath: await resolveFolderPath(file.folderId),
          updatedAt: file.updatedAt,
        })),
      );

      if (reqId !== searchSeqRef.current) return;

      const combined = [...noteItems, ...fileItems].sort(
        (a, b) => b.updatedAt - a.updatedAt,
      );
      setResults(combined);
    } catch {
      if (reqId === searchSeqRef.current) {
        setResults([]);
      }
    } finally {
      if (reqId === searchSeqRef.current) {
        setSearching(false);
      }
    }
  }, []);

  const handleChangeText = (text: string) => {
    setQuery(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      void doSearch(text);
    }, 250);
  };

  const handleClear = () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    searchSeqRef.current += 1;
    setQuery('');
    setResults([]);
    setSearching(false);
    setHasSearched(false);
  };

  return (
    <ScreenTransition direction="vertical" style={{ backgroundColor: theme.background }}>
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <View
          style={[
            styles.header,
            {
              backgroundColor: theme.panel,
              borderBottomColor: theme.border,
              paddingTop: Math.max(10, insets.top + 6),
              paddingLeft: Math.max(12, insets.left + 8),
              paddingRight: Math.max(16, insets.right + 8),
            },
          ]}
        >
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Feather name="chevron-left" size={24} color={theme.text} />
          </TouchableOpacity>
          <SearchBar
            value={query}
            onChangeText={handleChangeText}
            onClear={handleClear}
            inputRef={inputRef}
            compact
          />
        </View>

        {searching && <ActivityIndicator style={styles.loader} color={theme.h2} />}

        {!searching && (!hasSearched || results.length === 0) && (
          <KeyboardAvoidingView
            style={styles.emptyKav}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <ScrollView
              contentContainerStyle={[
                styles.empty,
                {
                  paddingLeft: Math.max(32, insets.left + 16),
                  paddingRight: Math.max(32, insets.right + 16),
                  paddingBottom: Math.max(60, insets.bottom + 24),
                },
              ]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View style={[styles.emptyIconBox, { backgroundColor: theme.panel3 }]}>
                <Feather name="search" size={28} color={theme.h2} />
              </View>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>
                {hasSearched
                  ? <>No results for &ldquo;{query.trim()}&rdquo;</>
                  : 'Search notes & study files'}
              </Text>
              <Text style={[styles.emptySub, { color: theme.muted }]}>
                {hasSearched
                  ? 'Search checks note titles, content, and study file names.'
                  : 'Search checks note titles, content, PDFs, images, and Office files.'}
              </Text>
            </ScrollView>
          </KeyboardAvoidingView>
        )}

        {!searching && hasSearched && results.length > 0 && (
          <FlatList
            data={results}
            keyExtractor={(item) => item.key}
            ListHeaderComponent={
              <View style={styles.resultsHeader} accessibilityLiveRegion="polite">
                <Text
                  accessibilityRole="header"
                  accessibilityLiveRegion="polite"
                  style={[styles.resultsLabel, { color: theme.muted }]}
                >
                  {results.length} RESULT{results.length === 1 ? '' : 'S'}
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              if (item.kind === 'note') {
                return (
                  <SearchResultCard
                    note={item.note}
                    query={query}
                    folderPath={item.folderPath}
                    onPress={() => router.push(`/note/${item.note.id}`)}
                  />
                );
              }
              const meta = getFileVisualMeta(item.file.fileKind, item.file.extension);
              const sizeStr =
                item.file.sizeBytes > 0
                  ? ` · ${formatFileSize(item.file.sizeBytes)}`
                  : '';
              const loc = item.folderPath ? `Home › ${item.folderPath}` : 'Home';
              const titleDir = detectTextDirection(item.file.name);
              const pathDir = item.folderPath ? detectTextDirection(item.folderPath) : 'ltr';
              return (
                <TouchableOpacity
                  style={[styles.fileRow, { borderBottomColor: theme.border }]}
                  onPress={() => router.push(`/file/${item.file.id}`)}
                  activeOpacity={0.65}
                  accessibilityRole="button"
                  accessibilityLabel={item.file.name}
                >
                  <IconBadge
                    name={meta.icon}
                    color={meta.color}
                    backgroundColor={meta.backgroundColor}
                  />
                  <View style={styles.fileInfo}>
                    <Text
                      style={[
                        styles.fileTitle,
                        {
                          color: theme.text,
                          textAlign: titleDir === 'rtl' ? 'right' : 'left',
                          writingDirection: titleDir,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {item.file.name}
                    </Text>
                    <Text
                      style={[
                        styles.filePath,
                        {
                          color: theme.h2,
                          textAlign: pathDir === 'rtl' ? 'right' : 'left',
                          writingDirection: pathDir,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {`${meta.label}${sizeStr} · ${loc}`}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            }}
            contentContainerStyle={[
              styles.list,
              {
                paddingLeft: insets.left,
                paddingRight: insets.right,
                paddingBottom: Math.max(32, insets.bottom + 16),
              },
            ]}
          />
        )}
      </View>
    </ScreenTransition>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  backBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loader: {
    marginTop: 28,
  },
  emptyKav: {
    flex: 1,
  },
  empty: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 24,
  },
  emptyIconBox: {
    width: 64,
    height: 64,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 18,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 6,
  },
  emptySub: {
    fontSize: 14,
    textAlign: 'center',
  },
  resultsHeader: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  resultsLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  list: {
    paddingBottom: 32,
  },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 62,
    gap: 14,
  },
  fileInfo: {
    flex: 1,
  },
  fileTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 3,
  },
  filePath: {
    fontSize: 13,
  },
});
