import type { ThemeMode } from '../data/types';

export interface Theme {
  mode: ThemeMode;
  label: string;
  isDark: boolean;
  background: string;
  surface: string;
  surfaceElevated: string;
  text: string;
  muted: string;
  h1: string;
  h2: string;
  h3: string;
  h4: string;
  accent: string;
  onAccent: string;
  accentSoft: string;
  border: string;
  borderStrong: string;
  scrim: string;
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
  onDanger: string;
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
  surfaceElevated: '#2d2d2d',
  text: '#dcddde',
  muted: '#a3a3a3',
  h1: '#f0717d',
  h2: '#5cabf0',
  h3: '#8fc37a',
  h4: '#e0a85c',
  accent: '#5cabf0',
  onAccent: '#0f1720',
  accentSoft: 'rgba(92, 171, 240, 0.16)',
  border: '#3a3a3a',
  borderStrong: '#525252',
  scrim: 'rgba(0, 0, 0, 0.62)',
  panel: '#252525',
  panel2: '#333333',
  panel3: '#2c2c2c',
  alternateRow: '#222222',
  popover: '#111111',
  inputBg: '#1b1b1b',
  callout: '#2a2e38',
  goldCallout: '#3a3320',
  goldBorder: '#e0a800',
  danger: '#f0717d',
  onDanger: '#1a0c0e',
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
  surface: '#f5f6f8',
  surfaceElevated: '#ffffff',
  text: '#1a1a1a',
  muted: '#595959',
  h1: '#b82d22',
  h2: '#1d6291',
  h3: '#197a41',
  h4: '#995a00',
  accent: '#1d6291',
  onAccent: '#ffffff',
  accentSoft: 'rgba(29, 98, 145, 0.12)',
  border: '#dadfe6',
  borderStrong: '#b5bec9',
  scrim: 'rgba(15, 23, 42, 0.42)',
  panel: '#f5f6f8',
  panel2: '#e7eaef',
  panel3: '#eef1f5',
  alternateRow: '#f9fafc',
  popover: '#ffffff',
  inputBg: '#f8f9fa',
  callout: '#eef1f7',
  goldCallout: '#fdf6e3',
  goldBorder: '#e0a800',
  danger: '#b82d22',
  onDanger: '#ffffff',
  folderIconBg: 'rgba(153, 90, 0, 0.12)',
  mdIconBg: 'rgba(29, 98, 145, 0.12)',
  htmlIconBg: 'rgba(153, 90, 0, 0.12)',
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
  surface: '#eae0c8',
  surfaceElevated: '#faf4e6',
  text: '#3b3024',
  muted: '#665746',
  h1: '#9e2828',
  h2: '#225882',
  h3: '#2c6c37',
  h4: '#8a5009',
  accent: '#225882',
  onAccent: '#ffffff',
  accentSoft: 'rgba(34, 88, 130, 0.14)',
  border: '#d0c0a2',
  borderStrong: '#b3a07e',
  scrim: 'rgba(36, 28, 18, 0.45)',
  panel: '#eae0c8',
  panel2: '#dcd0b4',
  panel3: '#e4d8bd',
  alternateRow: '#efe6cf',
  popover: '#f7f0df',
  inputBg: '#faf4e6',
  callout: '#e4dcc7',
  goldCallout: '#efe2b8',
  goldBorder: '#c99300',
  danger: '#9e2828',
  onDanger: '#ffffff',
  folderIconBg: 'rgba(138, 80, 9, 0.14)',
  mdIconBg: 'rgba(34, 88, 130, 0.14)',
  htmlIconBg: 'rgba(138, 80, 9, 0.14)',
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
  surfaceElevated: '#434c5e',
  text: '#eceff4',
  muted: '#b3bdd0',
  h1: '#eb9ba2',
  h2: '#93cad9',
  h3: '#a3be8c',
  h4: '#ebcb8b',
  accent: '#88c0d0',
  onAccent: '#141a21',
  accentSoft: 'rgba(136, 192, 208, 0.18)',
  border: '#4c566a',
  borderStrong: '#616e88',
  scrim: 'rgba(15, 19, 25, 0.62)',
  panel: '#3b4252',
  panel2: '#434c5e',
  panel3: '#343b48',
  alternateRow: '#323846',
  popover: '#242933',
  inputBg: '#272c36',
  callout: '#374151',
  goldCallout: '#453e2e',
  goldBorder: '#ebcb8b',
  danger: '#eb9ba2',
  onDanger: '#1e0f11',
  folderIconBg: 'rgba(235, 203, 139, 0.15)',
  mdIconBg: 'rgba(136, 192, 208, 0.15)',
  htmlIconBg: 'rgba(235, 203, 139, 0.15)',
  highlight: {
    yellow: 'rgba(235,203,139,0.36)',
    green: 'rgba(163,190,140,0.34)',
    blue: 'rgba(136,192,208,0.34)',
    pink: 'rgba(235,155,162,0.36)',
  },
};

export const draculaTheme: Theme = {
  mode: 'dracula',
  label: 'Dracula',
  isDark: true,
  background: '#282a36',
  surface: '#313444',
  surfaceElevated: '#3a3e52',
  text: '#f8f8f2',
  muted: '#adb5da',
  h1: '#ff79c6',
  h2: '#8be9fd',
  h3: '#50fa7b',
  h4: '#ffb86c',
  accent: '#8be9fd',
  onAccent: '#141820',
  accentSoft: 'rgba(139, 233, 253, 0.16)',
  border: '#44475a',
  borderStrong: '#6272a4',
  scrim: 'rgba(14, 15, 22, 0.65)',
  panel: '#313444',
  panel2: '#44475a',
  panel3: '#2d2f3d',
  alternateRow: '#2c2e3b',
  popover: '#1e2029',
  inputBg: '#21222c',
  callout: '#36394d',
  goldCallout: '#443e2c',
  goldBorder: '#f1fa8c',
  danger: '#ff6e6e',
  onDanger: '#1d0b0b',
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
  surfaceElevated: '#0c404e',
  text: '#eee8d5',
  muted: '#9bb0b2',
  h1: '#f47875',
  h2: '#68b8ed',
  h3: '#a3ba1c',
  h4: '#eb7844',
  accent: '#58aee8',
  onAccent: '#001c24',
  accentSoft: 'rgba(88, 174, 232, 0.18)',
  border: '#194b57',
  borderStrong: '#2c6674',
  scrim: 'rgba(0, 18, 23, 0.65)',
  panel: '#073642',
  panel2: '#0f4452',
  panel3: '#04313c',
  alternateRow: '#03303b',
  popover: '#00212b',
  inputBg: '#00242e',
  callout: '#0b3e4c',
  goldCallout: '#353418',
  goldBorder: '#b58900',
  danger: '#f47875',
  onDanger: '#1f0a09',
  folderIconBg: 'rgba(235, 120, 68, 0.16)',
  mdIconBg: 'rgba(88, 174, 232, 0.16)',
  htmlIconBg: 'rgba(235, 120, 68, 0.16)',
  highlight: {
    yellow: 'rgba(181,137,0,0.40)',
    green: 'rgba(133,153,0,0.36)',
    blue: 'rgba(88,174,232,0.36)',
    pink: 'rgba(244,120,117,0.36)',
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
