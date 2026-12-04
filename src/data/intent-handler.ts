import { NativeModules, Platform } from 'react-native';
import type { MindBoxDB } from './db-interface';
import { cleanupTempCacheUri, getFileExtension } from './file-storage';
import {
  importAnyFileFromUri,
  importFileContent,
  inspectNativeContentUri,
  isOpaqueUuidFilename,
  recoverReadableTitleFromContent,
  type ImportedItemResult,
  type InspectedContentUriMetadata,
} from './file-import';
import type { Note } from './types';

export {
  inspectNativeContentUri,
  isOpaqueUuidFilename,
  recoverReadableTitleFromContent,
  type InspectedContentUriMetadata,
};

export type ShareIntentAction = 'view' | 'send' | 'send_multiple';

export interface IncomingShareItem {
  uri?: string | null;
  cacheUri?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  content?: string | null;
  subject?: string | null;
  extraTitle?: string | null;
  clipLabel?: string | null;
  sizeBytes?: number | null;
  error?: string | null;
  action?: ShareIntentAction | null;
}

export interface IncomingSharePayload extends IncomingShareItem {
  action?: ShareIntentAction | null;
  items?: IncomingShareItem[] | null;
}

export interface ShareImportResult {
  items: ImportedItemResult[];
  partialErrors: string[];
}

interface NativeShareIntentModule {
  consumePendingShare?: () => Promise<IncomingSharePayload | null>;
}

const UUID_CACHE_PREFIX_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}_/i;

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
 * Extracts a best-effort filename from a file:// or content:// URI,
 * stripping leading `<uuid>_` cache prefixes if present.
 */
export function extractFileNameFromUri(uri: string): string {
  const withoutQuery = uri.split('?')[0].split('#')[0];
  const lastSlash = withoutQuery.lastIndexOf('/');
  const rawSegment = lastSlash >= 0 ? withoutQuery.slice(lastSlash + 1) : withoutQuery;
  try {
    const decoded = decodeURIComponent(rawSegment).trim();
    const stripped = decoded.replace(UUID_CACHE_PREFIX_RE, '').trim();
    return stripped || decoded || 'Imported File';
  } catch {
    const trimmed = rawSegment.trim();
    const stripped = trimmed.replace(UUID_CACHE_PREFIX_RE, '').trim();
    return stripped || trimmed || 'Imported File';
  }
}

/**
 * Normalizes single or multi-item native share payloads into an array of items.
 */
export function normalizeShareItems(
  payload: IncomingSharePayload | null | undefined,
): IncomingShareItem[] {
  if (!payload) return [];
  if (Array.isArray(payload.items) && payload.items.length > 0) {
    return payload.items;
  }
  if (
    payload.cacheUri ||
    payload.uri ||
    payload.content !== undefined ||
    payload.error
  ) {
    return [payload];
  }
  return [];
}

/**
 * Reads any pending share intent captured natively by Android MainActivity
 * (ACTION_SEND, ACTION_SEND_MULTIPLE, ACTION_VIEW).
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

function isGenericMimeType(mimeType?: string | null): boolean {
  const normalized = (mimeType ?? '').toLowerCase().split(';')[0].trim();
  return (
    !normalized ||
    normalized === 'application/octet-stream' ||
    normalized === '*/*'
  );
}

export function discardShareBatch(payload: IncomingSharePayload | null): void {
  for (const item of normalizeShareItems(payload)) {
    if (item.cacheUri) {
      cleanupTempCacheUri(item.cacheUri);
    }
  }
}

/**
 * Imports one or more shared/opened items (notes OR binary attachments) into target folder,
 * returning both succeeded items and any per-item partial errors.
 */
