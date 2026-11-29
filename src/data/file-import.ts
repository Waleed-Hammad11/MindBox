import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import type { MindBoxDB } from './db-interface';
import type { Note } from './types';

export const LARGE_FILE_BYTES = 1024 * 1024; // 1 MB
export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const HTML_EXTENSIONS = new Set(['.html', '.htm', '.xhtml']);
const MARKDOWN_EXTENSIONS = new Set(['.md', '.markdown', '.mdown', '.mkd', '.txt']);
const ALL_SUPPORTED_EXTENSIONS = new Set([
  ...HTML_EXTENSIONS,
  ...MARKDOWN_EXTENSIONS,
]);

function getExtension(name: string): string {
  const clean = name.split('?')[0].split('#')[0].trim();
  const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  const base = lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx <= 0) return '';
  return base.slice(dotIdx).toLowerCase();
}

/**
 * Detects whether an imported file should be stored as 'markdown' or 'html'
 * using its filename extension first, falling back to content inspection.
 */
export function detectFormatFromFilename(
  name: string,
  content?: string,
): 'markdown' | 'html' {
  const ext = getExtension(name);
  if (HTML_EXTENSIONS.has(ext)) return 'html';
  if (MARKDOWN_EXTENSIONS.has(ext)) return 'markdown';

  if (content) {
    const trimmed = content.trimStart();
    if (
      /^<!doctype\s+html\b/i.test(trimmed) ||
      /^<html[\s>]/i.test(trimmed) ||
      /<(head|body|table|article|section|div|h[1-6]|p)\b[^>]*>[\s\S]*<\/\1>/i.test(
        trimmed.slice(0, 2000),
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

  const ext = getExtension(base);
  if (ext && ALL_SUPPORTED_EXTENSIONS.has(ext)) {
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

  const ext = getExtension(fileName);
  if (ALL_SUPPORTED_EXTENSIONS.has(ext)) return true;

  const normalizedMime = (mimeType ?? '').toLowerCase().split(';')[0].trim();
  if (
    normalizedMime.startsWith('text/') ||
    normalizedMime === 'application/xhtml+xml'
  ) {
    return true;
  }

  // Allow files without a recognized extension when MIME is generic/missing and content is non-binary text.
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
 * Validates raw file content, detects Markdown vs HTML, and saves it as a new MindBox note.
 */
export async function importFileContent(
  db: MindBoxDB,
  params: ImportContentParams,
): Promise<ImportedNoteResult> {
  const { content, fileName, folderId, mimeType, size } = params;
  const byteLength = size ?? content.length;

  if (byteLength > MAX_FILE_BYTES) {
    throw new Error('File is too large to import (maximum 10 MB).');
  }

  if (!isSupportedTextDocument(fileName, mimeType, content)) {
    throw new Error('Unsupported file format. Please choose a .md, .html, or .txt file.');
  }

  if (!content.trim()) {
    throw new Error('File is empty.');
  }

  const normalizedContent = content.replace(/^\uFEFF/, '');
  const format = detectFormatFromFilename(fileName, normalizedContent);
  const title = extractTitleFromFilename(fileName);

  const created = await db.createNote(title, format, folderId);
  await db.updateNote(created.id, { content: normalizedContent });

  return {
    note: { ...created, content: normalizedContent },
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
 * Reads a file from a URI (file://, content://, blob:) and imports it into MindBox.
 */
export async function importFileFromUri(
  db: MindBoxDB,
  params: ImportUriParams,
): Promise<ImportedNoteResult> {
  if (params.size !== undefined && params.size > MAX_FILE_BYTES) {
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

export type PickAndImportResult =
  | { canceled: true }
  | { canceled: false; note: Note; fileName: string; isLarge: boolean };

/**
 * Opens the system Document Picker for Markdown / HTML / text files and imports the selected file.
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
}
