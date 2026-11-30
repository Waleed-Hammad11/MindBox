import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import type { MindBoxDB } from './db-interface';
import {
  classifyFile,
  cleanupTempCacheUri,
  deleteStoredFile,
  getFileExtension,
  getUtf8ByteLength,
  MAX_ATTACHMENT_FILE_BYTES,
  MAX_TEXT_FILE_BYTES,
  persistAttachmentFile,
  stripFileExtension,
} from './file-storage';
import type { FolderFile, Note } from './types';

export { getUtf8ByteLength };

export const LARGE_FILE_BYTES = 1024 * 1024; // 1 MB for text notes
export const MAX_FILE_BYTES = MAX_TEXT_FILE_BYTES; // 10 MB for text notes
export const LARGE_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MB for binary attachments
export const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_FILE_BYTES; // 100 MB max attachment

const HTML_EXTENSIONS = new Set(['.html', '.htm', '.xhtml']);
const MARKDOWN_EXTENSIONS = new Set(['.md', '.markdown', '.mdown', '.mkd', '.txt']);
const ALL_SUPPORTED_TEXT_EXTENSIONS = new Set([
  ...HTML_EXTENSIONS,
  ...MARKDOWN_EXTENSIONS,
]);
const HTML_SNIFF_CHARS = 16384;

function getPositiveSize(value?: number | null): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

function getKnownUriByteSize(
  uri: string,
  reportedSize?: number,
  webFile?: Blob,
): number | undefined {
  const candidates: number[] = [];
  const explicit = getPositiveSize(reportedSize);
  if (explicit !== undefined) candidates.push(explicit);
  const blobSize = getPositiveSize(webFile?.size);
  if (blobSize !== undefined) candidates.push(blobSize);
  if (Platform.OS !== 'web' && uri.trim().toLowerCase().startsWith('file://')) {
    try {
      const file = new File(uri);
      const localSize = getPositiveSize(file.size);
      if (localSize !== undefined) candidates.push(localSize);
    } catch {
      // Ignore pre-read stat errors and fall back to stream/read checks
    }
  }
  return candidates.length > 0 ? Math.max(...candidates) : undefined;
}

/**
 * Detects whether an imported text file should be stored as 'markdown' or 'html'
 * using its filename extension first, then MIME type, falling back to content inspection.
 */
export function detectFormatFromFilename(
  name: string,
  content?: string,
  mimeType?: string | null,
): 'markdown' | 'html' {
  const ext = getFileExtension(name);
  if (HTML_EXTENSIONS.has(ext)) return 'html';
  if (MARKDOWN_EXTENSIONS.has(ext)) return 'markdown';

  const normalizedMime = (mimeType ?? '').toLowerCase().split(';')[0].trim();
  if (normalizedMime === 'text/html' || normalizedMime === 'application/xhtml+xml') {
    const classified = classifyFile(name, mimeType);
    if (classified.category === 'note' && classified.format === 'html') {
      return 'html';
    }
  }

  if (content) {
    const trimmed = content.trimStart().slice(0, HTML_SNIFF_CHARS);
    const withoutFences = trimmed.replace(/```[\s\S]*?```/g, '');
    if (
      /^<!doctype\s+html\b/i.test(trimmed) ||
      /^<html[\s>]/i.test(trimmed) ||
      /^<(?:svg|style|script|head|body|main|header|footer|nav|article|section|div|table|ul|ol|pre|figure|details|h[1-6]|p|span)\b[^>]*>/i.test(
        trimmed,
      ) ||
      /<(head|body|table|article|section|div|main|header|footer|nav|figure|details|ul|ol|pre|svg|style|script|span|h[1-6]|p)\b[^>]*>[\s\S]*<\/\1>/i.test(
        withoutFences,
      )
    ) {
      return 'html';
    }
  }

  return 'markdown';
}

/**
 * Extracts a clean note title by stripping path segments and known file extensions.
 */
export function extractTitleFromFilename(fileName: string): string {
  const clean = fileName.split('?')[0].split('#')[0].trim();
  const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  let base = lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;

  const ext = getFileExtension(base);
  if (ext && ALL_SUPPORTED_TEXT_EXTENSIONS.has(ext)) {
    base = base.slice(0, -ext.length);
  }

  const trimmed = base.trim();
  return trimmed.length > 0 ? trimmed : 'Imported Note';
}

/**
 * Checks whether a picked/shared file appears to be a supported Markdown, HTML, or text document.
 */
