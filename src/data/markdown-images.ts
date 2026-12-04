import { useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { getFileExtension, readStoredFileBytes } from './file-storage';
import type { Note } from './types';
import { generateId } from './utils';
import { getWebFileBlob, saveWebFileBlob } from './web-file-storage';

export const MARKDOWN_IMAGE_PREFIX = 'mindbox-img://';
export const MAX_MARKDOWN_IMAGE_BYTES = 4 * 1024 * 1024;

const MARKDOWN_IMAGES_DIR = 'mindbox-images';
const WEB_IMAGE_KEY_PREFIX = 'mdimg/';
const MAX_IMAGE_CACHE_ENTRIES = 40;
const MARKDOWN_IMAGE_REF_RE = /mindbox-img:\/\/([A-Za-z0-9._-]+)/g;

const EXT_TO_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const MIME_TO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const SUPPORTED_PICKER_MIMES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
];

const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const imageDataUriCache = new Map<string, string>();

/**
 * Clears the in-memory Markdown image data-URI LRU cache (for unit tests).
 */
export function __clearMarkdownImageCacheForTests(): void {
  imageDataUriCache.clear();
}

function getCachedDataUri(ref: string): string | undefined {
  const cached = imageDataUriCache.get(ref);
  if (cached === undefined) return undefined;
  // Refresh LRU recency
  imageDataUriCache.delete(ref);
  imageDataUriCache.set(ref, cached);
  return cached;
}

function setCachedDataUri(ref: string, dataUri: string): void {
  if (imageDataUriCache.has(ref)) {
    imageDataUriCache.delete(ref);
  } else if (imageDataUriCache.size >= MAX_IMAGE_CACHE_ENTRIES) {
    const oldestKey = imageDataUriCache.keys().next().value;
    if (oldestKey !== undefined) {
      imageDataUriCache.delete(oldestKey);
    }
  }
  imageDataUriCache.set(ref, dataUri);
}

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    const chunks: string[] = [];
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
    }
    return btoa(chunks.join(''));
  }

  const out: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const n = (b0 << 16) | (b1 << 8) | b2;
    out.push(
      BASE64_ALPHABET[(n >> 18) & 63],
      BASE64_ALPHABET[(n >> 12) & 63],
      i + 1 < bytes.length ? BASE64_ALPHABET[(n >> 6) & 63] : '=',
      i + 2 < bytes.length ? BASE64_ALPHABET[n & 63] : '=',
    );
  }
  return out.join('');
}

function decodeBase64(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  const len = clean.length;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((len * 3) / 4 - padding);
  let outIdx = 0;
  for (let i = 0; i < len; i += 4) {
    const a = BASE64_ALPHABET.indexOf(clean[i]);
    const b = BASE64_ALPHABET.indexOf(clean[i + 1]);
    const c = BASE64_ALPHABET.indexOf(clean[i + 2]);
    const d = BASE64_ALPHABET.indexOf(clean[i + 3]);
    const n = (a << 18) | (b << 12) | ((c < 0 ? 0 : c) << 6) | (d < 0 ? 0 : d);
    out[outIdx++] = (n >> 16) & 0xff;
    if (c >= 0 && outIdx < out.length) out[outIdx++] = (n >> 8) & 0xff;
    if (d >= 0 && outIdx < out.length) out[outIdx++] = n & 0xff;
  }
  return out;
}

function sniffImageFormat(
  bytes: Uint8Array,
): { ext: string; mime: string } | null {
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { ext: '.png', mime: 'image/png' };
  }
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return { ext: '.jpg', mime: 'image/jpeg' };
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return { ext: '.gif', mime: 'image/gif' };
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: '.webp', mime: 'image/webp' };
  }
  return null;
}

function resolveSupportedImageFormat(
  bytes: Uint8Array,
  fileName?: string,
  mimeType?: string,
): { ext: string; mime: string } {
  const extFromName = fileName ? getFileExtension(fileName) : '';
  const normalizedMime = (mimeType ?? '').toLowerCase().split(';')[0].trim();
  const isGenericMime =
    !normalizedMime ||
    normalizedMime === 'application/octet-stream' ||
    normalizedMime === '*/*';

  if (extFromName) {
    const extMime = EXT_TO_MIME[extFromName];
    if (!extMime) {
      throw new Error(
        `Unsupported image format (${extFromName}). Supported formats: PNG, JPG, WebP, and GIF.`,
      );
    }
    if (!isGenericMime && !MIME_TO_EXT[normalizedMime]) {
      throw new Error(
        `Unsupported image MIME type (${normalizedMime}). Supported formats: PNG, JPG, WebP, and GIF.`,
      );
    }
    return { ext: extFromName, mime: extMime };
  }

  if (!isGenericMime) {
    const mimeExt = MIME_TO_EXT[normalizedMime];
    if (!mimeExt) {
      throw new Error(
        `Unsupported image format (${normalizedMime}). Supported formats: PNG, JPG, WebP, and GIF.`,
      );
    }
    return {
      ext: mimeExt,
      mime: normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime,
    };
  }

  const sniffed = sniffImageFormat(bytes);
  if (sniffed) {
    return sniffed;
  }

  throw new Error(
    'Unsupported image format. Supported formats: PNG, JPG, WebP, and GIF.',
  );
}

