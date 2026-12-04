import { Linking, NativeModules, Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { zipSync, strToU8 } from 'fflate';
import type { MindBoxDB } from './db-interface';
import type { Folder, FolderFile, Highlight } from './types';
import { getWebFileBlob, isWebIdbUri } from './web-file-storage';

export type ShareAppId =
  | 'whatsapp'
  | 'whatsapp_business'
  | 'telegram'
  | 'telegram_web'
  | 'telegram_x'
  | 'gmail'
  | 'discord'
  | 'system';

export interface ShareTarget {
  id: string;
  label: string;
  packageName?: string;
  icon: 'message-circle' | 'send' | 'mail' | 'share-2';
  accentColor: string;
}

export interface ShareOutcome {
  status: 'shared' | 'opened' | 'downloaded' | 'copied' | 'dismissed';
}

interface NativeInstalledTarget {
  id?: string;
  packageName?: string;
  label?: string;
}

interface NativeShareBridge {
  getInstalledShareTargets?: () => Promise<NativeInstalledTarget[]>;
  shareTextToApp?: (
    text: string,
    subject: string | null,
    packageName: string | null,
    dialogTitle: string | null,
  ) => Promise<boolean>;
  shareFileToApp?: (
    localUri: string,
    mimeType: string | null,
    caption: string | null,
    dialogTitle: string | null,
    packageName: string | null,
  ) => Promise<boolean>;
}

const TARGET_VISUALS: Record<
  string,
  { icon: ShareTarget['icon']; accentColor: string }
> = {
  whatsapp: { icon: 'message-circle', accentColor: '#25D366' },
  whatsapp_business: { icon: 'message-circle', accentColor: '#128C7E' },
  telegram: { icon: 'send', accentColor: '#229ED9' },
  telegram_web: { icon: 'send', accentColor: '#229ED9' },
  telegram_x: { icon: 'send', accentColor: '#1D7DB8' },
  gmail: { icon: 'mail', accentColor: '#EA4335' },
  discord: { icon: 'message-circle', accentColor: '#5865F2' },
  system: { icon: 'share-2', accentColor: '#8B949E' },
};

export const OUTGOING_SHARE_CACHE_DIR = 'mindbox-share-out';
export const MAX_FOLDER_ZIP_BYTES = 50 * 1024 * 1024;
const MAX_WEB_URL_TEXT_LEN = 1800;

let shareInFlight = false;

function getNativeShareBridge(): NativeShareBridge | undefined {
  return (NativeModules as Record<string, NativeShareBridge | undefined>)
    .MindBoxShareIntent;
}

async function withShareMutex<T>(fn: () => Promise<T>): Promise<T> {
  if (shareInFlight) {
    throw new Error('A share dialog is already open.');
  }
  shareInFlight = true;
  try {
    return await fn();
  } finally {
    shareInFlight = false;
  }
}

/**
 * Sanitizes an outgoing filename cleanly without stripping RTL/Unicode characters.
 */
export function sanitizeOutgoingFilename(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F#%]/g, '_')
    .replace(/\s+/g, ' ')
    .slice(0, 120)
    .trim();
  return cleaned.length > 0 ? cleaned : 'shared_file';
}

function getOutgoingCacheDir(): Directory {
  const dir = new Directory(Paths.cache, OUTGOING_SHARE_CACHE_DIR);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

function resolveUniqueStageFilename(desiredFilename: string): string {
  const safe = sanitizeOutgoingFilename(desiredFilename);
  const dir = getOutgoingCacheDir();
  const candidate = new File(dir, safe);
  if (!candidate.exists) {
    return safe;
  }
  // Overwrite if identical name inside mindbox-share-out; safe because we hold the staging file
  try {
    candidate.delete();
  } catch {
    const dot = safe.lastIndexOf('.');
    const base = dot > 0 ? safe.slice(0, dot) : safe;
    const ext = dot > 0 ? safe.slice(dot) : '';
    return `${base}_${Date.now()}${ext}`;
  }
  return safe;
}

/**
 * Stages a native local file inside `cache/mindbox-share-out/<desiredFilename>`
 * so external apps (WhatsApp, Telegram, Gmail) display the exact clean filename.
 */
export async function stageShareFileInCache(
  sourceUri: string,
  desiredFilename: string,
): Promise<string> {
  const srcFile = new File(sourceUri);
  if (!srcFile.exists) {
    throw new Error('File is no longer available on device.');
  }
  const stagedName = resolveUniqueStageFilename(desiredFilename);
  const destFile = new File(getOutgoingCacheDir(), stagedName);
  await srcFile.copy(destFile);
  return destFile.uri;
}

/**
 * Stages UTF-8 text or binary bytes inside `cache/mindbox-share-out/<desiredFilename>`.
 */
export async function writeStagedShareFile(
  desiredFilename: string,
  content: string | Uint8Array,
): Promise<string> {
  const stagedName = resolveUniqueStageFilename(desiredFilename);
  const file = new File(getOutgoingCacheDir(), stagedName);
  file.create({ overwrite: true });
  await file.write(content);
  return file.uri;
}

/**
 * Converts HTML into clean readable message text suitable for chat apps.
 */
export function htmlToReadableText(title: string, html: string): string {
  const withoutHead = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1>/gi, '');

  const withBreaks = withoutHead
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|header|footer|h[1-6]|tr|blockquote|pre)>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<\/li>/gi, '');

  const stripped = withBreaks
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const cleanTitle = title.trim();
  if (!cleanTitle) return stripped;
  if (!stripped) return cleanTitle;
  const firstLine = stripped.split('\n')[0]?.trim().toLowerCase() ?? '';
  if (firstLine === cleanTitle.toLowerCase()) {
    return stripped;
  }
  return `${cleanTitle}\n\n${stripped}`;
}

