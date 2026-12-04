import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { FileKind, FolderFile } from './types';
import { generateId } from './utils';
import {
  deleteWebFileBlob,
  getWebFileBlob,
  isWebIdbUri,
  saveWebFileBlob,
} from './web-file-storage';
import {
  OUTGOING_SHARE_CACHE_DIR,
  shareFileToTarget,
  type ShareTarget,
} from './share-outgoing';

export type ClassifiedFileType =
  | { category: 'note'; format: 'markdown' | 'html'; extension: string }
  | { category: 'attachment'; fileKind: FileKind; extension: string; mimeType: string };

export const MAX_TEXT_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENT_FILE_BYTES = 100 * 1024 * 1024;
const STALE_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const STALE_PDF_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const HTML_EXTS = new Set(['.html', '.htm', '.xhtml']);
const MARKDOWN_EXTS = new Set(['.md', '.markdown', '.mdown', '.mkd', '.txt']);
const PDF_EXTS = new Set(['.pdf']);
const IMAGE_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp',
  '.heic',
  '.heif',
]);
const WORD_EXTS = new Set(['.doc', '.docx', '.odt', '.rtf']);
const PPT_EXTS = new Set(['.ppt', '.pptx', '.pptm', '.odp', '.pps', '.ppsx']);
const EXCEL_EXTS = new Set(['.xls', '.xlsx', '.xlsm', '.ods', '.csv', '.tsv']);
const DATA_EXTS = new Set([
  '.json',
  '.xml',
  '.yaml',
  '.yml',
  '.sql',
  '.log',
  '.ini',
  '.env',
]);

const DEFAULT_MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.rtf': 'application/rtf',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.pptm': 'application/vnd.ms-powerpoint.presentation.macroEnabled.12',
  '.pps': 'application/vnd.ms-powerpoint',
  '.ppsx': 'application/vnd.openxmlformats-officedocument.presentationml.slideshow',
  '.odp': 'application/vnd.oasis.opendocument.presentation',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xlsm': 'application/vnd.ms-excel.sheet.macroEnabled.12',
  '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
  '.csv': 'text/csv',
  '.tsv': 'text/tab-separated-values',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.yaml': 'text/yaml',
  '.yml': 'text/yaml',
  '.sql': 'application/sql',
  '.zip': 'application/zip',
};

/**
 * Computes the exact UTF-8 byte length of a string (using TextEncoder when available,
 * with a surrogate-pair-aware codepoint fallback).
 */
export function getUtf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export function getFileExtension(name: string): string {
  const clean = name.trim();
  const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  const base = lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx === 0 && base.length > 1) {
    const lower = base.toLowerCase();
    return DATA_EXTS.has(lower) ? lower : '';
  }
  if (dotIdx <= 0 || dotIdx >= base.length - 1) return '';
  return base.slice(dotIdx).toLowerCase();
}

export function sanitizeStoredFilename(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*#%\x00-\x1F]/g, '_')
    .replace(/\s+/g, '_');
  return cleaned.length > 0 ? cleaned.slice(-120) : 'file';
}

export function resolveMimeType(ext: string, providedMime?: string | null): string {
  const normalized = (providedMime ?? '').toLowerCase().split(';')[0].trim();
  if (
    normalized &&
    normalized !== 'application/octet-stream' &&
    normalized !== '*/*'
  ) {
    return normalized;
  }
  return (
    DEFAULT_MIME_BY_EXT[ext] ??
    (normalized && normalized !== '*/*' ? normalized : 'application/octet-stream')
  );
}

function classifyByExtension(
  ext: string,
  mimeType?: string | null,
): ClassifiedFileType | null {
  if (!ext) return null;
  if (HTML_EXTS.has(ext)) {
    return { category: 'note', format: 'html', extension: ext };
  }
  if (MARKDOWN_EXTS.has(ext)) {
    return { category: 'note', format: 'markdown', extension: ext };
  }
  if (PDF_EXTS.has(ext)) {
    return {
      category: 'attachment',
      fileKind: 'pdf',
      extension: ext,
      mimeType: 'application/pdf',
    };
  }
  if (IMAGE_EXTS.has(ext)) {
    return {
      category: 'attachment',
      fileKind: 'image',
      extension: ext,
      mimeType: resolveMimeType(ext, mimeType),
    };
  }
  if (WORD_EXTS.has(ext)) {
    return {
      category: 'attachment',
      fileKind: 'word',
      extension: ext,
      mimeType: resolveMimeType(ext, mimeType),
    };
  }
  if (PPT_EXTS.has(ext)) {
    return {
      category: 'attachment',
      fileKind: 'powerpoint',
      extension: ext,
      mimeType: resolveMimeType(ext, mimeType),
    };
  }
  if (EXCEL_EXTS.has(ext)) {
    return {
      category: 'attachment',
      fileKind: 'excel',
      extension: ext,
      mimeType: resolveMimeType(ext, mimeType),
    };
  }
  if (DATA_EXTS.has(ext)) {
    return {
      category: 'attachment',
      fileKind: 'data',
      extension: ext,
      mimeType: resolveMimeType(ext, mimeType),
    };
  }
  return null;
}

