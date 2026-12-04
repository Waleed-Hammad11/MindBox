import React from 'react';
import { Platform } from 'react-native';
import { render, waitFor } from '@testing-library/react-native';
import * as DocumentPicker from 'expo-document-picker';
import {
  __clearMarkdownImageCacheForTests,
  MARKDOWN_IMAGE_PREFIX,
  MAX_MARKDOWN_IMAGE_BYTES,
  pickMarkdownImageAsset,
  resolveCachedMarkdownImageRefsSync,
  resolveMarkdownImageRefs,
  saveMarkdownImageBytes,
  saveMarkdownImageFromUri,
  useResolvedNote,
} from '../markdown-images';

const mockNativeFiles = new Map<string, Uint8Array>();

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));

jest.mock('expo-file-system', () => {
  function joinUri(base: unknown, name: string): string {
    const baseStr =
      typeof base === 'string'
        ? base
        : base && typeof base === 'object' && 'uri' in base
          ? String((base as { uri: string }).uri)
          : 'file:///mock-docs';
    return `${baseStr.replace(/\/$/, '')}/${name}`;
  }

  return {
    Paths: {
      document: 'file:///mock-docs',
      cache: 'file:///mock-cache',
    },
    Directory: jest.fn().mockImplementation((...args: unknown[]) => {
      const uri =
        args.length === 1
          ? String(args[0])
          : joinUri(args[0], String(args[1] ?? ''));
      return {
        uri,
        exists: true,
        create: jest.fn(),
      };
    }),
    File: jest.fn().mockImplementation((...args: unknown[]) => {
      const uri =
        args.length === 1
          ? String(args[0])
          : joinUri(args[0], String(args[1] ?? 'file'));
      return {
        uri,
        get exists() {
          return mockNativeFiles.has(uri);
        },
        get size() {
          return mockNativeFiles.get(uri)?.byteLength ?? 0;
        },
        create: jest.fn(),
        write: jest.fn(async (data: Uint8Array | string) => {
          const bytes =
            typeof data === 'string'
              ? new TextEncoder().encode(data)
              : new Uint8Array(data);
          mockNativeFiles.set(uri, bytes);
        }),
        bytes: jest.fn(async () => {
          const found = mockNativeFiles.get(uri);
          if (!found) {
            throw new Error(`Missing mock file: ${uri}`);
          }
          return found;
        }),
      };
    }),
  };
});

const PNG_SAMPLE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SAMPLE = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP_SAMPLE = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x04, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const GIF_SAMPLE = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);

