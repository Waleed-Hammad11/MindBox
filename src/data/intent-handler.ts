import { NativeModules, Platform } from 'react-native';
import type { MindBoxDB } from './db-interface';
import { importFileContent, importFileFromUri } from './file-import';
import type { Note } from './types';

export interface IncomingSharePayload {
  uri?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  content?: string | null;
  subject?: string | null;
  error?: string | null;
}

interface NativeShareIntentModule {
  consumePendingShare?: () => Promise<IncomingSharePayload | null>;
}

/**
 * Returns true if the incoming URL points to a shared or opened local/content file
 * rather than an internal app deep link (e.g. mindbox://).
 */
export function isFileShareUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim().toLowerCase();
  return trimmed.startsWith('content://') || trimmed.startsWith('file://');
}

/**
 * Extracts a best-effort filename from a file:// or content:// URI.
 */
export function extractFileNameFromUri(uri: string): string {
  const withoutQuery = uri.split('?')[0].split('#')[0];
  const lastSlash = withoutQuery.lastIndexOf('/');
  const rawSegment = lastSlash >= 0 ? withoutQuery.slice(lastSlash + 1) : withoutQuery;
  try {
    const decoded = decodeURIComponent(rawSegment).trim();
    return decoded || 'Imported Note';
  } catch {
    return rawSegment.trim() || 'Imported Note';
  }
}

/**
 * Reads any pending share intent captured natively by Android MainActivity (ACTION_SEND / ACTION_VIEW).
 */
export async function consumeNativePendingShare(): Promise<IncomingSharePayload | null> {
  if (Platform.OS !== 'android') return null;
  const nativeMod = (NativeModules as Record<string, NativeShareIntentModule | undefined>)
    .MindBoxShareIntent;
  if (!nativeMod || typeof nativeMod.consumePendingShare !== 'function') {
    return null;
  }
  return nativeMod.consumePendingShare();
}

/**
 * Imports a shared file or shared text payload into MindBox and returns the created Note.
 */
export async function handleIncomingSharePayload(
  db: MindBoxDB,
  payload: IncomingSharePayload,
  folderId: string | null = null,
): Promise<Note | null> {
  if (payload.error) {
    throw new Error(payload.error);
  }

  if (payload.content !== undefined && payload.content !== null) {
    if (!payload.content.trim()) {
      throw new Error('File is empty.');
    }
    const fallbackName = payload.subject?.trim() || 'Shared Note';
    const fileName = payload.fileName?.trim() || fallbackName;
    const { note } = await importFileContent(db, {
      content: payload.content,
      fileName,
      folderId,
      mimeType: payload.mimeType,
    });
    return note;
  }

  if (payload.uri && isFileShareUrl(payload.uri)) {
    const fileName = payload.fileName?.trim() || extractFileNameFromUri(payload.uri);
    const { note } = await importFileFromUri(db, {
      uri: payload.uri,
      fileName,
      folderId,
      mimeType: payload.mimeType,
    });
    return note;
  }

  return null;
}

/**
 * Imports a file from a deep-link / Linking URL (content:// or file://) into MindBox.
 */
export async function handleIncomingUrl(
  db: MindBoxDB,
  url: string,
  folderId: string | null = null,
): Promise<Note | null> {
  if (!isFileShareUrl(url)) return null;
  return handleIncomingSharePayload(db, { uri: url }, folderId);
}
