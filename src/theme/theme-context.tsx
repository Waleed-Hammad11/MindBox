import React, { createContext, useContext, useMemo } from 'react';
import { getThemeByMode, type Theme } from './colors';
import type { ThemeMode } from '../data/types';

interface ThemeContextValue {
  theme: Theme;
  themeMode: ThemeMode;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: getThemeByMode('dark'),
  themeMode: 'dark',
});

interface ThemeProviderProps {
  mode?: ThemeMode;
  children: React.ReactNode;
}

export function ThemeProvider({ mode = 'dark', children }: ThemeProviderProps) {
  const value = useMemo<ThemeContextValue>(
    () => ({
      theme: getThemeByMode(mode),
      themeMode: mode,
    }),
    [mode],
  );

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): Theme {
  return useContext(ThemeContext).theme;
}

export function useThemeMode(): ThemeMode {
  return useContext(ThemeContext).themeMode;
}