export function isSupportedTextDocument(
  fileName: string,
  mimeType?: string | null,
  content?: string,
): boolean {
  if (content !== undefined && content.includes('\u0000')) {
    return false;
  }

  const ext = getFileExtension(fileName);
  if (ALL_SUPPORTED_TEXT_EXTENSIONS.has(ext)) return true;

  const normalizedMime = (mimeType ?? '').toLowerCase().split(';')[0].trim();
  if (
    normalizedMime === 'text/markdown' ||
    normalizedMime === 'text/x-markdown' ||
    normalizedMime === 'text/html' ||
    normalizedMime === 'application/xhtml+xml' ||
    normalizedMime === 'text/plain'
  ) {
    return true;
  }

  if (
    (!ext || ext === '') &&
    (!normalizedMime || normalizedMime === 'application/octet-stream') &&
    content !== undefined
  ) {
    return true;
  }

  return false;
}

function decodeDataUri(uri: string): string {
  const commaIdx = uri.indexOf(',');
  if (commaIdx === -1) return '';
  const meta = uri.slice(0, commaIdx).toLowerCase();
  const payload = uri.slice(commaIdx + 1);
  if (meta.includes(';base64')) {
    if (typeof atob === 'function') {
      const binary = atob(payload);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      if (typeof TextDecoder !== 'undefined') {
        return new TextDecoder('utf-8').decode(bytes);
      }
      return binary;
    }
  }
  return decodeURIComponent(payload);
}

/**
 * Reads UTF-8 text content from a picked or shared file URI across Web, Android, and iOS.
 */
export async function readFileContent(
  uri: string,
  webFile?: Blob,
): Promise<string> {
  if (webFile) {
    return webFile.text();
  }

  if (uri.startsWith('data:')) {
    return decodeDataUri(uri);
  }

  if (Platform.OS === 'web') {
    const response = await fetch(uri);
    if (!response.ok) {
      throw new Error(`Unable to read selected file (${response.status}).`);
    }
    return response.text();
  }

  try {
    const file = new File(uri);
    return await file.text();
  } catch (primaryErr) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const legacy = require('expo-file-system/legacy') as {
        readAsStringAsync?: (u: string, opts?: { encoding?: string }) => Promise<string>;
      };
      if (typeof legacy.readAsStringAsync === 'function') {
        return await legacy.readAsStringAsync(uri, { encoding: 'utf8' });
      }
    } catch {
      // Fall through to primary error
    }
    throw primaryErr;
  }
}

export interface ImportContentParams {
  content: string;
  fileName: string;
  folderId: string | null;
  mimeType?: string | null;
  size?: number;
}

export interface ImportedNoteResult {
  note: Note;
  isLarge: boolean;
}

/**
 * Validates raw text file content, detects Markdown vs HTML, and saves it as a Note.
 */
export async function importFileContent(
  db: MindBoxDB,
  params: ImportContentParams,
): Promise<ImportedNoteResult> {
  const { content, fileName, folderId, mimeType, size } = params;
  const actualBytes = getUtf8ByteLength(content);
  const reportedSize = getPositiveSize(size);
  const byteLength =
    reportedSize !== undefined ? Math.max(reportedSize, actualBytes) : actualBytes;

  if (byteLength > MAX_FILE_BYTES) {
    throw new Error('File is too large to import (maximum 10 MB).');
  }

  if (!isSupportedTextDocument(fileName, mimeType, content)) {
    throw new Error('Unsupported text file format.');
  }

  if (!content.trim()) {
    throw new Error('File is empty.');
  }

  const normalizedContent = content.replace(/^\uFEFF/, '');
  const format = detectFormatFromFilename(fileName, normalizedContent, mimeType);
  const title = extractTitleFromFilename(fileName);

  const created = await db.createNote(title, format, folderId, normalizedContent);

  return {
    note: created,
    isLarge: byteLength >= LARGE_FILE_BYTES,
  };
}

export interface ImportUriParams {
  uri: string;
  fileName: string;
  folderId: string | null;
  mimeType?: string | null;
  size?: number;
  webFile?: Blob;
}

/**
 * Reads a text note file from a URI (file://, content://, blob:) and imports it as a Note.
 */
export async function importFileFromUri(
  db: MindBoxDB,
  params: ImportUriParams,
): Promise<ImportedNoteResult> {
  const preReadSize = getKnownUriByteSize(params.uri, params.size, params.webFile);
  if (preReadSize !== undefined && preReadSize > MAX_FILE_BYTES) {
    throw new Error('File is too large to import (maximum 10 MB).');
  }

  const content = await readFileContent(params.uri, params.webFile);
  return importFileContent(db, {
    content,
    fileName: params.fileName,
    folderId: params.folderId,
    mimeType: params.mimeType,
    size: params.size,
  });
}

export type ImportedItemResult =
  | {
      kind: 'note';
      note: Note;
      fileName: string;
      isLarge: boolean;
    }
  | {
      kind: 'file';
      file: FolderFile;
      fileName: string;
      isLarge: boolean;
    };

/**
 * Imports ANY study file (Markdown, HTML, PDF, Image, Word, PowerPoint, Excel, CSV, etc.):
 * - Markdown/HTML/plain-text notes -> stored in `notes` table (editable + highlightable)
 * - Binary/Office/PDF/Image/Data files -> copied into permanent storage + stored in `files` table
 */
