import { Directory, File } from 'expo-file-system';
import {
  classifyFile,
  deleteStoredFile,
  formatFileSize,
  getFileExtension,
  getUtf8ByteLength,
  MAX_TEXT_FILE_BYTES,
  persistAttachmentFile,
  readStoredFileText,
  resolveMimeType,
  stripFileExtension,
} from '../file-storage';

const mockCachedThumbDelete = jest.fn();
const mockOtherThumbDelete = jest.fn();
const mockStoredDelete = jest.fn();
let mockFileSize = 4096;

jest.mock('expo-file-system', () => {
  const mockCopy = jest.fn().mockResolvedValue(undefined);
  const mockCreate = jest.fn();
  return {
    Paths: {
      document: 'file:///mock-docs',
      cache: 'file:///mock-cache',
    },
    Directory: jest.fn().mockImplementation((...args: unknown[]) => {
      const name = String(args[1] ?? '');
      return {
        uri: `file:///mock-cache/${name}`,
        exists: name === 'mindbox-pdf-pages',
        create: mockCreate,
        list: jest.fn().mockImplementation(() => {
          if (name === 'mindbox-pdf-pages') {
            return [
              {
                uri: 'file:///mock-cache/mindbox-pdf-pages/3a3f03923479199e_p0_w800.png',
                delete: mockCachedThumbDelete,
              },
              {
                uri: 'file:///mock-cache/mindbox-pdf-pages/ffffffffffffffff_p0_w800.png',
                delete: mockOtherThumbDelete,
              },
            ];
          }
          return [];
        }),
      };
    }),
    File: jest.fn().mockImplementation((...args: unknown[]) => ({
      uri:
        typeof args[0] === 'string'
          ? args[0]
          : `file:///mock-docs/mindbox-files/${String(args[1] ?? 'file')}`,
      get size() {
        return mockFileSize;
      },
      exists: true,
      copy: mockCopy,
      delete: mockStoredDelete,
      text: jest.fn().mockResolvedValue('col1,col2\n1,2'),
      preview: jest.fn().mockResolvedValue(undefined),
    })),
  };
});

