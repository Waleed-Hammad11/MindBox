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

export type ClassifiedFileType =
  | { category: 'note'; format: 'markdown' | 'html'; extension: string }
  | { category: 'attachment'; fileKind: FileKind; extension: string; mimeType: string };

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
const PPT_EXTS = new Set(['.ppt', '.pptx', '.odp', '.pps', '.ppsx']);
const EXCEL_EXTS = new Set(['.xls', '.xlsx', '.ods', '.csv', '.tsv']);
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
  '.odp': 'application/vnd.oasis.opendocument.presentation',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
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

export function getFileExtension(name: string): string {
  const clean = name.split('?')[0].split('#')[0].trim();
  const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  const base = lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;
  const dotIdx = base.lastIndexOf('.');
  if (dotIdx <= 0) return '';
  return base.slice(dotIdx).toLowerCase();
}

export function sanitizeStoredFilename(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, '_');
  return cleaned.length > 0 ? cleaned.slice(-120) : 'file';
}

export function resolveMimeType(ext: string, providedMime?: string | null): string {
  const normalized = (providedMime ?? '').toLowerCase().split(';')[0].trim();
  if (normalized && normalized !== 'application/octet-stream') {
    return normalized;
  }
  return DEFAULT_MIME_BY_EXT[ext] ?? normalized ?? 'application/octet-stream';
}

/**
 * Classifies an imported/shared file into either an editable Note (Markdown/HTML)
 * or an attachment FolderFile (PDF, Image, Word, PowerPoint, Excel, Data, Other).
 */
export function classifyFile(
  fileName: string,
  mimeType?: string | null,
): ClassifiedFileType {
  const ext = getFileExtension(fileName);
  const mime = (mimeType ?? '').toLowerCase().split(';')[0].trim();

  if (HTML_EXTS.has(ext) || mime === 'text/html' || mime === 'application/xhtml+xml') {
    return { category: 'note', format: 'html', extension: ext || '.html' };
  }

  if (
    MARKDOWN_EXTS.has(ext) ||
    mime === 'text/markdown' ||
    mime === 'text/x-markdown' ||
    (mime === 'text/plain' && !ext)
  ) {
    return { category: 'note', format: 'markdown', extension: ext || '.md' };
  }

  if (PDF_EXTS.has(ext) || mime === 'application/pdf') {
    return {
      category: 'attachment',
      fileKind: 'pdf',
      extension: ext || '.pdf',
      mimeType: 'application/pdf',
    };
  }

  if (IMAGE_EXTS.has(ext) || mime.startsWith('image/')) {
    return {
      category: 'attachment',
      fileKind: 'image',
      extension: ext || '.png',
      mimeType: resolveMimeType(ext, mimeType),
    };
  }

  if (
    WORD_EXTS.has(ext) ||
    mime === 'application/msword' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime === 'application/vnd.oasis.opendocument.text'
  ) {
    return {
      category: 'attachment',
      fileKind: 'word',
      extension: ext || '.docx',
      mimeType: resolveMimeType(ext, mimeType),
    };
  }

  if (
    PPT_EXTS.has(ext) ||
    mime === 'application/vnd.ms-powerpoint' ||
    mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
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
    EXCEL_EXTS.has(ext) ||
    mime === 'application/vnd.ms-excel' ||
    mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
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

  if (DATA_EXTS.has(ext) || mime === 'application/json' || mime === 'application/xml') {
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
  const clean = fileName.split('?')[0].split('#')[0].trim();
  const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'));
  const base = lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;
  const dotIdx = base.lastIndexOf('.');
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

/**
 * Copies a picked or shared binary file into MindBox's permanent app storage
 * (Paths.document/mindbox-files on native, IndexedDB on Web).
 */
export async function persistAttachmentFile(
  params: PersistFileParams,
): Promise<PersistedFileInfo> {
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
    const localUri = await saveWebFileBlob(storageId, blob);
    return {
      localUri,
      sizeBytes: params.sizeBytes ?? blob.size,
      mimeType,
      extension: ext,
      fileKind,
    };
  }

  if (!params.sourceUri) {
    throw new Error('Missing file URI.');
  }

  const dir = getPersistentDirectory();
  const destName = `${storageId}_${safeBase}`;
  const destFile = new File(dir, destName);
  const srcFile = new File(params.sourceUri);
  await srcFile.copy(destFile);

  const resolvedSize = params.sizeBytes ?? destFile.size ?? 0;

  return {
    localUri: destFile.uri,
    sizeBytes: resolvedSize,
    mimeType,
    extension: ext,
    fileKind,
  };
}

/**
 * Deletes a stored attachment file from local device storage or Web IndexedDB.
 */
export async function deleteStoredFile(localUri: string): Promise<void> {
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
}

/**
 * Reads UTF-8 text from a stored text/CSV/JSON attachment file across Web & Native.
 */
export async function readStoredFileText(localUri: string): Promise<string> {
  if (Platform.OS === 'web' || isWebIdbUri(localUri)) {
    const blob = await getWebFileBlob(localUri);
    if (blob) {
      return blob.text();
    }
    if (typeof fetch === 'function' && !isWebIdbUri(localUri)) {
      const res = await fetch(localUri);
      return res.text();
    }
    throw new Error('Stored file could not be loaded.');
  }
  const file = new File(localUri);
  return file.text();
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
 * Shares a stored attachment file via the native share sheet (or downloads on Web).
 */
export async function shareStoredFile(file: FolderFile): Promise<void> {
  if (Platform.OS === 'web') {
    await openFileWithExternalApp(file);
    return;
  }
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(file.localUri, {
    mimeType: file.mimeType || undefined,
    dialogTitle: file.name,
  });
}
