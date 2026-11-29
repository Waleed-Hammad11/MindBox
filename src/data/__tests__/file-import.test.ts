import * as DocumentPicker from 'expo-document-picker';
import { FakeDB } from '../fake-db';
import {
  detectFormatFromFilename,
  extractTitleFromFilename,
  importFileContent,
  isSupportedTextDocument,
  LARGE_FILE_BYTES,
  MAX_FILE_BYTES,
  pickAndImportFile,
} from '../file-import';

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));

jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation((uri: string) => ({
    uri,
    text: jest.fn().mockResolvedValue('# Mocked File\nContent from URI'),
  })),
}));

describe('File import pipeline', () => {
  let db: FakeDB;

  beforeEach(async () => {
    db = new FakeDB();
    await db.initialize();
    jest.clearAllMocks();
  });

  it('detects markdown vs html format from filenames and fallback content', () => {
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

  it('rejects empty or oversized files', async () => {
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
  });

  it('handles canceled and successful document picker flows', async () => {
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
  });
});
