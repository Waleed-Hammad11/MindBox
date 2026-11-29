import type { ThemeMode } from '../data/types';

export interface Theme {
  mode: ThemeMode;
  label: string;
  isDark: boolean;
  background: string;
  surface: string;
  text: string;
  muted: string;
  h1: string;
  h2: string;
  h3: string;
  h4: string;
  border: string;
  panel: string;
  panel2: string;
  panel3: string;
  alternateRow: string;
  popover: string;
  inputBg: string;
  callout: string;
  goldCallout: string;
  goldBorder: string;
  danger: string;
  folderIconBg: string;
  mdIconBg: string;
  htmlIconBg: string;
  highlight: {
    yellow: string;
    green: string;
    blue: string;
    pink: string;
  };
}

export const darkTheme: Theme = {
  mode: 'dark',
  label: 'Obsidian Dark',
  isDark: true,
  background: '#1e1e1e',
  surface: '#252525',
  text: '#dcddde',
  muted: '#999999',
  h1: '#e5636f',
  h2: '#5cabf0',
  h3: '#8fc37a',
  h4: '#e0a85c',
  border: '#3a3a3a',
  panel: '#252525',
  panel2: '#333333',
  panel3: '#2d2d2d',
  alternateRow: '#222222',
  popover: '#111111',
  inputBg: '#1b1b1b',
  callout: '#2a2e38',
  goldCallout: '#3a3320',
  goldBorder: '#e0a800',
  danger: '#e5636f',
  folderIconBg: 'rgba(224, 168, 92, 0.14)',
  mdIconBg: 'rgba(92, 171, 240, 0.14)',
  htmlIconBg: 'rgba(224, 168, 92, 0.14)',
  highlight: {
    yellow: 'rgba(255,214,0,0.35)',
    green: 'rgba(80,200,120,0.32)',
    blue: 'rgba(80,160,255,0.32)',
    pink: 'rgba(255,100,150,0.32)',
  },
};

export const lightTheme: Theme = {
  mode: 'light',
  label: 'Light',
  isDark: false,
  background: '#ffffff',
  surface: '#f5f5f5',
  text: '#1a1a1a',
  muted: '#666666',
  h1: '#c0392b',
  h2: '#2874a6',
  h3: '#27ae60',
  h4: '#d4850d',
  border: '#e0e0e0',
  panel: '#f5f5f5',
  panel2: '#e9ecef',
  panel3: '#f0f2f5',
  alternateRow: '#fafafa',
  popover: '#ffffff',
  inputBg: '#f8f9fa',
  callout: '#eef1f7',
  goldCallout: '#fdf6e3',
  goldBorder: '#e0a800',
  danger: '#c0392b',
  folderIconBg: 'rgba(212, 133, 13, 0.12)',
  mdIconBg: 'rgba(40, 116, 166, 0.12)',
  htmlIconBg: 'rgba(212, 133, 13, 0.12)',
  highlight: {
    yellow: 'rgba(255,214,0,0.45)',
    green: 'rgba(80,200,120,0.42)',
    blue: 'rgba(80,160,255,0.42)',
    pink: 'rgba(255,100,150,0.42)',
  },
};

export const sepiaTheme: Theme = {
  mode: 'sepia',
  label: 'Sepia',
  isDark: false,
  background: '#f4ecd8',
  surface: '#ebe0c6',
  text: '#3b3024',
  muted: '#7a6a58',
  h1: '#a83232',
  h2: '#2e6592',
  h3: '#3b7d46',
  h4: '#a96816',
  border: '#d6c8ad',
  panel: '#ebe0c6',
  panel2: '#dfd2b5',
  panel3: '#e7dac0',
  alternateRow: '#efe6cf',
  popover: '#f7f0df',
  inputBg: '#faf4e6',
  callout: '#e4dcc7',
  goldCallout: '#efe2b8',
  goldBorder: '#c99300',
  danger: '#b53838',
  folderIconBg: 'rgba(169, 104, 22, 0.14)',
  mdIconBg: 'rgba(46, 101, 146, 0.14)',
  htmlIconBg: 'rgba(169, 104, 22, 0.14)',
  highlight: {
    yellow: 'rgba(255,214,0,0.42)',
    green: 'rgba(80,200,120,0.36)',
    blue: 'rgba(80,160,255,0.34)',
    pink: 'rgba(255,100,150,0.34)',
  },
};

