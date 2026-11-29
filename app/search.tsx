import React, { useState, useCallback, useRef, useEffect, type ComponentRef } from 'react';
import {
  View,
  TextInput,
  FlatList,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../src/theme';
import type { Note } from '../src/data/types';
import { getDB } from '../src/state';
import { SearchBar, SearchResultCard, ScreenTransition } from '../src/components';

interface SearchResultItem {
  note: Note;
  folderPath: string;
}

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

  useEffect(() => {
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 200);
    return () => {
      clearTimeout(focusTimer);
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const doSearch = useCallback(async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setResults([]);
      setHasSearched(false);
      return;
    }
    setSearching(true);
    setHasSearched(true);
    try {
      const db = getDB();
      const notes = await db.searchNotes(trimmed);
      const withPaths = await Promise.all(
        notes.map(async (note) => {
          let folderPath = '';
          if (note.folderId) {
            const path = await db.getFolderPath(note.folderId);
            folderPath = path.map((f) => f.name).join(' › ');
          }
          return { note, folderPath };
        }),
      );
      setResults(withPaths);
    } finally {
      setSearching(false);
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
    setQuery('');
    setResults([]);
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
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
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

      {!searching && !hasSearched && (
        <View style={styles.empty}>
          <View style={[styles.emptyIconBox, { backgroundColor: theme.panel3 }]}>
            <Feather name="search" size={28} color={theme.h2} />
          </View>
          <Text style={[styles.emptyTitle, { color: theme.text }]}>
            Search your notes
          </Text>
          <Text style={[styles.emptySub, { color: theme.muted }]}>
            Search checks note titles and content.
          </Text>
        </View>
      )}

      {!searching && hasSearched && results.length === 0 && (
        <View style={styles.empty}>
          <View style={[styles.emptyIconBox, { backgroundColor: theme.panel3 }]}>
            <Feather name="search" size={28} color={theme.h2} />
          </View>
          <Text style={[styles.emptyTitle, { color: theme.text }]}>
            No results for "{query.trim()}"
          </Text>
          <Text style={[styles.emptySub, { color: theme.muted }]}>
            Search checks note titles and content.
          </Text>
        </View>
      )}

      {!searching && hasSearched && results.length > 0 && (
        <FlatList
          data={results}
          keyExtractor={(item) => item.note.id}
          ListHeaderComponent={
            <View style={styles.resultsHeader}>
              <Text style={[styles.resultsLabel, { color: theme.muted }]}>
                {results.length} RESULT{results.length === 1 ? '' : 'S'}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <SearchResultCard
              note={item.note}
              query={query}
              folderPath={item.folderPath}
              onPress={() => router.push(`/note/${item.note.id}`)}
            />
          )}
          contentContainerStyle={styles.list}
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
    paddingRight: 16,
    paddingLeft: 4,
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
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
    paddingBottom: 60,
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
});
