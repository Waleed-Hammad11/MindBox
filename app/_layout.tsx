import React, { useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, darkTheme, lightTheme } from '../src/theme';
import { initializeDB, useSettingsStore } from '../src/state';

export default function RootLayout() {
  const [dbReady, setDbReady] = useState(false);
  const { theme, loaded, loadSettings } = useSettingsStore();

  useEffect(() => {
    let mounted = true;
    async function init() {
      await initializeDB();
      await loadSettings();
      if (mounted) setDbReady(true);
    }
    void init();
    return () => {
      mounted = false;
    };
  }, [loadSettings]);

  if (!dbReady || !loaded) {
    return (
      <SafeAreaProvider>
        <View style={styles.loading}>
          <ActivityIndicator size="large" color={darkTheme.h2} />
        </View>
      </SafeAreaProvider>
    );
  }

  const activeTheme = theme === 'light' ? lightTheme : darkTheme;

  return (
    <SafeAreaProvider>
      <ThemeProvider mode={theme}>
        <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: activeTheme.panel },
            headerTintColor: activeTheme.text,
            headerShadowVisible: false,
            contentStyle: { backgroundColor: activeTheme.background },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="index" options={{ title: 'MindBox' }} />
          <Stack.Screen name="folder/[id]" options={{ title: 'Folder' }} />
          <Stack.Screen
            name="search"
            options={{ title: 'Search', presentation: 'modal' }}
          />
          <Stack.Screen name="note/[id]/index" options={{ title: 'Reader' }} />
          <Stack.Screen name="note/[id]/edit" options={{ title: 'Editor' }} />
        </Stack>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#1e1e1e',
  },
});
