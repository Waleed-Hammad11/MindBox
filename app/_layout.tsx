import React, { useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ThemeProvider, darkTheme, getThemeByMode } from '../src/theme';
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

  const activeTheme = getThemeByMode(theme);

  return (
    <SafeAreaProvider>
      <ThemeProvider mode={theme}>
        <StatusBar style={activeTheme.isDark ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: activeTheme.background },
            animation: 'ios_from_right',
            animationDuration: 260,
            gestureEnabled: true,
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="folder/[id]" />
          <Stack.Screen name="search" options={{ presentation: 'modal' }} />
          <Stack.Screen name="note/[id]/index" />
          <Stack.Screen name="note/[id]/edit" />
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