export const nordTheme: Theme = {
  mode: 'nord',
  label: 'Nord',
  isDark: true,
  background: '#2e3440',
  surface: '#3b4252',
  text: '#eceff4',
  muted: '#9aa5b8',
  h1: '#bf616a',
  h2: '#88c0d0',
  h3: '#a3be8c',
  h4: '#ebcb8b',
  border: '#4c566a',
  panel: '#3b4252',
  panel2: '#434c5e',
  panel3: '#343b48',
  alternateRow: '#323846',
  popover: '#242933',
  inputBg: '#272c36',
  callout: '#374151',
  goldCallout: '#453e2e',
  goldBorder: '#ebcb8b',
  danger: '#bf616a',
  folderIconBg: 'rgba(235, 203, 139, 0.15)',
  mdIconBg: 'rgba(136, 192, 208, 0.15)',
  htmlIconBg: 'rgba(235, 203, 139, 0.15)',
  highlight: {
    yellow: 'rgba(235,203,139,0.36)',
    green: 'rgba(163,190,140,0.34)',
    blue: 'rgba(136,192,208,0.34)',
    pink: 'rgba(191,97,106,0.36)',
  },
};

export const draculaTheme: Theme = {
  mode: 'dracula',
  label: 'Dracula',
  isDark: true,
  background: '#282a36',
  surface: '#313444',
  text: '#f8f8f2',
  muted: '#9da5c9',
  h1: '#ff79c6',
  h2: '#8be9fd',
  h3: '#50fa7b',
  h4: '#ffb86c',
  border: '#44475a',
  panel: '#313444',
  panel2: '#44475a',
  panel3: '#2d2f3d',
  alternateRow: '#2c2e3b',
  popover: '#1e2029',
  inputBg: '#21222c',
  callout: '#36394d',
  goldCallout: '#443e2c',
  goldBorder: '#f1fa8c',
  danger: '#ff5555',
  folderIconBg: 'rgba(255, 184, 108, 0.16)',
  mdIconBg: 'rgba(139, 233, 253, 0.16)',
  htmlIconBg: 'rgba(255, 184, 108, 0.16)',
  highlight: {
    yellow: 'rgba(241,250,140,0.32)',
    green: 'rgba(80,250,123,0.28)',
    blue: 'rgba(139,233,253,0.28)',
    pink: 'rgba(255,121,198,0.32)',
  },
};

export const solarizedTheme: Theme = {
  mode: 'solarized',
  label: 'Solarized Dark',
  isDark: true,
  background: '#002b36',
  surface: '#073642',
  text: '#eee8d5',
  muted: '#839496',
  h1: '#dc322f',
  h2: '#268bd2',
  h3: '#859900',
  h4: '#cb4b16',
  border: '#194b57',
  panel: '#073642',
  panel2: '#0f4452',
  panel3: '#05313c',
  alternateRow: '#03303b',
  popover: '#00212b',
  inputBg: '#00242e',
  callout: '#0b3e4c',
  goldCallout: '#353418',
  goldBorder: '#b58900',
  danger: '#dc322f',
  folderIconBg: 'rgba(203, 75, 22, 0.16)',
  mdIconBg: 'rgba(38, 139, 210, 0.16)',
  htmlIconBg: 'rgba(203, 75, 22, 0.16)',
  highlight: {
    yellow: 'rgba(181,137,0,0.40)',
    green: 'rgba(133,153,0,0.36)',
    blue: 'rgba(38,139,210,0.36)',
    pink: 'rgba(211,54,130,0.36)',
  },
};

export const THEMES: Record<ThemeMode, Theme> = {
  dark: darkTheme,
  light: lightTheme,
  sepia: sepiaTheme,
  nord: nordTheme,
  dracula: draculaTheme,
  solarized: solarizedTheme,
};

export const THEME_OPTIONS: Theme[] = [
  darkTheme,
  lightTheme,
  sepiaTheme,
  nordTheme,
  draculaTheme,
  solarizedTheme,
];

export function getThemeByMode(mode: ThemeMode): Theme {
  return THEMES[mode] ?? darkTheme;
}
