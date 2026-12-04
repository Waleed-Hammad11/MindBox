import { NativeModules, Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { FakeDB } from '../fake-db';
import {
  detectFormatFromFilename,
  extractTitleFromFilename,
  importAnyFileFromUri,
  importFileContent,
  importFileFromUri,
  isOpaqueUuidFilename,
  isSupportedTextDocument,
  LARGE_FILE_BYTES,
  MAX_ATTACHMENT_BYTES,
  MAX_FILE_BYTES,
  pickAndImportFile,
  pickAndImportFiles,
  recoverReadableTitleFromContent,
} from '../file-import';

const mockCopy = jest.fn().mockResolvedValue(undefined);
const mockDelete = jest.fn();
const mockText = jest.fn().mockResolvedValue('# Mocked File\nContent from URI');
let mockUriFileSize = 2048;

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));

jest.mock('expo-file-system', () => ({
  Paths: {
    document: 'file:///mock-docs',
    cache: { uri: 'file:///cache/' },
  },
  Directory: jest.fn().mockImplementation((...args: unknown[]) => ({
    uri: `file:///mock-docs/${String(args[1] ?? '')}`,
    create: jest.fn(),
  })),
  File: jest.fn().mockImplementation((...args: unknown[]) => ({
    uri:
      typeof args[0] === 'string'
        ? args[0]
        : `file:///mock-docs/mindbox-files/${String(args[1] ?? 'file')}`,
    get size() {
      return mockUriFileSize;
    },
    exists: true,
    copy: mockCopy,
    delete: mockDelete,
    text: mockText,
  })),
}));

