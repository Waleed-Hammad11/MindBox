import { Linking, NativeModules, Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { File } from 'expo-file-system';
import { unzipSync, strFromU8 } from 'fflate';
import { FakeDB } from '../fake-db';
import {
  buildAllHighlightsShareText,
  buildFolderShareZip,
  buildQuoteShareText,
  getQuickShareTargets,
  htmlToReadableText,
  MAX_FOLDER_ZIP_BYTES,
  sanitizeOutgoingFilename,
  shareFileToTarget,
  shareTextToTarget,
} from '../share-outgoing';

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn().mockResolvedValue(true),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(true),
  shareAsync: jest.fn().mockResolvedValue(undefined),
}));

const mockFileCopy = jest.fn().mockResolvedValue(undefined);
const mockFileWrite = jest.fn().mockResolvedValue(undefined);
const mockFileCreate = jest.fn();
const mockFileDelete = jest.fn();
let mockSrcExists = true;

jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///mock-cache', document: 'file:///mock-docs' },
  Directory: jest.fn().mockImplementation((...args: unknown[]) => ({
    uri: `file:///mock-cache/${String(args[1] ?? 'dir')}`,
    exists: true,
    create: jest.fn(),
  })),
  File: jest.fn().mockImplementation((...args: unknown[]) => {
    const uri =
      typeof args[0] === 'string'
        ? args[0]
        : `file:///mock-cache/mindbox-share-out/${String(args[1] ?? 'file')}`;
    return {
      uri,
      exists: uri.includes('mindbox-share-out') ? false : mockSrcExists,
      copy: mockFileCopy,
      create: mockFileCreate,
      write: mockFileWrite,
      delete: mockFileDelete,
    };
  }),
}));

