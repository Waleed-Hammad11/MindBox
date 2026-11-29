import React, { useState, useCallback, useRef, useEffect, type ComponentRef } from 'react';
import {
  View,
  TextInput,
  FlatList,
  Text,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { useRouter, Stack } from 'expo-router';
import { useTheme } from '../src/theme';
import { Note } from '../src/data/types';
import { getDB } from '../src/state';
import { SearchBar, SearchResultCard } from '../src/components';

interface SearchResultItem {
  note: Note;
  folderPath: string;
}

export default function SearchScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<ComponentRef<typeof TextInput> | null>(null);

  useEffect(() => {
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 250);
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
    }, 300);
  };

  const handleClear = () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setQuery('');
    setResults([]);
    setHasSearched(false);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen options={{ title: 'Search', headerBackTitle: 'Home' }} />

      <SearchBar
        value={query}
        onChangeText={handleChangeText}
        onClear={handleClear}
        inputRef={inputRef}
      />

      {searching && <ActivityIndicator style={styles.loader} color={theme.h2} />}

      {!searching && !hasSearched && (
        <View style={styles.empty}>
          <Text style={[styles.emptyText, { color: theme.muted }]}>
            Search your notes
          </Text>
        </View>
      )}

      {!searching && hasSearched && results.length === 0 && (
        <View style={styles.empty}>
          <Text style={[styles.emptyText, { color: theme.muted }]}>
            No results found
          </Text>
        </View>
      )}

      <FlatList
        data={results}
        keyExtractor={(item) => item.note.id}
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loader: {
    marginTop: 20,
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
  },
  list: {
    paddingVertical: 8,
  },
});
