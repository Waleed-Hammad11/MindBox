import { FakeDB } from '../../data/fake-db';
import type { SettingKey } from '../../data/types';
import { useSettingsStore } from '../settings-store';

let mockDb = new FakeDB();

jest.mock('../db-provider', () => ({
  getDB: () => mockDb,
  initializeDB: () => mockDb.initialize(),
}));

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function resetSettingsStore(): void {
  useSettingsStore.setState({
    theme: 'dark',
    fontSize: 100,
    direction: 'auto',
    loaded: false,
  });
}

describe('useSettingsStore', () => {
  beforeEach(async () => {
    mockDb = new FakeDB();
    await mockDb.initialize();
    resetSettingsStore();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('loads valid persisted settings and marks store loaded', async () => {
    await mockDb.setSetting('theme', 'nord');
    await mockDb.setSetting('font_size', '145');
    await mockDb.setSetting('direction', 'rtl');

    await useSettingsStore.getState().loadSettings();

    expect(useSettingsStore.getState()).toMatchObject({
      theme: 'nord',
      fontSize: 145,
      direction: 'rtl',
      loaded: true,
    });
  });

  it('clamps persisted font size to [70, 220] and ignores invalid persisted values', async () => {
    await mockDb.setSetting('theme', 'invalid-theme');
    await mockDb.setSetting('font_size', '20');
    await mockDb.setSetting('direction', 'diagonal');

    await useSettingsStore.getState().loadSettings();

    expect(useSettingsStore.getState().theme).toBe('dark');
    expect(useSettingsStore.getState().fontSize).toBe(70);
    expect(useSettingsStore.getState().direction).toBe('auto');
    expect(useSettingsStore.getState().loaded).toBe(true);

    await mockDb.setSetting('font_size', '999');
    await useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().fontSize).toBe(220);

    await mockDb.setSetting('font_size', 'not-a-number');
    await useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().fontSize).toBe(100);

    await mockDb.setSetting('font_size', '0');
    await useSettingsStore.getState().loadSettings();
    expect(useSettingsStore.getState().fontSize).toBe(100);
  });

  it('persists theme, clamped fontSize, and direction when storage succeeds', async () => {
    await useSettingsStore.getState().setTheme('sepia');
    await useSettingsStore.getState().setFontSize(300);
    await useSettingsStore.getState().setDirection('ltr');

    expect(useSettingsStore.getState()).toMatchObject({
      theme: 'sepia',
      fontSize: 220,
      direction: 'ltr',
    });
    expect(await mockDb.getSetting('theme')).toBe('sepia');
    expect(await mockDb.getSetting('font_size')).toBe('220');
    expect(await mockDb.getSetting('direction')).toBe('ltr');

    await useSettingsStore.getState().setFontSize(40);
    expect(useSettingsStore.getState().fontSize).toBe(70);
    expect(await mockDb.getSetting('font_size')).toBe('70');
  });

  it('rolls back setTheme, setFontSize, and setDirection cleanly on storage failure', async () => {
    await useSettingsStore.getState().setTheme('nord');
    await useSettingsStore.getState().setFontSize(125);
    await useSettingsStore.getState().setDirection('rtl');

    jest
      .spyOn(mockDb, 'setSetting')
      .mockRejectedValue(new Error('Storage write failed'));

    await useSettingsStore.getState().setTheme('dracula');
    expect(useSettingsStore.getState().theme).toBe('nord');

    await useSettingsStore.getState().setFontSize(180);
    expect(useSettingsStore.getState().fontSize).toBe(125);

    await useSettingsStore.getState().setDirection('ltr');
    expect(useSettingsStore.getState().direction).toBe('rtl');
  });

  it('does not overwrite a newer setting update when an earlier write fails late', async () => {
    const firstWrite = createDeferred<void>();
    const originalSetSetting = mockDb.setSetting.bind(mockDb);
    let call = 0;

    jest
      .spyOn(mockDb, 'setSetting')
      .mockImplementation(async (key: SettingKey, value: string) => {
        call += 1;
        if (call === 1) {
          return firstWrite.promise;
        }
        return originalSetSetting(key, value);
      });

    const p1 = useSettingsStore.getState().setTheme('sepia');
    const p2 = useSettingsStore.getState().setTheme('solarized');
    await p2;

    firstWrite.reject(new Error('First write failed'));
    await p1;

    expect(useSettingsStore.getState().theme).toBe('solarized');
    expect(await mockDb.getSetting('theme')).toBe('solarized');
  });
});