/**
 * Queries installed quick-share apps (WhatsApp, Telegram, Gmail, Discord) + System Share Sheet.
 */
export async function getQuickShareTargets(): Promise<ShareTarget[]> {
  if (Platform.OS === 'android') {
    const bridge = getNativeShareBridge();
    const targets: ShareTarget[] = [];
    if (bridge && typeof bridge.getInstalledShareTargets === 'function') {
      try {
        const installed = await bridge.getInstalledShareTargets();
        for (const item of installed) {
          if (!item?.id || !item.label) continue;
          const visual = TARGET_VISUALS[item.id] ?? TARGET_VISUALS.system;
          targets.push({
            id: item.id,
            label: item.label,
            packageName: item.packageName,
            icon: visual.icon,
            accentColor: visual.accentColor,
          });
        }
      } catch {
        // Fallback to standard System Share Sheet below
      }
    }
    targets.push({
      id: 'system',
      label: 'More Apps',
      icon: 'share-2',
      accentColor: TARGET_VISUALS.system.accentColor,
    });
    return targets;
  }

  if (Platform.OS === 'ios') {
    const targets: ShareTarget[] = [];
    const checks: { id: string; label: string; scheme: string }[] = [
      { id: 'whatsapp', label: 'WhatsApp', scheme: 'whatsapp://send?text=test' },
      { id: 'telegram', label: 'Telegram', scheme: 'tg://msg?text=test' },
    ];
    for (const candidate of checks) {
      try {
        if (await Linking.canOpenURL(candidate.scheme)) {
          const visual = TARGET_VISUALS[candidate.id] ?? TARGET_VISUALS.system;
          targets.push({
            id: candidate.id,
            label: candidate.label,
            icon: visual.icon,
            accentColor: visual.accentColor,
          });
        }
      } catch {
        // Ignore URL scheme check failures
      }
    }
    targets.push({
      id: 'system',
      label: 'More Apps',
      icon: 'share-2',
      accentColor: TARGET_VISUALS.system.accentColor,
    });
    return targets;
  }

  // Web platform: offer WhatsApp Web, Telegram Web, and native Web Share API when supported
  const webTargets: ShareTarget[] = [
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      icon: TARGET_VISUALS.whatsapp.icon,
      accentColor: TARGET_VISUALS.whatsapp.accentColor,
    },
    {
      id: 'telegram',
      label: 'Telegram',
      icon: TARGET_VISUALS.telegram.icon,
      accentColor: TARGET_VISUALS.telegram.accentColor,
    },
  ];
  if (
    typeof navigator !== 'undefined' &&
    typeof (navigator as { share?: unknown }).share === 'function'
  ) {
    webTargets.push({
      id: 'system',
      label: 'More Apps',
      icon: 'share-2',
      accentColor: TARGET_VISUALS.system.accentColor,
    });
  }
  return webTargets;
}

function isWebAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

function triggerWebDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Shares plain/formatted text directly to WhatsApp, Telegram, or the system share sheet.
 */
