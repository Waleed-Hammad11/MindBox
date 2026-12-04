import { create } from 'zustand';
import { ThemeMode, Direction, SettingKey } from '../data/types';
import { THEMES } from '../theme/colors';
import { getDB } from './db-provider';

interface SettingsStoreState {
  theme: ThemeMode;
  fontSize: number;
  direction: Direction;
  loaded: boolean;

  loadSettings: () => Promise<void>;
  setTheme: (mode: ThemeMode) => Promise<void>;
  setFontSize: (size: number) => Promise<void>;
  setDirection: (dir: Direction) => Promise<void>;
}

async function loadSetting(key: SettingKey): Promise<string | null> {
  const db = getDB();
  return db.getSetting(key);
}

async function saveSetting(key: SettingKey, value: string): Promise<void> {
  const db = getDB();
  await db.setSetting(key, value);
}

function isThemeMode(val: string | null): val is ThemeMode {
  return val !== null && val in THEMES;
}

export const useSettingsStore = create<SettingsStoreState>((set, get) => ({
  theme: 'dark',
  fontSize: 100,
  direction: 'auto',
  loaded: false,

  loadSettings: async () => {
    const [themeVal, fontSizeVal, directionVal] = await Promise.all([
      loadSetting('theme'),
      loadSetting('font_size'),
      loadSetting('direction'),
    ]);

    set({
      theme: isThemeMode(themeVal) ? themeVal : 'dark',
      fontSize: fontSizeVal
        ? Math.max(70, Math.min(220, parseInt(fontSizeVal, 10) || 100))
        : 100,
      direction:
        directionVal === 'rtl' || directionVal === 'ltr'
          ? directionVal
          : 'auto',
      loaded: true,
    });
  },

  setTheme: async (mode: ThemeMode) => {
    const prev = get().theme;
    set({ theme: mode });
    try {
      await saveSetting('theme', mode);
    } catch {
      if (get().theme === mode) {
        set({ theme: prev });
      }
    }
  },

  setFontSize: async (size: number) => {
    const prev = get().fontSize;
    const clamped = Math.max(70, Math.min(220, size));
    set({ fontSize: clamped });
    try {
      await saveSetting('font_size', String(clamped));
    } catch {
      if (get().fontSize === clamped) {
        set({ fontSize: prev });
      }
    }
  },

  setDirection: async (dir: Direction) => {
    const prev = get().direction;
    set({ direction: dir });
    try {
      await saveSetting('direction', dir);
    } catch {
      if (get().direction === dir) {
        set({ direction: prev });
      }
    }
  },
}));
