import React from 'react';
import { View, TouchableOpacity, Text, StyleSheet } from 'react-native';
import { useRouter, Stack } from 'expo-router';
import { useTheme } from '../src/theme';
import { useSettingsStore } from '../src/state';
import { FolderBrowser } from '../src/components';

export default function HomeScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { theme: themeMode, setTheme } = useSettingsStore();

  const toggleTheme = () => {
    void setTheme(themeMode === 'dark' ? 'light' : 'dark');
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: 'MindBox',
          headerTitleStyle: { color: theme.h1, fontWeight: '700', fontSize: 20 },
          headerRight: () => (
            <View style={styles.headerActions}>
              <TouchableOpacity
                onPress={toggleTheme}
                style={styles.headerBtn}
                accessibilityLabel="Toggle theme"
              >
                <Text style={styles.headerIcon}>
                  {themeMode === 'dark' ? '☀️' : '🌙'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => router.push('/search')}
                style={styles.headerBtn}
                accessibilityLabel="Search notes"
              >
                <Text style={styles.headerIcon}>🔍</Text>
              </TouchableOpacity>
            </View>
          ),
        }}
      />
      <FolderBrowser folderId={null} />
    </>
  );
}

const styles = StyleSheet.create({
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerIcon: {
    fontSize: 19,
  },
});