export async function shareTextToTarget(params: {
  title?: string;
  text: string;
  target?: ShareTarget | null;
}): Promise<ShareOutcome> {
  const { title, text, target } = params;
  return withShareMutex(async () => {
    const cleanText = text.trim();
    if (!cleanText) {
      throw new Error('Nothing to share.');
    }

    if (Platform.OS === 'android') {
      const bridge = getNativeShareBridge();
      if (target?.packageName && bridge?.shareTextToApp) {
        await bridge.shareTextToApp(
          cleanText,
          title ?? null,
          target.packageName,
          title ?? 'Share',
        );
        return { status: 'shared' };
      }
      const res = await Share.share(
        { message: cleanText, title: title ?? undefined },
        { dialogTitle: title ?? 'Share' },
      );
      return {
        status: res.action === Share.dismissedAction ? 'dismissed' : 'shared',
      };
    }

    if (Platform.OS === 'ios') {
      if (
        (target?.id === 'whatsapp' || target?.id === 'telegram') &&
        cleanText.length <= MAX_WEB_URL_TEXT_LEN
      ) {
        const schemeUrl =
          target.id === 'whatsapp'
            ? `whatsapp://send?text=${encodeURIComponent(cleanText)}`
            : `tg://msg?text=${encodeURIComponent(cleanText)}`;
        try {
          if (await Linking.canOpenURL(schemeUrl)) {
            await Linking.openURL(schemeUrl);
            return { status: 'opened' };
          }
        } catch {
          // Fall through to system share sheet
        }
      }
      const res = await Share.share({
        message: cleanText,
        title: title ?? undefined,
      });
      return {
        status: res.action === Share.dismissedAction ? 'dismissed' : 'shared',
      };
    }

    // Web platform
    if (
      (target?.id === 'whatsapp' || target?.id === 'telegram') &&
      typeof window !== 'undefined' &&
      cleanText.length <= MAX_WEB_URL_TEXT_LEN
    ) {
      const webUrl =
        target.id === 'whatsapp'
          ? `https://wa.me/?text=${encodeURIComponent(cleanText)}`
          : `https://t.me/share/url?text=${encodeURIComponent(cleanText)}`;
      const popup = window.open(webUrl, '_blank', 'noopener,noreferrer');
      if (popup) {
        return { status: 'opened' };
      }
    }

    const nav =
      typeof navigator !== 'undefined'
        ? (navigator as {
            share?: (data: { title?: string; text?: string }) => Promise<void>;
          })
        : undefined;

    if (nav && typeof nav.share === 'function') {
      try {
        await nav.share({ title, text: cleanText });
        return { status: 'shared' };
      } catch (err) {
        if (isWebAbortError(err)) {
          return { status: 'dismissed' };
        }
        // Fallback to clipboard below
      }
    }

    const ok = await Clipboard.setStringAsync(cleanText);
    if (!ok) {
      throw new Error('Unable to copy or share text on this browser.');
    }
    return { status: 'copied' };
  });
}

/**
 * Shares a file attachment (local URI or Web Blob) to WhatsApp, Telegram, or the system chooser.
 */