/**
 * Classifies an imported/shared file into either an editable Note (Markdown/HTML)
 * or an attachment FolderFile (PDF, Image, Word, PowerPoint, Excel, Data, Other).
 * Explicit known extensions take precedence over ambiguous MIME types (e.g. text/html).
 */
export function classifyFile(
  fileName: string,
  mimeType?: string | null,
): ClassifiedFileType {
  const ext = getFileExtension(fileName);
  const byExt = classifyByExtension(ext, mimeType);
  if (byExt) {
    return byExt;
  }

  const mime = (mimeType ?? '').toLowerCase().split(';')[0].trim();

  if (mime === 'text/html' || mime === 'application/xhtml+xml') {
    return { category: 'note', format: 'html', extension: ext || '.html' };
  }

  if (
    mime === 'text/markdown' ||
    mime === 'text/x-markdown' ||
    (mime === 'text/plain' && !ext)
  ) {
    return { category: 'note', format: 'markdown', extension: ext || '.md' };
  }

  if (mime === 'application/pdf') {
    return {
      category: 'attachment',
      fileKind: 'pdf',
      extension: ext || '.pdf',
      mimeType: 'application/pdf',
    };
  }

  if (mime.startsWith('image/')) {
    return {
      category: 'attachment',
      fileKind: 'image',
      extension: ext || '.png',
      mimeType: resolveMimeType(ext, mimeType),
    };
  }

  if (
    mime === 'application/msword' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime === 'application/vnd.oasis.opendocument.text' ||
    mime === 'application/rtf' ||
    mime === 'text/rtf'
  ) {
    const fallbackExt =
      mime === 'application/rtf' || mime === 'text/rtf'
        ? '.rtf'
        : mime === 'application/vnd.oasis.opendocument.text'
          ? '.odt'
          : '.docx';
    return {
      category: 'attachment',
      fileKind: 'word',
      extension: ext || fallbackExt,
      mimeType: resolveMimeType(ext, mimeType),
    };
  }

  if (
    mime === 'application/vnd.ms-powerpoint' ||
    mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
    mime === 'application/vnd.ms-powerpoint.presentation.macroenabled.12' ||
    mime === 'application/vnd.openxmlformats-officedocument.presentationml.slideshow' ||
    mime === 'application/vnd.ms-powerpoint.slideshow.macroenabled.12' ||
    mime === 'application/mspowerpoint' ||
    mime === 'application/vnd.oasis.opendocument.presentation'
  ) {
    return {
      category: 'attachment',
      fileKind: 'powerpoint',
      extension: ext || '.pptx',
      mimeType: resolveMimeType(ext, mimeType),
    };
  }

  if (
    mime === 'application/vnd.ms-excel' ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    mime === 'application/vnd.ms-excel.sheet.macroenabled.12' ||
    mime === 'application/vnd.oasis.opendocument.spreadsheet' ||
    mime === 'text/csv' ||
    mime === 'text/tab-separated-values'
  ) {
    return {
      category: 'attachment',
      fileKind: 'excel',
      extension: ext || '.xlsx',
      mimeType: resolveMimeType(ext, mimeType),
    };
  }

  if (mime === 'application/json' || mime === 'application/xml') {
    return {
      category: 'attachment',
      fileKind: 'data',
      extension: ext || '.json',
      mimeType: resolveMimeType(ext, mimeType),
    };
  }

  return {
    category: 'attachment',
    fileKind: 'other',
    extension: ext,
    mimeType: resolveMimeType(ext, mimeType),
  };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

export function stripFileExtension(fileName: string): string {
  const clean = fileName.trim();
  const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  const base = lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx === 0) {
    return DATA_EXTS.has(base.toLowerCase()) ? base : 'Untitled File';
  }
  if (dotIdx > 0) {
    return base.slice(0, dotIdx).trim() || 'Untitled File';
  }
  return base.trim() || 'Untitled File';
}

