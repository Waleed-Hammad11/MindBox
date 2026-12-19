import { NativeModules, Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { strFromU8, unzipSync } from 'fflate';
import type { MindBoxDB } from './db-interface';
import {
  classifyFile,
  cleanupTempCacheUri,
  DEFAULT_MAX_BINARY_PREVIEW_BYTES,
  deleteStoredFile,
  getFileExtension,
  getUtf8ByteLength,
  MAX_ATTACHMENT_FILE_BYTES,
  MAX_TEXT_FILE_BYTES,
  persistAttachmentFile,
  readStoredFileBytes,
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
const UUID_FILENAME_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_HASH_FILENAME_RE = /^[0-9a-f]{20,}$/i;
const NUMERIC_ID_STEM_RE = /^\d{6,}$/;
const OOXML_EXTENSIONS = new Set([
  '.pptx',
  '.pptm',
  '.ppsx',
  '.xlsx',
  '.xlsm',
  '.docx',
]);
const GENERIC_FILENAME_STEMS = new Set([
  '',
  'shared_file',
  'imported file',
  'imported note',
]);

export interface InspectedContentUriMetadata {
  fileName?: string | null;
  mimeType?: string | null;
  sizeBytes?: number | null;
}

interface NativeInspectContentModule {
  inspectContentUri?: (uri: string) => Promise<InspectedContentUriMetadata | null>;
}

export function isOpaqueUuidFilename(name: string | null | undefined): boolean {
  if (!name) return false;
  const clean = name.trim();
  if (!clean) return false;
  const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  const base = (lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean).trim();
  if (!base) return false;
  const dotIdx = base.lastIndexOf('.');
  const stem = dotIdx > 0 ? base.slice(0, dotIdx) : base;
  return (
    UUID_FILENAME_RE.test(stem) ||
    HEX_HASH_FILENAME_RE.test(stem) ||
    NUMERIC_ID_STEM_RE.test(stem)
  );
}

export async function inspectNativeContentUri(
  uri: string,
): Promise<InspectedContentUriMetadata | null> {
  if (Platform.OS !== 'android') return null;
  if (!uri.trim().toLowerCase().startsWith('content://')) return null;
  const nativeMod = (
    NativeModules as Record<string, NativeInspectContentModule | undefined>
  ).MindBoxShareIntent;
  if (!nativeMod || typeof nativeMod.inspectContentUri !== 'function') {
    return null;
  }
  try {
    return (await nativeMod.inspectContentUri(uri)) ?? null;
  } catch {
    return null;
  }
}

export function recoverReadableTitleFromContent(
  content: string,
  format: 'html' | 'markdown',
): string | null {
  if (!content) return null;
  if (format === 'html') {
    const match = content.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (!match) return null;
    const decoded = match[1]
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return decoded.length > 0 ? decoded : null;
  }

  const headingMatch = content.match(/^\s*#\s+(.+?)\s*#*$/m);
  if (!headingMatch) return null;
  const heading = headingMatch[1].replace(/\s+/g, ' ').trim();
  return heading.length > 0 ? heading : null;
}

function isGenericOrOpaqueFilename(fileName: string): boolean {
  if (isOpaqueUuidFilename(fileName)) return true;
  const clean = fileName.trim();
  const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  const base = (lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean).trim();
  const stem = stripFileExtension(base).trim().toLowerCase();
  return GENERIC_FILENAME_STEMS.has(stem);
}

function isGenericMimeType(mimeType?: string | null): boolean {
  const normalized = (mimeType ?? '').toLowerCase().split(';')[0].trim();
  return (
    !normalized ||
    normalized === 'application/octet-stream' ||
    normalized === '*/*'
  );
}

export interface SniffedFileSignature {
  extension: string;
  mimeType: string;
  coreTitle?: string | null;
}

function matchesPrefix(bytes: Uint8Array, prefix: number[], offset = 0): boolean {
  if (bytes.length < offset + prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (bytes[offset + i] !== prefix[i]) return false;
  }
  return true;
}

function bytesContainAsciiOrUtf16Le(bytes: Uint8Array, needle: string): boolean {
  let ascii = '';
  let stripped = '';
  const limit = Math.min(bytes.length, 65536);
  for (let i = 0; i < limit; i++) {
    const b = bytes[i];
    if (b >= 32 && b < 127) {
      const ch = String.fromCharCode(b);
      ascii += ch;
      stripped += ch;
    } else if (b !== 0) {
      ascii += ' ';
    }
  }
  return ascii.includes(needle) || stripped.includes(needle);
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractCoreTitleFromXml(xml: string): string | null {
  const match = xml.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i);
  if (!match) return null;
  const decoded = decodeXmlEntities(match[1]);
  return decoded.length > 0 ? decoded : null;
}

export function extractOoxmlCoreTitleFromBytes(bytes: Uint8Array): string | null {
  if (!matchesPrefix(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    return null;
  }
  try {
    const extracted = unzipSync(bytes, {
      filter: (entry) => entry.name === 'docProps/core.xml',
    });
    const core = extracted['docProps/core.xml'];
    if (!core) return null;
    return extractCoreTitleFromXml(strFromU8(core));
  } catch {
    return null;
  }
}

function looksLikeHtmlText(content: string): boolean {
  const trimmed = content.trimStart().slice(0, HTML_SNIFF_CHARS);
  const withoutFences = trimmed.replace(/```[\s\S]*?```/g, '');
  return (
    /^<!doctype\s+html\b/i.test(trimmed) ||
    /^<html[\s>]/i.test(trimmed) ||
    /^<(?:svg|style|script|head|body|main|header|footer|nav|article|section|div|table|ul|ol|pre|figure|details|h[1-6]|p|span)\b[^>]*>/i.test(
      trimmed,
    ) ||
    /<(head|body|table|article|section|div|main|header|footer|nav|figure|details|ul|ol|pre|svg|style|script|span|h[1-6]|p)\b[^>]*>[\s\S]*<\/\1>/i.test(
      withoutFences,
    )
  );
}

function tryDecodeUtf8Text(bytes: Uint8Array): string | null {
  const sample = bytes.subarray(0, Math.min(bytes.length, 32768));
  if (sample.length === 0) return null;
  for (let i = 0; i < sample.length; i++) {
    if (sample[i] === 0) return null;
  }
  try {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-8', { fatal: true }).decode(sample);
    }
    return strFromU8(sample);
  } catch {
    return null;
  }
}

function sniffZipSignature(
  bytes: Uint8Array,
  extractTitle: boolean,
): SniffedFileSignature {
  const entryNames = new Set<string>();
  let mimeContent: string | null = null;
  let coreTitle: string | null = null;

  try {
    const extracted = unzipSync(bytes, {
      filter: (entry) => {
        entryNames.add(entry.name);
        return (
          entry.name === 'mimetype' ||
          (extractTitle && entry.name === 'docProps/core.xml')
        );
      },
    });
    if (extracted['mimetype']) {
      mimeContent = strFromU8(extracted['mimetype']).trim();
    }
    if (extracted['docProps/core.xml']) {
      coreTitle = extractCoreTitleFromXml(strFromU8(extracted['docProps/core.xml']));
    }
  } catch {
    // Truncated or partial ZIP buffer; fall back to header entry name scan
  }

  if (
    entryNames.has('ppt/presentation.xml') ||
    Array.from(entryNames).some((n) => n.startsWith('ppt/')) ||
    bytesContainAsciiOrUtf16Le(bytes, 'ppt/presentation.xml')
  ) {
    return {
      extension: '.pptx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      coreTitle,
    };
  }
  if (
    entryNames.has('xl/workbook.xml') ||
    Array.from(entryNames).some((n) => n.startsWith('xl/')) ||
    bytesContainAsciiOrUtf16Le(bytes, 'xl/workbook.xml')
  ) {
    return {
      extension: '.xlsx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      coreTitle,
    };
  }
  if (
    entryNames.has('word/document.xml') ||
    Array.from(entryNames).some((n) => n.startsWith('word/')) ||
    bytesContainAsciiOrUtf16Le(bytes, 'word/document.xml')
  ) {
    return {
      extension: '.docx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      coreTitle,
    };
  }
  if (mimeContent === 'application/vnd.oasis.opendocument.presentation') {
    return { extension: '.odp', mimeType: mimeContent };
  }
  if (mimeContent === 'application/vnd.oasis.opendocument.spreadsheet') {
    return { extension: '.ods', mimeType: mimeContent };
  }
  if (mimeContent === 'application/vnd.oasis.opendocument.text') {
    return { extension: '.odt', mimeType: mimeContent };
  }
  return { extension: '.zip', mimeType: 'application/zip' };
}

export function sniffFileSignatureFromBytes(
  bytes: Uint8Array,
  options?: { extractCoreTitle?: boolean },
): SniffedFileSignature | null {
  if (!bytes || bytes.length === 0) return null;

  if (matchesPrefix(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return { extension: '.pdf', mimeType: 'application/pdf' };
  }
  if (matchesPrefix(bytes, [0x89, 0x50, 0x4e, 0x47])) {
    return { extension: '.png', mimeType: 'image/png' };
  }
  if (matchesPrefix(bytes, [0xff, 0xd8, 0xff])) {
    return { extension: '.jpg', mimeType: 'image/jpeg' };
  }
  if (matchesPrefix(bytes, [0x47, 0x49, 0x46, 0x38])) {
    return { extension: '.gif', mimeType: 'image/gif' };
  }
  if (
    matchesPrefix(bytes, [0x52, 0x49, 0x46, 0x46], 0) &&
    matchesPrefix(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return { extension: '.webp', mimeType: 'image/webp' };
  }
  if (matchesPrefix(bytes, [0xd0, 0xcf, 0x11, 0xe0])) {
    if (bytesContainAsciiOrUtf16Le(bytes, 'PowerPoint Document')) {
      return { extension: '.ppt', mimeType: 'application/vnd.ms-powerpoint' };
    }
    if (
      bytesContainAsciiOrUtf16Le(bytes, 'Workbook') ||
      bytesContainAsciiOrUtf16Le(bytes, 'Book')
    ) {
      return { extension: '.xls', mimeType: 'application/vnd.ms-excel' };
    }
    return { extension: '.doc', mimeType: 'application/msword' };
  }
  if (
    matchesPrefix(bytes, [0x50, 0x4b, 0x03, 0x04]) ||
    matchesPrefix(bytes, [0x50, 0x4b, 0x05, 0x06])
  ) {
    return sniffZipSignature(bytes, Boolean(options?.extractCoreTitle));
  }

  const text = tryDecodeUtf8Text(bytes);
  if (text && text.trim().length > 0) {
    if (looksLikeHtmlText(text)) {
      return { extension: '.html', mimeType: 'text/html' };
    }
    return { extension: '.md', mimeType: 'text/plain' };
  }

  return null;
}

async function readSniffBytesForUri(
  uri: string,
  webFile?: Blob,
  knownSize?: number,
  needFullZip?: boolean,
): Promise<Uint8Array | null> {
  try {
    if (webFile) {
      if (needFullZip && webFile.size <= DEFAULT_MAX_BINARY_PREVIEW_BYTES) {
        return new Uint8Array(await webFile.arrayBuffer());
      }
      const head = new Uint8Array(await webFile.slice(0, 4096).arrayBuffer());
      if (
        matchesPrefix(head, [0x50, 0x4b, 0x03, 0x04]) &&
        webFile.size <= DEFAULT_MAX_BINARY_PREVIEW_BYTES
      ) {
        return new Uint8Array(await webFile.arrayBuffer());
      }
      return head;
    }

    if (Platform.OS === 'web') {
      if (knownSize !== undefined && knownSize > DEFAULT_MAX_BINARY_PREVIEW_BYTES) {
        return null;
      }
      return await readStoredFileBytes(uri, DEFAULT_MAX_BINARY_PREVIEW_BYTES);
    }

    const file = new File(uri);
    const fileWithHandle = file as File & {
      open?: () => {
        readBytes: (length: number) => Promise<Uint8Array> | Uint8Array;
        close: () => void;
      };
      bytes?: () => Promise<Uint8Array>;
    };

    if (!needFullZip && typeof fileWithHandle.open === 'function') {
      const handle = fileWithHandle.open();
      let head: Uint8Array;
      try {
        head = await handle.readBytes(4096);
      } finally {
        handle.close();
      }
      if (
        matchesPrefix(head, [0x50, 0x4b, 0x03, 0x04]) &&
        (knownSize === undefined || knownSize <= DEFAULT_MAX_BINARY_PREVIEW_BYTES) &&
        typeof fileWithHandle.bytes === 'function'
      ) {
        return await fileWithHandle.bytes();
      }
      return head;
    }

    if (knownSize !== undefined && knownSize > DEFAULT_MAX_BINARY_PREVIEW_BYTES) {
      return null;
    }
    if (typeof fileWithHandle.bytes === 'function') {
      const bytes = await fileWithHandle.bytes();
      return bytes.byteLength <= DEFAULT_MAX_BINARY_PREVIEW_BYTES ? bytes : null;
    }
    return null;
  } catch {
    return null;
  }
}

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
    if (looksLikeHtmlText(content)) {
      return 'html';
    }
  }

  return 'markdown';
}

export function extractTitleFromFilename(fileName: string): string {
  const clean = fileName.trim();
  const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  let base = lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;

  const ext = getFileExtension(base);
  if (ext && ALL_SUPPORTED_TEXT_EXTENSIONS.has(ext)) {
    base = base.slice(0, -ext.length);
  }

  const trimmed = base.trim();
  return trimmed.length > 0 ? trimmed : 'Imported Note';
}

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
  const title = isGenericOrOpaqueFilename(fileName)
    ? recoverReadableTitleFromContent(normalizedContent, format) ||
      extractTitleFromFilename(fileName)
    : extractTitleFromFilename(fileName);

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

// markdown/html stay editable notes; binaries become attachments
export async function importAnyFileFromUri(
  db: MindBoxDB,
  params: ImportUriParams & { textContent?: string | null },
): Promise<ImportedItemResult> {
  let effectiveFileName = params.fileName;
  let effectiveMimeType = params.mimeType;

  const currentExt = getFileExtension(effectiveFileName);
  const needsMagicSniff = !currentExt && isGenericMimeType(effectiveMimeType);
  const needsOoxmlCoreTitle =
    isGenericOrOpaqueFilename(effectiveFileName) &&
    OOXML_EXTENSIONS.has(currentExt);

  if (
    (needsMagicSniff || needsOoxmlCoreTitle) &&
    (params.textContent === undefined || params.textContent === null)
  ) {
    const knownSize = getKnownUriByteSize(params.uri, params.size, params.webFile);
    const sniffBytes = await readSniffBytesForUri(
      params.uri,
      params.webFile,
      knownSize,
      needsOoxmlCoreTitle,
    );
    if (sniffBytes && sniffBytes.length > 0) {
      const sniffed = sniffFileSignatureFromBytes(sniffBytes, {
        extractCoreTitle: isGenericOrOpaqueFilename(effectiveFileName),
      });
      if (sniffed) {
        if (needsMagicSniff) {
          effectiveMimeType = sniffed.mimeType;
          if (!getFileExtension(effectiveFileName) && sniffed.extension) {
            effectiveFileName = `${effectiveFileName}${sniffed.extension}`;
          }
        }
        if (
          sniffed.coreTitle &&
          isGenericOrOpaqueFilename(effectiveFileName)
        ) {
          const extToKeep =
            getFileExtension(effectiveFileName) || sniffed.extension;
          effectiveFileName = `${sniffed.coreTitle}${extToKeep}`;
        }
      }
    }
  }

  const classified = classifyFile(effectiveFileName, effectiveMimeType);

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
      fileName: effectiveFileName,
      folderId: params.folderId,
      mimeType: effectiveMimeType,
      size: params.size,
    });
    return {
      kind: 'note',
      note: res.note,
      fileName: effectiveFileName,
      isLarge: res.isLarge,
    };
  }

  const preCopySize = getKnownUriByteSize(params.uri, params.size, params.webFile);
  if (preCopySize !== undefined && preCopySize > MAX_ATTACHMENT_BYTES) {
    throw new Error('File is too large to import (maximum 100 MB).');
  }

  const persisted = await persistAttachmentFile({
    sourceUri: params.uri,
    fileName: effectiveFileName,
    mimeType: effectiveMimeType,
    sizeBytes: params.size,
    webBlob: params.webFile,
  });

  try {
    if (persisted.sizeBytes > MAX_ATTACHMENT_BYTES) {
      throw new Error('File is too large to import (maximum 100 MB).');
    }

    const cleanName = stripFileExtension(effectiveFileName);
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
      fileName: effectiveFileName,
      isLarge: persisted.sizeBytes >= LARGE_ATTACHMENT_BYTES,
    };
  } catch (err) {
    await deleteStoredFile(persisted.localUri, persisted.fileKind);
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

async function resolvePickerAssetMetadata(
  asset: DocumentPicker.DocumentPickerAsset,
  fallbackName: string,
): Promise<{
  fileName: string;
  mimeType: string | undefined;
  size: number | undefined;
}> {
  let fileName = asset.name?.trim() || '';
  let mimeType = asset.mimeType;
  let size = asset.size;

  if (
    Platform.OS === 'android' &&
    (!fileName || isOpaqueUuidFilename(fileName) || isGenericMimeType(mimeType)) &&
    asset.uri.trim().toLowerCase().startsWith('content://')
  ) {
    const originalExt = getFileExtension(fileName);
    const inspected = await inspectNativeContentUri(asset.uri);
    if (inspected?.fileName?.trim()) {
      const candidate = inspected.fileName.trim();
      if (!fileName || !isOpaqueUuidFilename(candidate)) {
        fileName =
          originalExt && !getFileExtension(candidate)
            ? `${candidate}${originalExt}`
            : candidate;
      }
    }
    if (
      isGenericMimeType(mimeType) &&
      inspected?.mimeType &&
      !isGenericMimeType(inspected.mimeType)
    ) {
      mimeType = inspected.mimeType;
    }
    if (size === undefined && typeof inspected?.sizeBytes === 'number') {
      size = inspected.sizeBytes;
    }
  }

  return {
    fileName: fileName || fallbackName,
    mimeType,
    size,
  };
}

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
    let displayFileName = asset.name || 'File';
    try {
      const resolved = await resolvePickerAssetMetadata(asset, 'Imported File');
      displayFileName = resolved.fileName;
      const imported = await importAnyFileFromUri(db, {
        uri: asset.uri,
        fileName: resolved.fileName,
        folderId,
        mimeType: resolved.mimeType,
        size: resolved.size,
        webFile: asset.file,
      });
      items.push(imported);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to import file.';
      errors.push(`${displayFileName}: ${msg}`);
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
    const resolved = await resolvePickerAssetMetadata(asset, 'Imported Note');
    const imported = await importFileFromUri(db, {
      uri: asset.uri,
      fileName: resolved.fileName,
      folderId,
      mimeType: resolved.mimeType,
      size: resolved.size,
      webFile: asset.file,
    });

    return {
      canceled: false,
      note: imported.note,
      fileName: resolved.fileName || imported.note.title,
      isLarge: imported.isLarge,
    };
  } finally {
    cleanupTempCacheUri(asset.uri);
  }
}
