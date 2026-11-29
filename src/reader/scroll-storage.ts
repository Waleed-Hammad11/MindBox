import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';

const STORAGE_FILENAME = 'mindbox-scroll-positions.json';
const WEB_STORAGE_KEY = 'mindbox_scroll_positions';

let cache: Record<string, number> | null = null;

async function readAll(): Promise<Record<string, number>> {
  if (cache) return cache;

  if (Platform.OS === 'web') {
    try {
      const raw =
        typeof localStorage !== 'undefined'
          ? localStorage.getItem(WEB_STORAGE_KEY)
          : null;
      cache = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      cache = {};
    }
    return cache;
  }

  try {
    const file = new File(Paths.document, STORAGE_FILENAME);
    if (!file.exists) {
      cache = {};
      return cache;
    }
    const raw = await file.text();
    cache = raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    cache = {};
  }
  return cache;
}

async function writeAll(map: Record<string, number>): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(WEB_STORAGE_KEY, JSON.stringify(map));
      }
    } catch {
      // Ignore storage quota errors
    }
    return;
  }

  try {
    const file = new File(Paths.document, STORAGE_FILENAME);
    file.create({ overwrite: true });
    await file.write(JSON.stringify(map));
  } catch {
    // Best-effort persistence for scroll position
  }
}

export async function getScrollPosition(noteId: string): Promise<number> {
  const map = await readAll();
  const value = map[noteId];
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(1, value))
    : 0;
}

export async function saveScrollPosition(
  noteId: string,
  ratio: number,
): Promise<void> {
  const clamped = Math.max(0, Math.min(1, ratio));
  const map = await readAll();
  map[noteId] = clamped;
  await writeAll(map);
}