export interface PersistFileParams {
  sourceUri?: string | null;
  fileName: string;
  mimeType?: string | null;
  sizeBytes?: number;
  webBlob?: Blob;
}

export interface PersistedFileInfo {
  localUri: string;
  sizeBytes: number;
  mimeType: string;
  extension: string;
  fileKind: FileKind;
}

function getPersistentDirectory(): Directory {
  const dir = new Directory(Paths.document, 'mindbox-files');
  dir.create({ idempotent: true, intermediates: true });
  return dir;
}

function positiveByteSize(value?: number | null): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

/**
 * Copies a picked or shared binary file into MindBox's permanent app storage
 * (Paths.document/mindbox-files on native, IndexedDB on Web).
 */
export async function persistAttachmentFile(
  params: PersistFileParams,
): Promise<PersistedFileInfo> {
  const preReportedSize = positiveByteSize(params.sizeBytes);
  if (preReportedSize !== undefined && preReportedSize > MAX_ATTACHMENT_FILE_BYTES) {
    throw new Error('File is too large to import (maximum 100 MB).');
  }

  const classified = classifyFile(params.fileName, params.mimeType);
  const fileKind: FileKind =
    classified.category === 'attachment' ? classified.fileKind : 'other';
  const ext = classified.extension;
  const mimeType =
    classified.category === 'attachment'
      ? classified.mimeType
      : resolveMimeType(ext, params.mimeType);

  const storageId = generateId();
  const safeBase = sanitizeStoredFilename(params.fileName);

  if (Platform.OS === 'web') {
    let blob: Blob;
    if (params.webBlob) {
      blob = params.webBlob;
    } else if (params.sourceUri) {
      const resp = await fetch(params.sourceUri);
      if (!resp.ok) {
        throw new Error(`Unable to read selected file (${resp.status}).`);
      }
      blob = await resp.blob();
    } else {
      throw new Error('No file data provided.');
    }
    const resolvedSize = positiveByteSize(blob.size) ?? positiveByteSize(params.sizeBytes) ?? 0;
    if (resolvedSize > MAX_ATTACHMENT_FILE_BYTES) {
      throw new Error('File is too large to import (maximum 100 MB).');
    }
    const localUri = await saveWebFileBlob(storageId, blob);
    return {
      localUri,
      sizeBytes: resolvedSize,
      mimeType,
      extension: ext,
      fileKind,
    };
  }

  if (!params.sourceUri) {
    throw new Error('Missing file URI.');
  }

  const srcFile = new File(params.sourceUri);
  if (
    params.sourceUri.trim().toLowerCase().startsWith('file://') &&
    typeof srcFile.size === 'number' &&
    srcFile.size > MAX_ATTACHMENT_FILE_BYTES
  ) {
    throw new Error('File is too large to import (maximum 100 MB).');
  }

  const dir = getPersistentDirectory();
  const destName = `${storageId}_${safeBase}`;
  const destFile = new File(dir, destName);
  await srcFile.copy(destFile);

  const resolvedSize =
    positiveByteSize(destFile.size) ?? positiveByteSize(params.sizeBytes) ?? 0;
  if (resolvedSize > MAX_ATTACHMENT_FILE_BYTES) {
    try {
      if (destFile.exists) {
        destFile.delete();
      }
    } catch {
      // Ignore cleanup failure
    }
    throw new Error('File is too large to import (maximum 100 MB).');
  }

  return {
    localUri: destFile.uri,
    sizeBytes: resolvedSize,
    mimeType,
    extension: ext,
    fileKind,
  };
}