describe('File import pipeline', () => {
  let db: FakeDB;

  beforeEach(async () => {
    db = new FakeDB();
    await db.initialize();
    mockUriFileSize = 2048;
    mockText.mockResolvedValue('# Mocked File\nContent from URI');
    jest.clearAllMocks();
  });

  it('detects markdown vs html format from filenames, MIME types, and broadened 16KB heuristics', () => {
    expect(detectFormatFromFilename('lecture.md')).toBe('markdown');
    expect(detectFormatFromFilename('notes.markdown')).toBe('markdown');
    expect(detectFormatFromFilename('readme.txt')).toBe('markdown');
    expect(detectFormatFromFilename('page.html')).toBe('html');
    expect(detectFormatFromFilename('report.HTM')).toBe('html');
    expect(detectFormatFromFilename('doc.xhtml')).toBe('html');
    expect(detectFormatFromFilename('unknown', '<!DOCTYPE html><html><body>Hi</body></html>')).toBe(
      'html',
    );
    expect(detectFormatFromFilename('unknown', '# Heading\nBody')).toBe('markdown');

    // Extensionless MIME preservation (even for plain text or fragments > 2KB)
    expect(
      detectFormatFromFilename('Shared Clip', 'Plain fragment', 'text/html'),
    ).toBe('html');
    expect(
      detectFormatFromFilename('Shared Clip', '<span>Tag</span>', 'application/xhtml+xml'),
    ).toBe('html');
    // Explicit .md/.txt overrides text/html MIME
    expect(detectFormatFromFilename('notes.md', '<h1>Title</h1>', 'text/html')).toBe(
      'markdown',
    );
    expect(detectFormatFromFilename('plain.txt', '<p>Hi</p>', 'text/html')).toBe(
      'markdown',
    );

    // Broadened 16KB fragment heuristics
    const longCss = `.a { color: red; }\n`.repeat(180); // > 3,000 chars
    expect(
      detectFormatFromFilename('unknown', `<style>${longCss}</style><div>Body</div>`),
    ).toBe('html');
    expect(
      detectFormatFromFilename('unknown', '<svg viewBox="0 0 10 10"><circle r="4"/></svg>'),
    ).toBe('html');
    expect(
      detectFormatFromFilename('unknown', '<ul><li>One</li><li>Two</li></ul>'),
    ).toBe('html');
    expect(
      detectFormatFromFilename('unknown', '<details><summary>Q</summary><p>A</p></details>'),
    ).toBe('html');
    expect(
      detectFormatFromFilename(
        'unknown',
        '# Markdown Note\n\n```html\n<div>Code sample</div>\n```',
      ),
    ).toBe('markdown');
  });

  it('preserves extensionless text/html format through importFileContent', async () => {
    const longBody = 'x'.repeat(2500);
    const { note } = await importFileContent(db, {
      content: `${longBody}<ul><li>Item</li></ul>`,
      fileName: 'Web Clip',
      folderId: null,
      mimeType: 'text/html; charset=utf-8',
    });
    expect(note.format).toBe('html');
  });

  it('extracts clean titles from filenames across OS path separators', () => {
    expect(extractTitleFromFilename('lecture_01.md')).toBe('lecture_01');
    expect(extractTitleFromFilename('/storage/emulated/0/Download/my-page.html')).toBe(
      'my-page',
    );
    expect(extractTitleFromFilename('C:\\Users\\test\\notes.txt')).toBe('notes');
    expect(extractTitleFromFilename('untitled.md')).toBe('untitled');
    expect(extractTitleFromFilename('')).toBe('Imported Note');
  });

  it('validates supported text documents and rejects binary content', () => {
    expect(isSupportedTextDocument('notes.md', 'text/markdown', '# Hi')).toBe(true);
    expect(isSupportedTextDocument('page.html', 'text/html', '<h1>Hi</h1>')).toBe(true);
    expect(isSupportedTextDocument('file', 'text/plain', 'Hello')).toBe(true);
    expect(isSupportedTextDocument('photo.png', 'image/png')).toBe(false);
    expect(isSupportedTextDocument('notes.md', 'text/markdown', 'bad\u0000bin')).toBe(
      false,
    );
  });

  it('imports file content into DB, strips UTF-8 BOM, and flags large files', async () => {
    const { note, isLarge } = await importFileContent(db, {
      content: '\uFEFF# Algorithms\nBinary search notes.',
      fileName: 'algorithms.md',
      folderId: null,
      mimeType: 'text/markdown',
    });

    expect(isLarge).toBe(false);
    expect(note.title).toBe('algorithms');
    expect(note.format).toBe('markdown');
    expect(note.content).toBe('# Algorithms\nBinary search notes.');

    const stored = await db.getNote(note.id);
    expect(stored?.content).toBe('# Algorithms\nBinary search notes.');

    const bigContent = 'A'.repeat(LARGE_FILE_BYTES + 10);
    const bigRes = await importFileContent(db, {
      content: bigContent,
      fileName: 'big.md',
      folderId: null,
    });
    expect(bigRes.isLarge).toBe(true);
  });

  it('rejects multi-byte UTF-8 content exceeding MAX_FILE_BYTES even when JS string length is under 10M', async () => {
    // 3.5M CJK chars = 3.5M JS string length (< 10M), but 10.5M UTF-8 bytes (> MAX_FILE_BYTES)
    const cjkOverLimit = '你'.repeat(3_500_000);
    expect(cjkOverLimit.length).toBeLessThan(MAX_FILE_BYTES);

    await expect(
      importFileContent(db, {
        content: cjkOverLimit,
        fileName: 'cjk-big.md',
        folderId: null,
        size: -1,
      }),
    ).rejects.toThrow('too large');
  });

  it('rejects empty or oversized files and checks file:// size before reading', async () => {
    await expect(
      importFileContent(db, {
        content: '   \n  ',
        fileName: 'empty.md',
        folderId: null,
      }),
    ).rejects.toThrow('File is empty.');

    await expect(
      importFileContent(db, {
        content: 'x',
        fileName: 'huge.md',
        folderId: null,
        size: MAX_FILE_BYTES + 1,
      }),
    ).rejects.toThrow('too large');

    mockUriFileSize = MAX_FILE_BYTES + 10;
    await expect(
      importFileFromUri(db, {
        uri: 'file:///cache/too-big.md',
        fileName: 'too-big.md',
        folderId: null,
      }),
    ).rejects.toThrow('too large');
    expect(mockText).not.toHaveBeenCalled();

    mockUriFileSize = MAX_ATTACHMENT_BYTES + 10;
    await expect(
      importAnyFileFromUri(db, {
        uri: 'file:///cache/too-big.pdf',
        fileName: 'too-big.pdf',
        folderId: null,
        mimeType: 'application/pdf',
      }),
    ).rejects.toThrow('too large');
    expect(mockCopy).not.toHaveBeenCalled();
  });

  it('cleans up persisted attachment file if db.createFile fails', async () => {
    jest.spyOn(db, 'createFile').mockRejectedValueOnce(new Error('DB write failed'));

    await expect(
      importAnyFileFromUri(db, {
        uri: 'file:///cache/lecture.pdf',
        fileName: 'lecture.pdf',
        folderId: null,
        mimeType: 'application/pdf',
        size: 2048,
      }),
    ).rejects.toThrow('DB write failed');

    expect(mockCopy).toHaveBeenCalledTimes(1);
    expect(mockDelete).toHaveBeenCalledTimes(1);
    expect(File).toHaveBeenCalled();
  });

  it('handles canceled and successful document picker flows and cleans up temp cache', async () => {
    const mockedPick = DocumentPicker.getDocumentAsync as jest.Mock;
    mockedPick.mockResolvedValueOnce({ canceled: true, assets: null });

    const canceledRes = await pickAndImportFile(db, null);
    expect(canceledRes).toEqual({ canceled: true });

    mockedPick.mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          name: 'shared-guide.md',
          uri: 'file:///cache/shared-guide.md',
          mimeType: 'text/markdown',
          size: 32,
          lastModified: Date.now(),
        },
      ],
    });

    const okRes = await pickAndImportFile(db, null);
    expect(okRes.canceled).toBe(false);
    if (!okRes.canceled) {
      expect(okRes.note.title).toBe('shared-guide');
      expect(okRes.note.format).toBe('markdown');
      expect(okRes.note.content).toBe('# Mocked File\nContent from URI');
    }
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });

  it('batch-imports mixed Markdown notes and PDF/Office/Image attachments into a folder', async () => {
    const folder = await db.createFolder('Biology', null);
    const mockedPick = DocumentPicker.getDocumentAsync as jest.Mock;
    mockedPick.mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          name: 'cell-notes.md',
          uri: 'file:///cache/cell-notes.md',
          mimeType: 'text/markdown',
          size: 30,
          lastModified: 1,
        },
        {
          name: 'chapter1.pdf',
          uri: 'file:///cache/chapter1.pdf',
          mimeType: 'application/pdf',
          size: 12000,
          lastModified: 2,
        },
        {
          name: 'lab-report.docx',
          uri: 'file:///cache/lab-report.docx',
          mimeType:
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          size: 8000,
          lastModified: 3,
        },
      ],
    });

    const batchRes = await pickAndImportFiles(db, folder.id);
    expect(batchRes.canceled).toBe(false);
    if (!batchRes.canceled) {
      expect(batchRes.items).toHaveLength(3);
      expect(batchRes.items[0].kind).toBe('note');
      expect(batchRes.items[1].kind).toBe('file');
      expect(batchRes.items[2].kind).toBe('file');
    }

    expect((await db.getNotes(folder.id)).length).toBe(1);
    const files = await db.getFiles(folder.id);
    expect(files.map((f) => f.fileKind).sort()).toEqual(['pdf', 'word']);
    expect(mockDelete).toHaveBeenCalledTimes(3);
  });

  it('recovers readable titles only for opaque UUID or generic filenames and preserves real names verbatim', async () => {
    expect(
      isOpaqueUuidFilename('9ee718c6-5f8f-4dc3-a412-728812345678.md'),
    ).toBe(true);
    expect(isOpaqueUuidFilename('Algorithm Notes.html')).toBe(false);
    expect(
      recoverReadableTitleFromContent('# Distributed Systems\nNotes', 'markdown'),
    ).toBe('Distributed Systems');

    const uuidMd = await importFileContent(db, {
      content: '# Distributed Systems\nConsensus notes',
      fileName: '9ee718c6-5f8f-4dc3-a412-728812345678.md',
      folderId: null,
      mimeType: 'text/markdown',
    });
    expect(uuidMd.note.title).toBe('Distributed Systems');

    const genericHtml = await importFileContent(db, {
      content: '<html><head><title>OS Scheduling</title></head><body></body></html>',
      fileName: 'shared_file.html',
      folderId: null,
      mimeType: 'text/html',
    });
    expect(genericHtml.note.title).toBe('OS Scheduling');

    const realHtml = await importFileContent(db, {
      content: '<html><head><title>Ignored Title</title></head><body></body></html>',
      fileName: 'Algorithm Notes.html',
      folderId: null,
      mimeType: 'text/html',
    });
    expect(realHtml.note.title).toBe('Algorithm Notes');
  });

  it('uses inspectContentUri in pickAndImportFiles on Android when asset.name is an opaque UUID', async () => {
    const originalOS = Platform.OS;
    const originalNative = NativeModules.MindBoxShareIntent;
    const inspectMock = jest.fn().mockResolvedValue({
      fileName: 'Slides.pptx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      sizeBytes: 4096,
    });
    Platform.OS = 'android';
    NativeModules.MindBoxShareIntent = { inspectContentUri: inspectMock };

    try {
      const mockedPick = DocumentPicker.getDocumentAsync as jest.Mock;
      mockedPick.mockResolvedValueOnce({
        canceled: false,
        assets: [
          {
            name: '9ee718c6-5f8f-4dc3-a412-728812345678.pptx',
            uri: 'content://com.whatsapp.provider.media/item/9ee718c6-5f8f-4dc3-a412-728812345678',
            mimeType:
              'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            size: 4096,
            lastModified: 1,
          },
          {
            name: 'Algorithm Notes.html',
            uri: 'content://com.android.providers.downloads/document/12',
            mimeType: 'text/html',
            size: 128,
            lastModified: 2,
          },
        ],
      });

      const res = await pickAndImportFiles(db, null);
      expect(res.canceled).toBe(false);
      expect(inspectMock).toHaveBeenCalledTimes(1);
      expect(inspectMock).toHaveBeenCalledWith(
        'content://com.whatsapp.provider.media/item/9ee718c6-5f8f-4dc3-a412-728812345678',
      );
      if (!res.canceled) {
        expect(res.items[0].kind).toBe('file');
        expect(res.items[0].fileName).toBe('Slides.pptx');
        expect(res.items[1].kind).toBe('note');
        expect(res.items[1].fileName).toBe('Algorithm Notes.html');
      }
    } finally {
      Platform.OS = originalOS;
      NativeModules.MindBoxShareIntent = originalNative;
    }
  });
});
