export interface Theme {
  mode: 'dark' | 'light';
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
  callout: string;
  goldCallout: string;
  goldBorder: string;
  danger: string;
  highlight: {
    yellow: string;
    green: string;
    blue: string;
    pink: string;
  };
}

export const darkTheme: Theme = {
  mode: 'dark',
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
  callout: '#2a2e38',
  goldCallout: '#3a3320',
  goldBorder: '#e0a800',
  danger: '#e5636f',
  highlight: {
    yellow: 'rgba(255,214,0,0.35)',
    green: 'rgba(80,200,120,0.32)',
    blue: 'rgba(80,160,255,0.32)',
    pink: 'rgba(255,100,150,0.32)',
  },
};

export const lightTheme: Theme = {
  mode: 'light',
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
  callout: '#eef1f7',
  goldCallout: '#fdf6e3',
  goldBorder: '#e0a800',
  danger: '#c0392b',
  highlight: {
    yellow: 'rgba(255,214,0,0.45)',
    green: 'rgba(80,200,120,0.42)',
    blue: 'rgba(80,160,255,0.42)',
    pink: 'rgba(255,100,150,0.42)',
  },
};
