import React, { useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect, Stack } from 'expo-router';
import { useTheme } from '../../../src/theme';
import { useNoteStore } from '../../../src/state';

export default function ReaderScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { note, loadNote } = useNoteStore();

  useFocusEffect(
    useCallback(() => {
      if (id) void loadNote(id);
    }, [id, loadNote]),
  );

  if (!note) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <Text style={[styles.loading, { color: theme.muted }]}>Loading...</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={{
          title: note.title,
          headerRight: () => (
            <TouchableOpacity
              onPress={() => router.push(`/note/${id}/edit`)}
              style={styles.editBtn}
            >
              <Text style={[styles.editText, { color: theme.h2 }]}>Edit</Text>
            </TouchableOpacity>
          ),
        }}
      />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={[styles.title, { color: theme.h1 }]}>{note.title}</Text>
        <Text style={[styles.body, { color: theme.text }]}>
          {note.content || 'No content yet. Tap Edit to start writing.'}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loading: { padding: 20, textAlign: 'center', marginTop: 40, fontSize: 16 },
  scroll: { flex: 1 },
  content: { padding: 16 },
  title: { fontSize: 24, fontWeight: '700', marginBottom: 16 },
  body: { fontSize: 16, lineHeight: 24 },
  editBtn: {
    padding: 8,
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  editText: { fontSize: 16, fontWeight: '600' },
});
