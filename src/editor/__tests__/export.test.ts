import { NativeModules, Platform } from 'react-native';
import * as Print from 'expo-print';
import {
  sanitizeFilename,
  buildExportMarkdown,
  buildNoteReadableShareText,
  buildNotesSummaryMarkdown,
  exportNoteAsPdf,
} from '../export';
import type { Highlight } from '../../data/types';
import { darkTheme } from '../../theme';

jest.mock('expo-print', () => ({
  printToFileAsync: jest.fn().mockResolvedValue({
    uri: 'file:///mock-cache/Print/a4f2c90b-uuid.pdf',
  }),
  printAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(true),
  shareAsync: jest.fn().mockResolvedValue(undefined),
}));

const mockPdfCopy = jest.fn().mockResolvedValue(undefined);

jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///mock-cache', document: 'file:///mock-docs' },
  Directory: jest.fn().mockImplementation((...args: unknown[]) => ({
    uri: `file:///mock-cache/${String(args[1] ?? 'dir')}`,
    exists: true,
    create: jest.fn(),
  })),
  File: jest.fn().mockImplementation((...args: unknown[]) => ({
    uri:
      typeof args[0] === 'string'
        ? args[0]
        : `file:///mock-cache/mindbox-share-out/${String(args[1] ?? 'file')}`,
    exists: true,
    copy: mockPdfCopy,
    create: jest.fn(),
    write: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn(),
  })),
}));

describe('Markdown export & outgoing PDF share helpers', () => {
  const originalOs = Platform.OS;

  afterEach(() => {
    Platform.OS = originalOs;
    delete (NativeModules as Record<string, unknown>).MindBoxShareIntent;
    jest.clearAllMocks();
  });

  it('sanitizes filenames while preserving Arabic and English characters', () => {
    expect(sanitizeFilename('  My: Note/Title?  ')).toBe('My_ Note_Title_');
    expect(sanitizeFilename('مقدمة في هياكل البيانات')).toBe('مقدمة في هياكل البيانات');
    expect(sanitizeFilename('   ')).toBe('untitled');
  });

  it('embeds ==highlights== and [^c1] comment footnotes in exported Markdown', () => {
    const highlights: Highlight[] = [
      {
        id: 'h1',
        noteId: 'n1',
        color: 'yellow',
        comment: 'Important term',
        exact: 'linked list',
        prefix: '',
        suffix: '',
        createdAt: 1,
      },
    ];
    const out = buildExportMarkdown(
      {
        title: 'Test',
        format: 'markdown',
        content: 'A linked list stores nodes.',
      },
      highlights,
    );
    expect(out).toContain('A ==linked list==[^c1] stores nodes.');
    expect(out).toContain('[^c1]: Important term');

    const summary = buildNotesSummaryMarkdown('Test', highlights);
    expect(summary).toContain('1. ==linked list== _(yellow)_');
    expect(summary).toContain('> Important term');
  });

  it('builds readable message text without duplicate title header', () => {
    expect(
      buildNoteReadableShareText({
        title: 'Algorithms',
        format: 'markdown',
        content: '# Algorithms\n\nBinary search',
      }),
    ).toBe('# Algorithms\n\nBinary search');

    expect(
      buildNoteReadableShareText({
        title: 'HTML Lecture',
        format: 'html',
        content: '<p>Hello <b>world</b></p>',
      }),
    ).toBe('HTML Lecture\n\nHello world');
  });

  it('stages exported PDF with sanitized note title instead of raw print UUID path', async () => {
    Platform.OS = 'android';
    const shareFileToApp = jest.fn().mockResolvedValue(true);
    (NativeModules as Record<string, unknown>).MindBoxShareIntent = {
      shareFileToApp,
    };

    await exportNoteAsPdf(
      {
        title: 'Lecture 1',
        format: 'markdown',
        content: '# Lecture 1\n\nContent',
      },
      darkTheme,
    );

    expect(Print.printToFileAsync).toHaveBeenCalledTimes(1);
    expect(mockPdfCopy).toHaveBeenCalledTimes(1);
    expect(shareFileToApp).toHaveBeenCalledWith(
      'file:///mock-cache/mindbox-share-out/Lecture 1.pdf',
      'application/pdf',
      null,
      'Lecture 1.pdf',
      null,
    );
  });
});