export async function handleIncomingShareBatchDetailed(
  db: MindBoxDB,
  payload: IncomingSharePayload,
  folderId: string | null = null,
): Promise<ShareImportResult> {
  if (payload.error) {
    discardShareBatch(payload);
    throw new Error(payload.error);
  }

  const rawItems = normalizeShareItems(payload);
  if (rawItems.length === 0) return { items: [], partialErrors: [] };

  const results: ImportedItemResult[] = [];
  const errors: string[] = [];
  const inspectedUriCache = new Map<
    string,
    Promise<InspectedContentUriMetadata | null>
  >();

  const inspectContentUriMemoized = (
    uri: string,
  ): Promise<InspectedContentUriMetadata | null> => {
    const existing = inspectedUriCache.get(uri);
    if (existing) return existing;
    const pending = inspectNativeContentUri(uri);
    inspectedUriCache.set(uri, pending);
    return pending;
  };

  for (const item of rawItems) {
    try {
      if (item.error) {
        errors.push(
          item.fileName ? `${item.fileName}: ${item.error}` : item.error,
        );
        continue;
      }

      if (
        item.content !== undefined &&
        item.content !== null &&
        !item.cacheUri &&
        !item.uri
      ) {
        if (!item.content.trim()) {
          throw new Error('File is empty.');
        }
        const fileName =
          item.fileName?.trim() || item.subject?.trim() || 'Shared Note';
        const res = await importFileContent(db, {
          content: item.content,
          fileName,
          folderId,
          mimeType: item.mimeType,
          size: item.sizeBytes ?? undefined,
        });
        results.push({
          kind: 'note',
          note: res.note,
          fileName,
          isLarge: res.isLarge,
        });
        continue;
      }

      const sourceUri = item.cacheUri || item.uri;
      if (sourceUri && (item.cacheUri || isFileShareUrl(sourceUri))) {
        let resolvedFileName = item.fileName?.trim() || '';
        let resolvedMimeType = item.mimeType;
        let resolvedSizeBytes = item.sizeBytes ?? undefined;

        const contentUri =
          item.uri && item.uri.trim().toLowerCase().startsWith('content://')
            ? item.uri
            : sourceUri.trim().toLowerCase().startsWith('content://')
              ? sourceUri
              : null;

        if (
          contentUri &&
          (!resolvedFileName ||
            isOpaqueUuidFilename(resolvedFileName) ||
            isGenericMimeType(resolvedMimeType))
        ) {
          const originalExt =
            getFileExtension(resolvedFileName) ||
            getFileExtension(extractFileNameFromUri(contentUri));
          const inspected = await inspectContentUriMemoized(contentUri);
          if (inspected?.fileName?.trim()) {
            const candidate = inspected.fileName.trim();
            if (!resolvedFileName || !isOpaqueUuidFilename(candidate)) {
              resolvedFileName =
                originalExt && !getFileExtension(candidate)
                  ? `${candidate}${originalExt}`
                  : candidate;
            }
          }
          if (
            isGenericMimeType(resolvedMimeType) &&
            inspected?.mimeType &&
            !isGenericMimeType(inspected.mimeType)
          ) {
            resolvedMimeType = inspected.mimeType;
          }
          if (
            resolvedSizeBytes === undefined &&
            typeof inspected?.sizeBytes === 'number'
          ) {
            resolvedSizeBytes = inspected.sizeBytes;
          }
        }

        const fileName = resolvedFileName || extractFileNameFromUri(sourceUri);
        // If native already materialized the stream to cacheUri, prefer cacheUri as the source of truth.
        const normalizedTextContent = item.cacheUri
          ? undefined
          : typeof item.content === 'string' && item.content.length > 0
            ? item.content
            : undefined;
        const imported = await importAnyFileFromUri(db, {
          uri: sourceUri,
          fileName,
          folderId,
          mimeType: resolvedMimeType,
          size: resolvedSizeBytes,
          textContent: normalizedTextContent,
        });
        results.push(imported);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to import file.';
      errors.push(`${item.fileName || 'File'}: ${msg}`);
    } finally {
      if (item.cacheUri) {
        cleanupTempCacheUri(item.cacheUri);
      }
    }
  }

  if (results.length === 0 && errors.length > 0) {
    throw new Error(errors.join('\n'));
  }

  return { items: results, partialErrors: errors };
}

/**
 * Imports one or more shared/opened items (notes OR binary attachments) into target folder.
 */
export async function handleIncomingShareBatch(
  db: MindBoxDB,
  payload: IncomingSharePayload,
  folderId: string | null = null,
  onPartialErrors?: (errors: string[]) => void,
): Promise<ImportedItemResult[]> {
  const { items, partialErrors } = await handleIncomingShareBatchDetailed(
    db,
    payload,
    folderId,
  );
  if (partialErrors.length > 0 && onPartialErrors) {
    onPartialErrors(partialErrors);
  }
  return items;
}

/**
 * Convenience single-note/single-item handler (backwards compatible with existing tests).
 */
export async function handleIncomingSharePayload(
  db: MindBoxDB,
  payload: IncomingSharePayload,
  folderId: string | null = null,
): Promise<Note | null> {
  const results = await handleIncomingShareBatch(db, payload, folderId);
  const firstNote = results.find((r) => r.kind === 'note');
  return firstNote && firstNote.kind === 'note' ? firstNote.note : null;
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
  return handleIncomingSharePayload(db, { uri: url, action: 'view' }, folderId);
}