function toDataUri(bytes: Uint8Array, mimeType: string): string {
  return `data:${mimeType};base64,${uint8ToBase64(bytes)}`;
}

/**
 * Validates and persists raw Markdown image bytes into permanent offline storage
 * (`Paths.document/mindbox-images` on native, IndexedDB on Web), caches the
 * data URI in the in-memory LRU, and returns `mindbox-img://<assetName>`.
 */
export async function saveMarkdownImageBytes(
  bytes: Uint8Array,
  fileName?: string,
  mimeType?: string,
): Promise<string> {
  if (!bytes || bytes.byteLength === 0) {
    throw new Error('Cannot save an empty image.');
  }
  if (bytes.byteLength > MAX_MARKDOWN_IMAGE_BYTES) {
    throw new Error('Image is too large (maximum 4 MB).');
  }

  const { ext, mime } = resolveSupportedImageFormat(bytes, fileName, mimeType);
  const assetName = `${generateId()}${ext}`;
  const ref = `${MARKDOWN_IMAGE_PREFIX}${assetName}`;

  if (Platform.OS === 'web') {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    await saveWebFileBlob(
      `${WEB_IMAGE_KEY_PREFIX}${assetName}`,
      new Blob([copy], { type: mime }),
    );
  } else {
    const dir = new Directory(Paths.document, MARKDOWN_IMAGES_DIR);
    dir.create({ idempotent: true, intermediates: true });
    const destFile = new File(dir, assetName);
    destFile.create({ intermediates: true, overwrite: true });
    await destFile.write(bytes);
  }

  setCachedDataUri(ref, toDataUri(bytes, mime));
  return ref;
}

/**
 * Reads an image from a local/picker/Web URI and persists it as an offline
 * Markdown image asset, returning `mindbox-img://<assetName>`.
 */
export async function saveMarkdownImageFromUri(
  sourceUri: string,
  fileName?: string,
  mimeType?: string,
): Promise<string> {
  const trimmedUri = sourceUri?.trim();
  if (!trimmedUri) {
    throw new Error('Missing image URI.');
  }

  const dataMatch = trimmedUri.match(/^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (dataMatch) {
    const bytes = decodeBase64(dataMatch[2]);
    return saveMarkdownImageBytes(bytes, fileName, mimeType ?? dataMatch[1]);
  }

  const bytes = await readStoredFileBytes(trimmedUri, MAX_MARKDOWN_IMAGE_BYTES);
  const fallbackName =
    fileName ??
    (!trimmedUri.startsWith('blob:') ? trimmedUri.split('?')[0] : undefined);
  return saveMarkdownImageBytes(bytes, fallbackName, mimeType);
}

/**
 * Opens the system picker for a single supported Markdown image (.png, .jpg/.jpeg, .webp, .gif).
 */
export async function pickMarkdownImageAsset(): Promise<{
  uri: string;
  name: string;
  mimeType?: string;
} | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: SUPPORTED_PICKER_MIMES,
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  if (!asset?.uri) {
    return null;
  }

  return {
    uri: asset.uri,
    name: asset.name?.trim() || 'image',
    mimeType: asset.mimeType ?? undefined,
  };
}