function sha1Short(input: string): string {
  let bytes: Uint8Array;
  if (typeof TextEncoder !== 'undefined') {
    bytes = new TextEncoder().encode(input);
  } else {
    const arr: number[] = [];
    for (let i = 0; i < input.length; i++) {
      const code = input.charCodeAt(i);
      if (code < 0x80) arr.push(code);
      else if (code < 0x800) arr.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      else if (code >= 0xd800 && code <= 0xdbff) {
        const next = i + 1 < input.length ? input.charCodeAt(i + 1) : 0;
        if (next >= 0xdc00 && next <= 0xdfff) {
          const cp = 0x10000 + (((code - 0xd800) << 10) | (next - 0xdc00));
          arr.push(
            0xf0 | (cp >> 18),
            0x80 | ((cp >> 12) & 0x3f),
            0x80 | ((cp >> 6) & 0x3f),
            0x80 | (cp & 0x3f),
          );
          i++;
        } else {
          arr.push(0xef, 0xbf, 0xbd);
        }
      } else {
        arr.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      }
    }
    bytes = Uint8Array.from(arr);
  }

  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const bitLen = bytes.length * 8;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);
  const rotl = (n: number, bits: number) => (n << bits) | (n >>> (32 - bits));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 80; i++) {
      w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;

    for (let i = 0; i < 80; i++) {
      let f: number;
      let k: number;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const temp = (rotl(a, 5) + f + e + k + w[i]) | 0;
      e = d;
      d = c;
      c = rotl(b, 30);
      b = a;
      a = temp;
    }

    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
  }

  return (
    (h0 >>> 0).toString(16).padStart(8, '0') +
    (h1 >>> 0).toString(16).padStart(8, '0')
  );
}

function cleanupPdfThumbnailCache(localUri: string): void {
  if (Platform.OS === 'web' || !Paths?.cache) return;
  try {
    const cacheDir = new Directory(Paths.cache, 'mindbox-pdf-pages');
    if (!cacheDir.exists || typeof cacheDir.list !== 'function') return;
    const prefix = `${sha1Short(localUri)}_`;
    for (const entry of cacheDir.list()) {
      if ('delete' in entry && entry.uri.includes(`/${prefix}`)) {
        try {
          entry.delete();
        } catch {
          // Ignore individual thumbnail cleanup error
        }
      }
    }
  } catch {
    // Ignore PDF cache cleanup failures
  }
}

/**
 * Deletes a stored attachment file from local device storage or Web IndexedDB,
 * and cleans up any rendered PDF thumbnail cache pages for deleted PDFs.
 */
export async function deleteStoredFile(
  localUri: string,
  fileKind?: FileKind,
): Promise<void> {
  if (!localUri) return;
  if (Platform.OS === 'web' || isWebIdbUri(localUri)) {
    await deleteWebFileBlob(localUri);
    return;
  }
  try {
    const file = new File(localUri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore cleanup errors if the file was already removed externally
  }
  if (
    fileKind === 'pdf' ||
    localUri.toLowerCase().split('?')[0].endsWith('.pdf')
  ) {
    cleanupPdfThumbnailCache(localUri);
  }
}

/**
 * Removes orphaned files in `Paths.document/mindbox-files` that are no longer
 * referenced by any row in the `files` table (e.g. after a crash between DB delete and file delete).
 */
export async function reconcileOrphanedStoredFiles(
  activeUris: Set<string>,
): Promise<void> {
  if (Platform.OS === 'web' || !Paths?.document) return;
  try {
    const dir = new Directory(Paths.document, 'mindbox-files');
    if (!dir.exists || typeof dir.list !== 'function') return;
    const now = Date.now();
    for (const entry of dir.list()) {
      if (!('delete' in entry) || !entry.uri) continue;
      let isActive = activeUris.has(entry.uri);
      if (!isActive) {
        try {
          isActive = activeUris.has(decodeURI(entry.uri));
        } catch {
          // Ignore malformed URI
        }
      }
      if (isActive) continue;
      if ('modificationTime' in entry || 'lastModified' in entry) {
        const mtime =
          (entry as { modificationTime?: number; lastModified?: number }).modificationTime ??
          (entry as { lastModified?: number }).lastModified;
        if (typeof mtime === 'number' && mtime > 0 && now - mtime < 60_000) {
          continue;
        }
      }
      try {
        entry.delete();
        cleanupPdfThumbnailCache(entry.uri);
      } catch {
        // Ignore individual orphan cleanup failures
      }
    }
  } catch {
    // Ignore orphan reconciliation failures
  }
}

export function isAppCacheUri(uri: string | null | undefined): boolean {
  if (!uri || Platform.OS === 'web') return false;
  const normalized = uri.trim();
  if (!normalized.toLowerCase().startsWith('file://')) return false;
  const cacheUri = Paths?.cache?.uri;
  if (cacheUri && normalized.startsWith(cacheUri)) return true;
  return normalized.includes('/cache/') || normalized.includes('/DocumentPicker/');
}

/**
 * Cleans up a temporary picked/shared cache file on native or revokes a blob URL on Web.
 */
export function cleanupTempCacheUri(uri: string | null | undefined): void {
  if (!uri) return;
  if (Platform.OS === 'web') {
    if (
      uri.startsWith('blob:') &&
      typeof URL !== 'undefined' &&
      typeof URL.revokeObjectURL === 'function'
    ) {
      try {
        URL.revokeObjectURL(uri);
      } catch {
        // Ignore revoke failures
      }
    }
    return;
  }
  if (!isAppCacheUri(uri)) return;
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore temp file cleanup failures
  }
}