describe('File classification & persistent attachment storage', () => {
  beforeEach(() => {
    mockFileSize = 4096;
    jest.clearAllMocks();
  });

  it('classifies markdown, html, pdf, images, word, powerpoint, excel, data, and other files', () => {
    expect(classifyFile('lecture.md')).toEqual({
      category: 'note',
      format: 'markdown',
      extension: '.md',
    });
    expect(classifyFile('page.html')).toEqual({
      category: 'note',
      format: 'html',
      extension: '.html',
    });
    expect(classifyFile('slides.pdf').category).toBe('attachment');
    expect(classifyFile('slides.pdf')).toMatchObject({ fileKind: 'pdf', extension: '.pdf' });
    expect(classifyFile('board.JPG')).toMatchObject({ fileKind: 'image', extension: '.jpg' });
    expect(classifyFile('sheet.docx')).toMatchObject({ fileKind: 'word', extension: '.docx' });
    expect(classifyFile('deck.pptx')).toMatchObject({ fileKind: 'powerpoint', extension: '.pptx' });
    expect(classifyFile('grades.xlsx')).toMatchObject({ fileKind: 'excel', extension: '.xlsx' });
    expect(classifyFile('dataset.csv')).toMatchObject({ fileKind: 'excel', extension: '.csv' });
    expect(classifyFile('config.json')).toMatchObject({ fileKind: 'data', extension: '.json' });
    expect(classifyFile('archive.zip')).toMatchObject({ fileKind: 'other', extension: '.zip' });
  });

  it('gives explicit extensions precedence over text/html MIME, handles dotfiles, and fixes MIME fallback', () => {
    expect(classifyFile('notes.md', 'text/html')).toEqual({
      category: 'note',
      format: 'markdown',
      extension: '.md',
    });
    expect(classifyFile('readme.txt', 'text/html')).toEqual({
      category: 'note',
      format: 'markdown',
      extension: '.txt',
    });
    expect(classifyFile('grades.csv', 'text/html')).toMatchObject({
      category: 'attachment',
      fileKind: 'excel',
      extension: '.csv',
    });
    expect(getFileExtension('.env')).toBe('.env');
    expect(classifyFile('.env', 'text/html')).toMatchObject({
      category: 'attachment',
      fileKind: 'data',
      extension: '.env',
    });
    expect(resolveMimeType('.unknown', undefined)).toBe('application/octet-stream');
    expect(resolveMimeType('.unknown', '')).toBe('application/octet-stream');
    expect(resolveMimeType('.unknown', '*/*')).toBe('application/octet-stream');
    expect(resolveMimeType('.pdf', '*/*')).toBe('application/pdf');
  });

  it('computes accurate UTF-8 byte length including multi-byte and surrogate characters', () => {
    expect(getUtf8ByteLength('abc')).toBe(3);
    expect(getUtf8ByteLength('مرحبا')).toBe(10);
    expect(getUtf8ByteLength('你好')).toBe(6);
    expect(getUtf8ByteLength('😀')).toBe(4);

    const originalTextEncoder = globalThis.TextEncoder;
    try {
      // @ts-expect-error Testing fallback when TextEncoder is unavailable
      delete globalThis.TextEncoder;
      expect(getUtf8ByteLength('abc')).toBe(3);
      expect(getUtf8ByteLength('مرحبا')).toBe(10);
      expect(getUtf8ByteLength('你好')).toBe(6);
      expect(getUtf8ByteLength('😀')).toBe(4);
    } finally {
      globalThis.TextEncoder = originalTextEncoder;
    }
  });

  it('formats byte sizes and strips extensions cleanly', () => {
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(2 * 1024 * 1024)).toBe('2.0 MB');
    expect(stripFileExtension('Lecture 04.pdf')).toBe('Lecture 04');
    expect(stripFileExtension('noext')).toBe('noext');
  });

  it('persists binary attachment files to permanent document storage', async () => {
    const persisted = await persistAttachmentFile({
      sourceUri: 'file:///cache/notes.pdf',
      fileName: 'Lecture 1.pdf',
      mimeType: 'application/pdf',
    });

    expect(persisted.fileKind).toBe('pdf');
    expect(persisted.extension).toBe('.pdf');
    expect(persisted.mimeType).toBe('application/pdf');
    expect(persisted.localUri).toContain('mindbox-files');
    expect(persisted.sizeBytes).toBe(4096);
  });

  it('enforces MAX_TEXT_FILE_BYTES in readStoredFileText', async () => {
    mockFileSize = MAX_TEXT_FILE_BYTES + 1;
    await expect(readStoredFileText('file:///mock-docs/huge.csv')).rejects.toThrow(
      'too large',
    );
  });

  it('cleans up matching PDF thumbnail cache entries when deleting stored PDFs', async () => {
    const nodeCrypto = require('crypto') as {
      createHash: (alg: string) => {
        update: (data: string, enc: string) => { digest: (enc: string) => string };
      };
    };
    const uri = 'file:///mock-docs/mindbox-files/sample.pdf';
    const expectedKey = nodeCrypto
      .createHash('sha1')
      .update(uri, 'utf8')
      .digest('hex')
      .slice(0, 16);

    (Directory as unknown as jest.Mock).mockImplementationOnce(() => ({
      uri: 'file:///mock-cache/mindbox-pdf-pages',
      exists: true,
      list: () => [
        {
          uri: `file:///mock-cache/mindbox-pdf-pages/${expectedKey}_p0_w800.png`,
          delete: mockCachedThumbDelete,
        },
        {
          uri: 'file:///mock-cache/mindbox-pdf-pages/0000000000000000_p0_w800.png',
          delete: mockOtherThumbDelete,
        },
      ],
    }));

    await deleteStoredFile(uri);
    expect(mockStoredDelete).toHaveBeenCalledTimes(1);
    expect(mockCachedThumbDelete).toHaveBeenCalledTimes(1);
    expect(mockOtherThumbDelete).not.toHaveBeenCalled();
    expect(File).toHaveBeenCalledWith(uri);
  });
});