export async function shareFileToTarget(params: {
  localUri?: string;
  filename: string;
  mimeType: string;
  uti?: string;
  caption?: string;
  textContent?: string;
  binaryContent?: Uint8Array;
  webBlob?: Blob;
  target?: ShareTarget | null;
}): Promise<ShareOutcome> {
  const {
    localUri,
    filename,
    mimeType,
    uti,
    caption,
    textContent,
    binaryContent,
    webBlob,
    target,
  } = params;

  return withShareMutex(async () => {
    const cleanFilename = sanitizeOutgoingFilename(filename);

    if (Platform.OS === 'web') {
      let blob: Blob | null = webBlob ?? null;
      if (!blob && localUri && isWebIdbUri(localUri)) {
        blob = await getWebFileBlob(localUri);
      }
      if (!blob && binaryContent) {
        const buffer = new ArrayBuffer(binaryContent.byteLength);
        new Uint8Array(buffer).set(binaryContent);
        blob = new Blob([buffer], { type: mimeType });
      }
      if (!blob && textContent !== undefined) {
        blob = new Blob([textContent], { type: `${mimeType};charset=utf-8` });
      }
      if (!blob && localUri) {
        const resp = await fetch(localUri);
        if (resp.ok) blob = await resp.blob();
      }
      if (!blob) {
        throw new Error('File data not found.');
      }

      const nav =
        typeof navigator !== 'undefined'
          ? (navigator as {
              share?: (data: {
                title?: string;
                text?: string;
                files?: globalThis.File[];
              }) => Promise<void>;
              canShare?: (data: { files?: globalThis.File[] }) => boolean;
            })
          : undefined;

      if (
        nav &&
        typeof nav.share === 'function' &&
        typeof globalThis.File !== 'undefined'
      ) {
        try {
          const shareFileObj = new globalThis.File([blob], cleanFilename, {
            type: mimeType || blob.type || 'application/octet-stream',
          });
          const canShareFiles =
            typeof nav.canShare !== 'function' ||
            nav.canShare({ files: [shareFileObj] });
          if (canShareFiles) {
            await nav.share({
              title: cleanFilename,
              ...(caption ? { text: caption } : {}),
              files: [shareFileObj],
            });
            return { status: 'shared' };
          }
        } catch (err) {
          if (isWebAbortError(err)) {
            return { status: 'dismissed' };
          }
          // Fall through to clean download
        }
      }

      triggerWebDownload(blob, cleanFilename);
      return { status: 'downloaded' };
    }

    // Native (Android & iOS)
    let stagedUri: string;
    if (binaryContent !== undefined) {
      stagedUri = await writeStagedShareFile(cleanFilename, binaryContent);
    } else if (textContent !== undefined) {
      stagedUri = await writeStagedShareFile(cleanFilename, textContent);
    } else if (localUri) {
      stagedUri = await stageShareFileInCache(localUri, cleanFilename);
    } else {
      throw new Error('Missing file payload to share.');
    }

    if (Platform.OS === 'android') {
      const bridge = getNativeShareBridge();
      if (bridge?.shareFileToApp) {
        await bridge.shareFileToApp(
          stagedUri,
          mimeType,
          caption ?? null,
          cleanFilename,
          target?.packageName ?? null,
        );
        return { status: 'shared' };
      }
    }

    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      throw new Error('Sharing is not available on this device.');
    }
    await Sharing.shareAsync(stagedUri, {
      mimeType,
      dialogTitle: cleanFilename,
      ...(uti ? { UTI: uti } : {}),
    });
    return { status: 'shared' };
  });
}

export interface FolderZipBuildResult {
  filename: string;
  zipBytes: Uint8Array;
  noteCount: number;
  fileCount: number;
  skippedLargeFiles: number;
}

function uniqueZipPath(used: Set<string>, desiredPath: string): string {
  if (!used.has(desiredPath)) {
    used.add(desiredPath);
    return desiredPath;
  }
  const slash = desiredPath.lastIndexOf('/');
  const dir = slash >= 0 ? desiredPath.slice(0, slash + 1) : '';
  const name = slash >= 0 ? desiredPath.slice(slash + 1) : desiredPath;
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  let counter = 2;
  while (used.has(`${dir}${base} (${counter})${ext}`)) {
    counter++;
  }
  const finalPath = `${dir}${base} (${counter})${ext}`;
  used.add(finalPath);
  return finalPath;
}

async function readBinaryPayloadForZip(file: FolderFile): Promise<Uint8Array | null> {
  if (Platform.OS === 'web' || isWebIdbUri(file.localUri)) {
    const blob = await getWebFileBlob(file.localUri);
    if (!blob) return null;
    if (typeof blob.arrayBuffer === 'function') {
      return new Uint8Array(await blob.arrayBuffer());
    }
    return new Uint8Array(await new Response(blob).arrayBuffer());
  }
  const nativeFile = new File(file.localUri);
  if (!nativeFile.exists) return null;
  if (typeof (nativeFile as { bytes?: () => Promise<Uint8Array> }).bytes === 'function') {
    return (nativeFile as { bytes: () => Promise<Uint8Array> }).bytes();
  }
  const resp = await fetch(file.localUri);
  return new Uint8Array(await resp.arrayBuffer());
}

/**
 * Packages a folder (and all nested subfolders, notes, and stored attachments up to 50 MB)
 * into an archive ready for sharing to WhatsApp, Telegram, or Drive.
 */