async function loadStoredMarkdownImageDataUri(
  assetName: string,
): Promise<string | null> {
  if (!assetName || assetName.includes('..')) {
    return null;
  }

  const ext = getFileExtension(assetName);
  const mime = EXT_TO_MIME[ext];
  if (!mime) {
    return null;
  }

  try {
    let bytes: Uint8Array;
    if (Platform.OS === 'web') {
      const blob = await getWebFileBlob(
        `mindbox-idb://${WEB_IMAGE_KEY_PREFIX}${assetName}`,
      );
      if (!blob || blob.size === 0 || blob.size > MAX_MARKDOWN_IMAGE_BYTES) {
        return null;
      }
      bytes = new Uint8Array(await blob.arrayBuffer());
    } else {
      const dir = new Directory(Paths.document, MARKDOWN_IMAGES_DIR);
      const file = new File(dir, assetName);
      if (!file.exists) {
        return null;
      }
      if (typeof file.size === 'number' && file.size > MAX_MARKDOWN_IMAGE_BYTES) {
        return null;
      }
      const fileWithBytes = file as File & { bytes?: () => Promise<Uint8Array> };
      bytes =
        typeof fileWithBytes.bytes === 'function'
          ? await fileWithBytes.bytes()
          : await readStoredFileBytes(file.uri, MAX_MARKDOWN_IMAGE_BYTES);
    }

    if (bytes.byteLength === 0 || bytes.byteLength > MAX_MARKDOWN_IMAGE_BYTES) {
      return null;
    }
    return toDataUri(bytes, mime);
  } catch {
    return null;
  }
}

/**
 * Resolves all `mindbox-img://<assetName>` references in `content` to embedded
 * `data:<mime>;base64,...` URIs, caching loaded images in the LRU.
 * Missing or unreadable refs are left untouched without throwing.
 */
export async function resolveMarkdownImageRefs(content: string): Promise<string> {
  if (!content || !content.includes(MARKDOWN_IMAGE_PREFIX)) {
    return content;
  }

  const refs = new Map<string, string>();
  for (const match of content.matchAll(MARKDOWN_IMAGE_REF_RE)) {
    refs.set(match[0], match[1]);
  }
  if (refs.size === 0) {
    return content;
  }

  const resolved = new Map<string, string>();
  await Promise.all(
    Array.from(refs.entries()).map(async ([ref, assetName]) => {
      const cached = getCachedDataUri(ref);
      if (cached !== undefined) {
        resolved.set(ref, cached);
        return;
      }
      const dataUri = await loadStoredMarkdownImageDataUri(assetName);
      if (dataUri !== null) {
        setCachedDataUri(ref, dataUri);
        resolved.set(ref, dataUri);
      }
    }),
  );

  if (resolved.size === 0) {
    return content;
  }

  return content.replace(
    MARKDOWN_IMAGE_REF_RE,
    (full) => resolved.get(full) ?? full,
  );
}

/**
 * Synchronously replaces any cached `mindbox-img://` tokens in `content` and
 * reports whether uncached tokens remain.
 */
export function resolveCachedMarkdownImageRefsSync(content: string): {
  content: string;
  hasPending: boolean;
} {
  if (!content || !content.includes(MARKDOWN_IMAGE_PREFIX)) {
    return { content, hasPending: false };
  }

  let hasPending = false;
  const nextContent = content.replace(MARKDOWN_IMAGE_REF_RE, (full) => {
    const cached = getCachedDataUri(full);
    if (cached !== undefined) {
      return cached;
    }
    hasPending = true;
    return full;
  });

  return { content: nextContent, hasPending };
}

/**
 * Resolves `mindbox-img://` tokens in a Markdown note synchronously from cache
 * on the first frame when available, and asynchronously loads uncached ones.
 */
export function useResolvedNote<
  T extends Pick<Note, 'title' | 'format' | 'content'>,
>(note: T | null | undefined): T | null | undefined {
  const syncResult = useMemo(() => {
    if (!note || note.format !== 'markdown') {
      return null;
    }
    return resolveCachedMarkdownImageRefsSync(note.content);
  }, [note]);

  const [asyncResolved, setAsyncResolved] = useState<{
    source: string;
    content: string;
  } | null>(null);

  useEffect(() => {
    if (!note || note.format !== 'markdown' || !syncResult?.hasPending) {
      return;
    }
    let cancelled = false;
    const sourceContent = note.content;
    void resolveMarkdownImageRefs(sourceContent).then((resolvedContent) => {
      if (!cancelled) {
        setAsyncResolved((prev) =>
          prev && prev.source === sourceContent && prev.content === resolvedContent
            ? prev
            : { source: sourceContent, content: resolvedContent },
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [note, syncResult?.hasPending]);

  return useMemo(() => {
    if (!note || note.format !== 'markdown' || !syncResult) {
      return note;
    }
    const resolvedContent =
      asyncResolved && asyncResolved.source === note.content
        ? asyncResolved.content
        : syncResult.content;
    if (resolvedContent === note.content) {
      return note;
    }
    return { ...note, content: resolvedContent };
  }, [note, syncResult, asyncResolved]);
}