export async function importAnyFileFromUri(
  db: MindBoxDB,
  params: ImportUriParams & { textContent?: string | null },
): Promise<ImportedItemResult> {
  const classified = classifyFile(params.fileName, params.mimeType);

  if (classified.category === 'note') {
    let content: string;
    if (params.textContent !== undefined && params.textContent !== null) {
      content = params.textContent;
    } else {
      const preReadSize = getKnownUriByteSize(params.uri, params.size, params.webFile);
      if (preReadSize !== undefined && preReadSize > MAX_FILE_BYTES) {
        throw new Error('File is too large to import (maximum 10 MB).');
      }
      content = await readFileContent(params.uri, params.webFile);
    }

    const res = await importFileContent(db, {
      content,
      fileName: params.fileName,
      folderId: params.folderId,
      mimeType: params.mimeType,
      size: params.size,
    });
    return {
      kind: 'note',
      note: res.note,
      fileName: params.fileName,
      isLarge: res.isLarge,
    };
  }

  const preCopySize = getKnownUriByteSize(params.uri, params.size, params.webFile);
  if (preCopySize !== undefined && preCopySize > MAX_ATTACHMENT_BYTES) {
    throw new Error('File is too large to import (maximum 100 MB).');
  }

  const persisted = await persistAttachmentFile({
    sourceUri: params.uri,
    fileName: params.fileName,
    mimeType: params.mimeType,
    sizeBytes: params.size,
    webBlob: params.webFile,
  });

  try {
    if (persisted.sizeBytes > MAX_ATTACHMENT_BYTES) {
      throw new Error('File is too large to import (maximum 100 MB).');
    }

    const cleanName = stripFileExtension(params.fileName);
    const createdFile = await db.createFile({
      folderId: params.folderId,
      name: cleanName,
      fileKind: persisted.fileKind,
      extension: persisted.extension,
      mimeType: persisted.mimeType,
      localUri: persisted.localUri,
      sizeBytes: persisted.sizeBytes,
    });

    return {
      kind: 'file',
      file: createdFile,
      fileName: params.fileName,
      isLarge: persisted.sizeBytes >= LARGE_ATTACHMENT_BYTES,
    };
  } catch (err) {
    await deleteStoredFile(persisted.localUri);
    throw err;
  }
}

export type PickAndImportFilesResult =
  | { canceled: true }
  | {
      canceled: false;
      items: ImportedItemResult[];
      errors: string[];
    };

/**
 * Opens the system Document Picker allowing multi-selection of ANY study file
 * (.md, .html, .pdf, images, Word, PowerPoint, Excel, CSV, etc.) into the target folder.
 */
export async function pickAndImportFiles(
  db: MindBoxDB,
  folderId: string | null,
): Promise<PickAndImportFilesResult> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['*/*'],
    copyToCacheDirectory: true,
    multiple: true,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return { canceled: true };
  }

  const items: ImportedItemResult[] = [];
  const errors: string[] = [];

  for (const asset of result.assets) {
    try {
      const imported = await importAnyFileFromUri(db, {
        uri: asset.uri,
        fileName: asset.name || 'Imported File',
        folderId,
        mimeType: asset.mimeType,
        size: asset.size,
        webFile: asset.file,
      });
      items.push(imported);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to import file.';
      errors.push(`${asset.name || 'File'}: ${msg}`);
    } finally {
      cleanupTempCacheUri(asset.uri);
    }
  }

  if (items.length === 0 && errors.length > 0) {
    throw new Error(errors.join('\n'));
  }

  return { canceled: false, items, errors };
}

export type PickAndImportResult =
  | { canceled: true }
  | { canceled: false; note: Note; fileName: string; isLarge: boolean };

/**
 * Legacy single-note helper retained for existing tests & callers.
 */
export async function pickAndImportFile(
  db: MindBoxDB,
  folderId: string | null,
): Promise<PickAndImportResult> {
  const pickerTypes =
    Platform.OS === 'web'
      ? [
          '.md',
          '.markdown',
          '.html',
          '.htm',
          '.txt',
          'text/markdown',
          'text/html',
          'text/plain',
        ]
      : ['*/*'];

  const result = await DocumentPicker.getDocumentAsync({
    type: pickerTypes,
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return { canceled: true };
  }

  const asset = result.assets[0];
  try {
    const imported = await importFileFromUri(db, {
      uri: asset.uri,
      fileName: asset.name || 'Imported Note',
      folderId,
      mimeType: asset.mimeType,
      size: asset.size,
      webFile: asset.file,
    });

    return {
      canceled: false,
      note: imported.note,
      fileName: asset.name || imported.note.title,
      isLarge: imported.isLarge,
    };
  } finally {
    cleanupTempCacheUri(asset.uri);
  }
}