function sweepStaleDir(dirName: string, maxAgeMs: number): void {
  if (!Paths?.cache) return;
  try {
    const dir = new Directory(Paths.cache, dirName);
    if (!dir.exists || typeof dir.list !== 'function') return;
    const cutoff = Date.now() - maxAgeMs;
    for (const entry of dir.list()) {
      if ('delete' in entry && 'modificationTime' in entry) {
        const mtime = entry.modificationTime ?? entry.lastModified;
        if (typeof mtime === 'number' && mtime > 0 && mtime < cutoff) {
          try {
            entry.delete();
          } catch {
            // Ignore entry cleanup failures
          }
        }
      }
    }
  } catch {
    // Ignore directory sweep failures
  }
}

/**
 * Non-blocking startup cleanup sweeping stale share/picker/PDF cache files.
 */
export async function cleanupStaleCaches(): Promise<void> {
  if (Platform.OS === 'web') return;
  sweepStaleDir('mindbox-share', STALE_CACHE_MAX_AGE_MS);
  sweepStaleDir(OUTGOING_SHARE_CACHE_DIR, STALE_CACHE_MAX_AGE_MS);
  sweepStaleDir('DocumentPicker', STALE_CACHE_MAX_AGE_MS);
  sweepStaleDir('mindbox-pdf-pages', STALE_PDF_CACHE_MAX_AGE_MS);
}

/**
 * Reads UTF-8 text from a stored text/CSV/JSON attachment file across Web & Native,
 * enforcing the 10 MB text preview limit.
 */
export async function readStoredFileText(
  localUri: string,
  maxBytes: number = MAX_TEXT_FILE_BYTES,
): Promise<string> {
  if (Platform.OS === 'web' || isWebIdbUri(localUri)) {
    const blob = await getWebFileBlob(localUri);
    if (blob) {
      if (blob.size > maxBytes) {
        throw new Error(formatMaxMbError(maxBytes));
      }
      return blob.text();
    }
    if (typeof fetch === 'function' && !isWebIdbUri(localUri)) {
      const res = await fetch(localUri);
      if (!res.ok) {
        throw new Error(`Unable to read stored file (${res.status}).`);
      }
      const contentLenHeader = res.headers?.get?.('content-length');
      const contentLen = contentLenHeader ? Number(contentLenHeader) : NaN;
      if (Number.isFinite(contentLen) && contentLen > maxBytes) {
        throw new Error(formatMaxMbError(maxBytes));
      }
      const text = await res.text();
      if (getUtf8ByteLength(text) > maxBytes) {
        throw new Error(formatMaxMbError(maxBytes));
      }
      return text;
    }
    throw new Error('Stored file could not be loaded.');
  }
  const file = new File(localUri);
  if (typeof file.size === 'number' && file.size > maxBytes) {
    throw new Error(formatMaxMbError(maxBytes));
  }
  const text = await file.text();
  if (getUtf8ByteLength(text) > maxBytes) {
    throw new Error(formatMaxMbError(maxBytes));
  }
  return text;
}

export const DEFAULT_MAX_BINARY_PREVIEW_BYTES = 25 * 1024 * 1024;

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeBase64ToBytes(b64: string): Uint8Array {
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
    const a = BASE64_CHARS.indexOf(clean[i]);
    const b = BASE64_CHARS.indexOf(clean[i + 1]);
    const c = BASE64_CHARS.indexOf(clean[i + 2]);
    const d = BASE64_CHARS.indexOf(clean[i + 3]);
    const n = (a << 18) | (b << 12) | ((c < 0 ? 0 : c) << 6) | (d < 0 ? 0 : d);
    out[outIdx++] = (n >> 16) & 0xff;
    if (c >= 0 && outIdx < out.length) out[outIdx++] = (n >> 8) & 0xff;
    if (d >= 0 && outIdx < out.length) out[outIdx++] = n & 0xff;
  }
  return out;
}