export async function buildFolderShareZip(
  db: MindBoxDB,
  folder: Folder,
  readFileBytesFn: (file: FolderFile) => Promise<Uint8Array | null> = readBinaryPayloadForZip,
): Promise<FolderZipBuildResult> {
  const subfolderIds = await db.getSubfolderIds(folder.id);
  const allIds = [folder.id, ...subfolderIds];

  const folderMap = new Map<string, Folder>();
  folderMap.set(folder.id, folder);
  const allFolders = await db.getAllFolders();
  for (const f of allFolders) {
    if (!folderMap.has(f.id)) folderMap.set(f.id, f);
  }

  const getRelativePrefix = (targetFolderId: string | null): string => {
    if (!targetFolderId || targetFolderId === folder.id) return '';
    const segments: string[] = [];
    const seen = new Set<string>();
    let cur: string | null = targetFolderId;
    while (cur && cur !== folder.id && !seen.has(cur)) {
      seen.add(cur);
      const node = folderMap.get(cur);
      if (!node) break;
      segments.unshift(sanitizeOutgoingFilename(node.name));
      cur = node.parentId;
    }
    return segments.length > 0 ? `${segments.join('/')}/` : '';
  };

  const entries: Record<string, Uint8Array> = {};
  const usedPaths = new Set<string>();
  let totalBytes = 0;
  let noteCount = 0;
  let fileCount = 0;
  let skippedLargeFiles = 0;

  for (const fid of allIds) {
    const prefix = getRelativePrefix(fid);
    const notes = await db.getNotes(fid);
    for (const note of notes) {
      const ext = note.format === 'html' ? '.html' : '.md';
      const entryPath = uniqueZipPath(
        usedPaths,
        `${prefix}${sanitizeOutgoingFilename(note.title || 'Note')}${ext}`,
      );
      const data = strToU8(note.content || '');
      if (totalBytes + data.byteLength > MAX_FOLDER_ZIP_BYTES) {
        skippedLargeFiles++;
        continue;
      }
      totalBytes += data.byteLength;
      entries[entryPath] = data;
      noteCount++;
    }

    const files = await db.getFiles(fid);
    for (const file of files) {
      const ext = file.extension || '';
      const displayName =
        ext && !file.name.toLowerCase().endsWith(ext.toLowerCase())
          ? `${file.name}${ext}`
          : file.name;
      const entryPath = uniqueZipPath(
        usedPaths,
        `${prefix}${sanitizeOutgoingFilename(displayName)}`,
      );
      if (file.sizeBytes > MAX_FOLDER_ZIP_BYTES || totalBytes + file.sizeBytes > MAX_FOLDER_ZIP_BYTES) {
        skippedLargeFiles++;
        continue;
      }
      const data = await readFileBytesFn(file);
      if (!data) continue;
      if (totalBytes + data.byteLength > MAX_FOLDER_ZIP_BYTES) {
        skippedLargeFiles++;
        continue;
      }
      totalBytes += data.byteLength;
      entries[entryPath] = data;
      fileCount++;
    }
  }

  if (noteCount === 0 && fileCount === 0) {
    throw new Error(
      skippedLargeFiles > 0
        ? 'Folder files exceed the 50 MB ZIP share limit.'
        : 'This folder has no notes or files to share.',
    );
  }

  const zipBytes = zipSync(entries, { level: 6 });
  return {
    filename: `${sanitizeOutgoingFilename(folder.name)}.zip`,
    zipBytes,
    noteCount,
    fileCount,
    skippedLargeFiles,
  };
}

/**
 * Exports a folder archive `.zip` and opens WhatsApp, Telegram, or the system share sheet.
 */
export async function shareFolderAsZip(
  db: MindBoxDB,
  folder: Folder,
  target?: ShareTarget | null,
): Promise<ShareOutcome> {
  const built = await buildFolderShareZip(db, folder);
  return shareFileToTarget({
    filename: built.filename,
    mimeType: 'application/zip',
    uti: 'public.zip-archive',
    binaryContent: built.zipBytes,
    target,
  });
}

/**
 * Formats a highlight quote (plus optional comment & source note title) for message sharing.
 */
export function buildQuoteShareText(
  exact: string,
  comment?: string | null,
  noteTitle?: string | null,
): string {
  const cleanQuote = exact.trim();
  const cleanComment = comment?.trim() ?? '';
  const cleanTitle = noteTitle?.trim() ?? '';
  const parts: string[] = [];
  if (cleanQuote) {
    parts.push(`"${cleanQuote}"`);
  }
  if (cleanComment) {
    parts.push(`Note: ${cleanComment}`);
  }
  if (cleanTitle) {
    parts.push(`— ${cleanTitle}`);
  }
  return parts.join('\n\n');
}

export function buildAllHighlightsShareText(
  noteTitle: string,
  highlights: Highlight[],
): string {
  if (highlights.length === 0) {
    return noteTitle ? `${noteTitle}\n\nNo highlights yet.` : 'No highlights yet.';
  }
  const lines = [noteTitle ? `${noteTitle} — Highlights` : 'Highlights', ''];
  highlights.forEach((h, i) => {
    lines.push(`${i + 1}. "${h.exact}"`);
    if (h.comment && h.comment.trim()) {
      lines.push(`   Note: ${h.comment.trim().replace(/\n+/g, ' ')}`);
    }
  });
  return lines.join('\n');
}