describe('Offline Markdown image storage & resolution', () => {
  const originalOs = Platform.OS;

  beforeEach(() => {
    Platform.OS = 'android';
    mockNativeFiles.clear();
    __clearMarkdownImageCacheForTests();
    jest.clearAllMocks();
  });

  afterEach(() => {
    Platform.OS = originalOs;
  });

  it('rejects empty, oversized, and unsupported image formats', async () => {
    await expect(
      saveMarkdownImageBytes(new Uint8Array(0), 'empty.png', 'image/png'),
    ).rejects.toThrow(/empty/i);

    const oversized = new Uint8Array(MAX_MARKDOWN_IMAGE_BYTES + 1);
    oversized[0] = 0x89;
    await expect(
      saveMarkdownImageBytes(oversized, 'huge.png', 'image/png'),
    ).rejects.toThrow(/4 MB|large/i);

    await expect(
      saveMarkdownImageBytes(new Uint8Array([1, 2, 3]), 'vector.svg', 'image/svg+xml'),
    ).rejects.toThrow(/unsupported/i);

    await expect(
      saveMarkdownImageBytes(new Uint8Array([1, 2, 3, 4]), 'unknown.bin'),
    ).rejects.toThrow(/unsupported/i);
  });

  it('saves native PNG/JPEG/WebP/GIF assets, caches in LRU, and resolves after cache clear', async () => {
    const pngRef = await saveMarkdownImageBytes(PNG_SAMPLE, 'diagram.PNG');
    const jpgRef = await saveMarkdownImageBytes(JPEG_SAMPLE, 'photo.jpeg');
    const webpRef = await saveMarkdownImageBytes(WEBP_SAMPLE, undefined, 'image/webp');
    const gifRef = await saveMarkdownImageBytes(GIF_SAMPLE);

    expect(pngRef.startsWith(MARKDOWN_IMAGE_PREFIX)).toBe(true);
    expect(pngRef.endsWith('.png')).toBe(true);
    expect(jpgRef.endsWith('.jpeg')).toBe(true);
    expect(webpRef.endsWith('.webp')).toBe(true);
    expect(gifRef.endsWith('.gif')).toBe(true);
    expect(mockNativeFiles.size).toBe(4);

    // Sync cache hit immediately after save
    const md = `![a](${pngRef})\n![b](${webpRef})\n![missing](mindbox-img://missing.png)`;
    const cachedSync = resolveCachedMarkdownImageRefsSync(md);
    expect(cachedSync.hasPending).toBe(true);
    expect(cachedSync.content).toContain('data:image/png;base64,');
    expect(cachedSync.content).toContain('data:image/webp;base64,');
    expect(cachedSync.content).toContain('mindbox-img://missing.png');

    // Clear cache and resolve from disk asynchronously; missing ref stays untouched
    __clearMarkdownImageCacheForTests();
    const uncachedSync = resolveCachedMarkdownImageRefsSync(md);
    expect(uncachedSync.hasPending).toBe(true);
    expect(uncachedSync.content).toBe(md);

    const resolved = await resolveMarkdownImageRefs(md);
    expect(resolved).toContain('data:image/png;base64,');
    expect(resolved).toContain('data:image/webp;base64,');
    expect(resolved).toContain('mindbox-img://missing.png');

    // Now re-populated in LRU cache
    const afterResolveSync = resolveCachedMarkdownImageRefsSync(`![a](${pngRef})`);
    expect(afterResolveSync.hasPending).toBe(false);
    expect(afterResolveSync.content).toContain('data:image/png;base64,');
  });

  it('caps the in-memory LRU cache at 40 entries and refreshes recency on read', async () => {
    const refs: string[] = [];
    for (let i = 0; i < 40; i++) {
      refs.push(await saveMarkdownImageBytes(PNG_SAMPLE, `img_${i}.png`, 'image/png'));
    }

    // Touch refs[0] so refs[1] becomes the least-recently-used entry
    expect(resolveCachedMarkdownImageRefsSync(`![0](${refs[0]})`).hasPending).toBe(false);

    // Adding a 41st image should evict refs[1], while keeping refs[0] cached
    const extraRef = await saveMarkdownImageBytes(PNG_SAMPLE, 'img_40.png', 'image/png');
    expect(resolveCachedMarkdownImageRefsSync(`![40](${extraRef})`).hasPending).toBe(false);
    expect(resolveCachedMarkdownImageRefsSync(`![0](${refs[0]})`).hasPending).toBe(false);
    expect(resolveCachedMarkdownImageRefsSync(`![1](${refs[1]})`).hasPending).toBe(true);
  });

  it('persists and resolves Markdown images via IndexedDB/Web storage on Web', async () => {
    Platform.OS = 'web';
    const ref = await saveMarkdownImageBytes(PNG_SAMPLE, 'board.png', 'image/png');
    expect(ref.startsWith(MARKDOWN_IMAGE_PREFIX)).toBe(true);
    expect(mockNativeFiles.size).toBe(0);

    __clearMarkdownImageCacheForTests();
    const syncCheck = resolveCachedMarkdownImageRefsSync(`![board](${ref})`);
    expect(syncCheck.hasPending).toBe(true);

    const resolved = await resolveMarkdownImageRefs(`![board](${ref})`);
    expect(resolved).toContain('data:image/png;base64,');
  });

  it('saves images from native File URIs and Web blob URIs', async () => {
    const nativeUri = 'file:///mock-cache/picked-photo.png';
    mockNativeFiles.set(nativeUri, PNG_SAMPLE);

    const nativeRef = await saveMarkdownImageFromUri(
      nativeUri,
      'picked-photo.png',
      'image/png',
    );
    expect(nativeRef).toMatch(/^mindbox-img:\/\/[a-z0-9]+\.png$/i);

    // Web blob URI via fetch
    Platform.OS = 'web';
    const originalFetch = globalThis.fetch;
    globalThis.fetch = jest.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      arrayBuffer: async () => WEBP_SAMPLE.buffer,
    }) as unknown as typeof fetch;

    try {
      const webRef = await saveMarkdownImageFromUri(
        'blob:https://mindbox.local/1234',
        'clip.webp',
        'image/webp',
      );
      expect(webRef).toMatch(/^mindbox-img:\/\/[a-z0-9]+\.webp$/i);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('picks a single supported image asset via DocumentPicker', async () => {
    const mockGetDocument = DocumentPicker.getDocumentAsync as jest.MockedFunction<
      typeof DocumentPicker.getDocumentAsync
    >;

    mockGetDocument.mockResolvedValueOnce({ canceled: true, assets: null });
    expect(await pickMarkdownImageAsset()).toBeNull();
    expect(mockGetDocument).toHaveBeenCalledWith({
      type: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
      copyToCacheDirectory: true,
      multiple: false,
    });

    mockGetDocument.mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          uri: 'file:///mock-cache/sketch.png',
          name: 'sketch.png',
          mimeType: 'image/png',
          lastModified: 1,
        },
      ],
    });
    expect(await pickMarkdownImageAsset()).toEqual({
      uri: 'file:///mock-cache/sketch.png',
      name: 'sketch.png',
      mimeType: 'image/png',
    });
  });

  it('resolves cached notes synchronously on first render and uncached notes asynchronously in useResolvedNote', async () => {
    const ref = await saveMarkdownImageBytes(PNG_SAMPLE, 'note-img.png', 'image/png');
    const cachedNote = {
      title: 'Cached',
      format: 'markdown' as const,
      content: `![cached](${ref})`,
    };

    const Probe = ({
      note,
      onValue,
    }: {
      note: typeof cachedNote | null;
      onValue: (content: string | null) => void;
    }) => {
      const resolved = useResolvedNote(note);
      onValue(resolved?.content ?? null);
      return null;
    };

    // Cached: resolved immediately on frame 1 (zero async flicker)
    const cachedFrames: (string | null)[] = [];
    await render(
      React.createElement(Probe, {
        note: cachedNote,
        onValue: (val) => cachedFrames.push(val),
      }),
    );
    expect(cachedFrames[0]).toContain('data:image/png;base64,');

    // Uncached: starts with mindbox-img:// then resolves via useEffect
    __clearMarkdownImageCacheForTests();
    const asyncFrames: (string | null)[] = [];
    await render(
      React.createElement(Probe, {
        note: cachedNote,
        onValue: (val) => asyncFrames.push(val),
      }),
    );
    expect(asyncFrames[0]).toBe(`![cached](${ref})`);

    await waitFor(() => {
      expect(asyncFrames[asyncFrames.length - 1]).toContain('data:image/png;base64,');
    });

    // Null passthrough
    const nullFrames: (string | null)[] = [];
    await render(
      React.createElement(Probe, {
        note: null,
        onValue: (val) => nullFrames.push(val),
      }),
    );
    expect(nullFrames[0]).toBeNull();
  });
});