function formatMaxMbError(maxBytes: number): string {
  const mb = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
  return `File is too large to preview in-app (maximum ${mb} MB).`;
}

/**
 * Reads raw binary bytes from a stored attachment file across Web & Native,
 * enforcing `maxBytes` (default 25 MB) before loading into memory.
 */
export async function readStoredFileBytes(
  localUri: string,
  maxBytes: number = DEFAULT_MAX_BINARY_PREVIEW_BYTES,
): Promise<Uint8Array> {
  if (Platform.OS === 'web' || isWebIdbUri(localUri)) {
    const blob = await getWebFileBlob(localUri);
    if (blob) {
      if (blob.size > maxBytes) {
        throw new Error(formatMaxMbError(maxBytes));
      }
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (bytes.byteLength > maxBytes) {
        throw new Error(formatMaxMbError(maxBytes));
      }
      return bytes;
    }
    if (typeof fetch === 'function' && !isWebIdbUri(localUri)) {
      const res = await fetch(localUri);
      if (!res.ok) {
        throw new Error(`Unable to read stored file (${res.status}).`);
      }
      const contentLenHeader = res.headers?.get?.('content-length');
      const contentLen = contentLenHeader ? Number(contentLenHeader) : NaN;
      if (Number.isFinite(contentLen) && contentLen > maxBytes) {
        throw new Error(formatMaxMbError(maxBytes));
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength > maxBytes) {
        throw new Error(formatMaxMbError(maxBytes));
      }
      return bytes;
    }
    throw new Error('Stored file could not be loaded.');
  }

  const file = new File(localUri);
  if (typeof file.size === 'number' && file.size > maxBytes) {
    throw new Error(formatMaxMbError(maxBytes));
  }

  const fileWithBytes = file as File & { bytes?: () => Promise<Uint8Array> };
  let bytes: Uint8Array;
  if (typeof fileWithBytes.bytes === 'function') {
    bytes = await fileWithBytes.bytes();
  } else {
    const { readAsStringAsync } = await import('expo-file-system/legacy');
    const b64 = await readAsStringAsync(localUri, { encoding: 'base64' });
    bytes = decodeBase64ToBytes(b64);
  }

  if (bytes.byteLength > maxBytes) {
    throw new Error(formatMaxMbError(maxBytes));
  }
  return bytes;
}

/**
 * Creates a Web Object URL for a stored file blob (remember to revoke on unmount).
 */
export async function createWebBlobUrl(file: FolderFile): Promise<string | null> {
  if (Platform.OS !== 'web') return file.localUri;
  if (!isWebIdbUri(file.localUri)) return file.localUri;
  const blob = await getWebFileBlob(file.localUri);
  if (!blob) return null;
  const typed =
    file.mimeType && blob.type !== file.mimeType
      ? new Blob([blob], { type: file.mimeType })
      : blob;
  return URL.createObjectURL(typed);
}

/**
 * Opens a stored file using the OS default app chooser (Android ACTION_VIEW / iOS QuickLook),
 * falling back to Share sheet or Web download if no direct viewer is registered.
 */
export async function openFileWithExternalApp(file: FolderFile): Promise<void> {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const blobUrl = await createWebBlobUrl(file);
    if (!blobUrl) throw new Error('File data not found.');
    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = file.name.endsWith(file.extension)
      ? file.name
      : `${file.name}${file.extension}`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
    return;
  }

  const nativeFile = new File(file.localUri);
  try {
    await nativeFile.preview({
      title: file.name,
      mimeType: file.mimeType || undefined,
    });
    return;
  } catch {
    // Fallback to share sheet if no ACTION_VIEW handler or preview failed
  }

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('No installed app found to open this file.');
  }
  await Sharing.shareAsync(file.localUri, {
    mimeType: file.mimeType || undefined,
    dialogTitle: file.name,
  });
}

/**
 * Shares a stored attachment file directly to WhatsApp, Telegram, or the native share sheet
 * (or Web Share / download on Web) with its original display filename intact.
 */
export async function shareStoredFile(
  file: FolderFile,
  target?: ShareTarget | null,
): Promise<void> {
  const ext = file.extension || '';
  const displayName =
    ext && !file.name.toLowerCase().endsWith(ext.toLowerCase())
      ? `${file.name}${ext}`
      : file.name;

  await shareFileToTarget({
    localUri: file.localUri,
    filename: displayName,
    mimeType: file.mimeType || 'application/octet-stream',
    target,
  });
}
