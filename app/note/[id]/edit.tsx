import React, { useEffect } from 'react';
import { View, TextInput, Text, StyleSheet } from 'react-native';
import { useLocalSearchParams, Stack } from 'expo-router';
import { useTheme } from '../../../src/theme';
import { useNoteStore } from '../../../src/state';

export default function EditorScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { note, isDirty, loadNote, updateTitle, updateContent, cleanup } =
    useNoteStore();

  useEffect(() => {
    if (id) void loadNote(id);
    return () => {
      cleanup();
    };
  }, [id, loadNote, cleanup]);

  if (!note) {
    return <View style={[styles.container, { backgroundColor: theme.background }]} />;
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={{
          title: 'Edit',
          headerRight: () => (
            <Text style={[styles.saveStatus, { color: theme.muted }]}>
              {isDirty ? 'Saving...' : 'Saved'}
            </Text>
          ),
        }}
      />
      <TextInput
        style={[
          styles.titleInput,
          { color: theme.h1, borderBottomColor: theme.border },
        ]}
        value={note.title}
        onChangeText={updateTitle}
        placeholder="Note title"
        placeholderTextColor={theme.muted}
      />
      <TextInput
        style={[
          styles.contentInput,
          { color: theme.text },
          note.format === 'html' && styles.monospace,
        ]}
        value={note.content}
        onChangeText={updateContent}
        placeholder="Start writing..."
        placeholderTextColor={theme.muted}
        multiline
        textAlignVertical="top"
        autoFocus
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  saveStatus: {
    fontSize: 13,
    paddingHorizontal: 8,
  },
  titleInput: {
    fontSize: 20,
    fontWeight: '700',
    padding: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  contentInput: {
    flex: 1,
    fontSize: 16,
    lineHeight: 24,
    padding: 16,
  },
  monospace: {
    fontFamily: 'monospace',
    fontSize: 14,
  },
});