describe('Outgoing Share service (WhatsApp, Telegram, OS Share & Folder ZIP)', () => {
  const originalOs = Platform.OS;
  const nativeRecord = NativeModules as Record<string, unknown>;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSrcExists = true;
    delete nativeRecord.MindBoxShareIntent;
  });

  afterEach(() => {
    Platform.OS = originalOs;
  });

  it('sanitizes filenames while preserving Unicode and stripping unsafe characters', () => {
    expect(sanitizeOutgoingFilename('Lecture #1: Intro?')).toBe('Lecture _1_ Intro_');
    expect(sanitizeOutgoingFilename('ملخص محاضرة 1')).toBe('ملخص محاضرة 1');
    expect(sanitizeOutgoingFilename('   ')).toBe('shared_file');
  });

  it('extracts clean readable message text from HTML notes', () => {
    const html = `
      <!DOCTYPE html>
      <html>
        <head><style>body { color: red; }</style><script>alert(1)</script></head>
        <body>
          <h1>Algorithms</h1>
          <p>First item &amp; &quot;notes&quot;</p>
          <ul><li>Binary search</li><li>Merge sort</li></ul>
        </body>
      </html>
    `;
    const readable = htmlToReadableText('Algorithms', html);
    expect(readable).toContain('Algorithms');
    expect(readable).toContain('First item & "notes"');
    expect(readable).toContain('• Binary search');
    expect(readable).not.toContain('alert(1)');
    expect(readable).not.toContain('color: red');
  });

  it('queries installed Android share apps and appends More Apps fallback', async () => {
    Platform.OS = 'android';
    nativeRecord.MindBoxShareIntent = {
      getInstalledShareTargets: jest.fn().mockResolvedValue([
        { id: 'whatsapp', packageName: 'com.whatsapp', label: 'WhatsApp' },
        { id: 'telegram', packageName: 'org.telegram.messenger', label: 'Telegram' },
      ]),
    };

    const targets = await getQuickShareTargets();
    expect(targets.map((t) => t.id)).toEqual(['whatsapp', 'telegram', 'system']);
    expect(targets[0].packageName).toBe('com.whatsapp');
  });

  it('checks WhatsApp/Telegram URL schemes on iOS cleanly', async () => {
    Platform.OS = 'ios';
    const canOpenSpy = jest
      .spyOn(Linking, 'canOpenURL')
      .mockImplementation(async (url) => url.startsWith('whatsapp://'));

    const targets = await getQuickShareTargets();
    expect(targets.map((t) => t.id)).toEqual(['whatsapp', 'system']);
    canOpenSpy.mockRestore();
  });

  it('sends text directly to Android target package or falls back to RN Share', async () => {
    Platform.OS = 'android';
    const shareTextToApp = jest.fn().mockResolvedValue(true);
    nativeRecord.MindBoxShareIntent = { shareTextToApp };

    await shareTextToTarget({
      title: 'Study Note',
      text: 'Important theorem',
      target: {
        id: 'whatsapp',
        label: 'WhatsApp',
        packageName: 'com.whatsapp',
        icon: 'message-circle',
        accentColor: '#25D366',
      },
    });
    expect(shareTextToApp).toHaveBeenCalledWith(
      'Important theorem',
      'Study Note',
      'com.whatsapp',
      'Study Note',
    );

    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValueOnce({ action: Share.sharedAction } as never);

    const outcome = await shareTextToTarget({
      title: 'Study Note',
      text: 'System fallback',
      target: {
        id: 'system',
        label: 'More Apps',
        icon: 'share-2',
        accentColor: '#8B949E',
      },
    });
    expect(outcome.status).toBe('shared');
    expect(shareSpy).toHaveBeenCalled();
    shareSpy.mockRestore();
  });

  it('stages clean filename in cache and calls shareFileToApp on Android', async () => {
    Platform.OS = 'android';
    const shareFileToApp = jest.fn().mockResolvedValue(true);
    nativeRecord.MindBoxShareIntent = { shareFileToApp };

    const outcome = await shareFileToTarget({
      localUri: 'file:///mock-docs/uuid123_Lecture.pdf',
      filename: 'Lecture.pdf',
      mimeType: 'application/pdf',
      target: {
        id: 'telegram',
        label: 'Telegram',
        packageName: 'org.telegram.messenger',
        icon: 'send',
        accentColor: '#229ED9',
      },
    });

    expect(outcome.status).toBe('shared');
    expect(File).toHaveBeenCalledWith('file:///mock-docs/uuid123_Lecture.pdf');
    expect(mockFileCopy).toHaveBeenCalledTimes(1);
    expect(shareFileToApp).toHaveBeenCalledWith(
      'file:///mock-cache/mindbox-share-out/Lecture.pdf',
      'application/pdf',
      null,
      'Lecture.pdf',
      'org.telegram.messenger',
    );
  });

  it('prevents concurrent double-tap shares while a share dialog is open', async () => {
    Platform.OS = 'android';
    let resolveShare!: (value: boolean) => void;
    nativeRecord.MindBoxShareIntent = {
      shareTextToApp: jest.fn(
        () =>
          new Promise<boolean>((res) => {
            resolveShare = res;
          }),
      ),
    };

    const first = shareTextToTarget({
      title: 'First',
      text: 'Message one',
      target: {
        id: 'whatsapp',
        label: 'WhatsApp',
        packageName: 'com.whatsapp',
        icon: 'message-circle',
        accentColor: '#25D366',
      },
    });

    await expect(
      shareTextToTarget({
        title: 'Second',
        text: 'Message two',
      }),
    ).rejects.toThrow('A share dialog is already open');

    resolveShare(true);
    await expect(first).resolves.toEqual({ status: 'shared' });
  });

  it('falls back to clipboard on Web when navigator.share is unavailable', async () => {
    Platform.OS = 'web';
    const outcome = await shareTextToTarget({
      title: 'Web Share',
      text: 'Copied note body',
    });
    expect(outcome.status).toBe('copied');
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('Copied note body');
  });

  it('packages folder notes and files into a deduplicated ZIP and skips oversized files', async () => {
    const db = new FakeDB();
    await db.initialize();

    const root = await db.createFolder('CS101', null);
    const sub = await db.createFolder('Labs', root.id);
    await db.createNote('Syllabus', 'markdown', root.id, '# CS101 Syllabus');
    await db.createNote('Syllabus', 'markdown', root.id, '# Duplicate Title');
    await db.createNote('Lab1', 'html', sub.id, '<p>Lab 1</p>');

    await db.createFile({
      folderId: sub.id,
      name: 'slides.pdf',
      fileKind: 'pdf',
      extension: '.pdf',
      mimeType: 'application/pdf',
      localUri: 'file:///docs/slides.pdf',
      sizeBytes: 4,
    });
    await db.createFile({
      folderId: sub.id,
      name: 'huge.zip',
      fileKind: 'other',
      extension: '.zip',
      mimeType: 'application/zip',
      localUri: 'file:///docs/huge.zip',
      sizeBytes: MAX_FOLDER_ZIP_BYTES + 1,
    });

    const built = await buildFolderShareZip(db, root, async () =>
      new Uint8Array([37, 80, 68, 70]),
    );

    expect(built.filename).toBe('CS101.zip');
    expect(built.noteCount).toBe(3);
    expect(built.fileCount).toBe(1);
    expect(built.skippedLargeFiles).toBe(1);

    const unzipped = unzipSync(built.zipBytes);
    expect(strFromU8(unzipped['Syllabus.md'])).toBe('# CS101 Syllabus');
    expect(strFromU8(unzipped['Syllabus (2).md'])).toBe('# Duplicate Title');
    expect(strFromU8(unzipped['Labs/Lab1.html'])).toBe('<p>Lab 1</p>');
    expect(Array.from(unzipped['Labs/slides.pdf'])).toEqual([37, 80, 68, 70]);
  });

  it('formats highlight quotes and all-highlights summary cleanly', () => {
    expect(buildQuoteShareText('Spaced repetition', 'Review daily', 'Memory')).toBe(
      '"Spaced repetition"\n\nNote: Review daily\n\n— Memory',
    );
    const all = buildAllHighlightsShareText('Memory', [
      {
        id: 'h1',
        noteId: 'n1',
        color: 'yellow',
        comment: 'Key rule',
        exact: 'Active recall',
        prefix: '',
        suffix: '',
        createdAt: 1,
      },
    ]);
    expect(all).toContain('Memory — Highlights');
    expect(all).toContain('1. "Active recall"');
    expect(all).toContain('Note: Key rule');
  });
});
