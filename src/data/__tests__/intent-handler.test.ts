import { NativeModules, Platform } from 'react-native';
import { FakeDB } from '../fake-db';
import { MAX_FILE_BYTES } from '../file-import';
import {
  extractFileNameFromUri,
  handleIncomingShareBatch,
  handleIncomingShareBatchDetailed,
  handleIncomingSharePayload,
  handleIncomingUrl,
  isFileShareUrl,
  isOpaqueUuidFilename,
  recoverReadableTitleFromContent,
} from '../intent-handler';

const mockDelete = jest.fn();

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));

jest.mock('expo-file-system', () => ({
  Paths: { document: 'file:///mock-docs' },
  Directory: jest.fn().mockImplementation((...args: unknown[]) => ({
    uri: `file:///mock-docs/${String(args[1] ?? '')}`,
    create: jest.fn(),
  })),
  File: jest.fn().mockImplementation((...args: unknown[]) => ({
    uri: typeof args[0] === 'string' ? args[0] : `file:///mock-docs/mindbox-files/${String(args[1] ?? 'file')}`,
    size: 1024,
    exists: true,
    copy: jest.fn().mockResolvedValue(undefined),
    delete: mockDelete,
    text: jest.fn().mockResolvedValue('<h1>From Intent URI</h1><p>Hello</p>'),
  })),
}));

describe('Android share & view intent handler', () => {
  let db: FakeDB;

  beforeEach(async () => {
    db = new FakeDB();
    await db.initialize();
    jest.clearAllMocks();
  });

  it('recognizes file share URLs vs internal app deep links', () => {
    expect(isFileShareUrl('content://com.sec.android.app.myfiles/doc/1')).toBe(true);
    expect(isFileShareUrl('file:///storage/emulated/0/Download/note.md')).toBe(true);
    expect(isFileShareUrl('mindbox://note/123')).toBe(false);
    expect(isFileShareUrl('https://example.com/a.html')).toBe(false);
    expect(isFileShareUrl(null)).toBe(false);
  });

  it('extracts decoded filenames from file:// and content:// URIs and strips UUID cache prefix', () => {
    expect(
      extractFileNameFromUri('file:///storage/emulated/0/Download/My%20Lecture.md'),
    ).toBe('My Lecture.md');
    expect(
      extractFileNameFromUri('content://provider/files/notes.html?version=1'),
    ).toBe('notes.html');
    expect(
      extractFileNameFromUri(
        'file:///cache/mindbox-share/550e8400-e29b-41d4-a716-446655440000_lecture.pdf',
      ),
    ).toBe('lecture.pdf');
  });

  it('imports native share payloads for markdown, html, extensionless text/html, and text snippets', async () => {
    const mdNote = await handleIncomingSharePayload(db, {
      uri: 'content://myfiles/101',
      fileName: 'summary.md',
      mimeType: 'application/octet-stream',
      content: '# Summary\nKey points here.',
    });
    expect(mdNote?.title).toBe('summary');
    expect(mdNote?.format).toBe('markdown');

    const htmlNote = await handleIncomingSharePayload(db, {
      uri: 'content://myfiles/102',
      fileName: 'lecture.html',
      mimeType: 'text/html',
      content: '<!DOCTYPE html><html><body><h1>Lecture 2</h1></body></html>',
    });
    expect(htmlNote?.title).toBe('lecture');
    expect(htmlNote?.format).toBe('html');

    const extensionlessHtml = await handleIncomingSharePayload(db, {
      content: 'Plain fragment shared with text/html MIME',
      subject: 'Web Snippet',
      mimeType: 'text/html',
    });
    expect(extensionlessHtml?.title).toBe('Web Snippet');
    expect(extensionlessHtml?.format).toBe('html');

    const textNote = await handleIncomingSharePayload(db, {
      content: 'Quick shared snippet',
      subject: 'Class Reminder',
      mimeType: 'text/plain',
    });
    expect(textNote?.title).toBe('Class Reminder');
    expect(textNote?.format).toBe('markdown');
  });

  it('forwards sizeBytes for inline EXTRA_TEXT shares', async () => {
    await expect(
      handleIncomingSharePayload(db, {
        content: 'Small preview string',
        subject: 'Huge Text',
        mimeType: 'text/plain',
        sizeBytes: MAX_FILE_BYTES + 1,
      }),
    ).rejects.toThrow('too large');
  });

  it('imports files directly from incoming content:// / file:// URLs', async () => {
    const note = await handleIncomingUrl(
      db,
      'content://com.android.providers.downloads/document/report.html',
    );
    expect(note).not.toBeNull();
    expect(note?.title).toBe('report');
    expect(note?.format).toBe('html');
    expect(note?.content).toBe('<h1>From Intent URI</h1><p>Hello</p>');

    const ignored = await handleIncomingUrl(db, 'mindbox://folder/1');
    expect(ignored).toBeNull();
  });

  it('propagates native read errors and empty-file errors clearly', async () => {
    await expect(
      handleIncomingSharePayload(db, { error: 'File is too large to import (maximum 10 MB).' }),
    ).rejects.toThrow('too large');

    await expect(
      handleIncomingSharePayload(db, { fileName: 'empty.md', content: '   ' }),
    ).rejects.toThrow('File is empty.');
  });

  it('handles multi-file SEND_MULTIPLE share batches of PDFs, slides, and notes into target folder', async () => {
    const folder = await db.createFolder('Chemistry', null);
    const items = await handleIncomingShareBatch(
      db,
      {
        items: [
          {
            cacheUri:
              'file:///cache/share/550e8400-e29b-41d4-a716-446655440000_lecture.pdf',
            fileName: null,
            mimeType: 'application/pdf',
            sizeBytes: 50000,
          },
          {
            cacheUri: 'file:///cache/share/slides.pptx',
            fileName: 'slides.pptx',
            mimeType:
              'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            sizeBytes: 30000,
          },
          {
            content: '# Lab Summary\nNotes here',
            fileName: 'lab.md',
            mimeType: 'text/markdown',
          },
        ],
      },
      folder.id,
    );

    expect(items).toHaveLength(3);
    expect((await db.getNotes(folder.id)).map((n) => n.title)).toEqual(['lab']);
    const files = await db.getFiles(folder.id);
    expect(files.map((f) => f.fileKind).sort()).toEqual(['pdf', 'powerpoint']);
    expect(files.find((f) => f.fileKind === 'pdf')?.name).toBe('lecture');
  });

  it('surfaces partial errors without discarding partial successes and cleans up error cache files', async () => {
    const partialErrors: string[] = [];
    const detailed = await handleIncomingShareBatchDetailed(db, {
      items: [
        {
          content: '# Valid Note\nSaved cleanly',
          fileName: 'valid.md',
          mimeType: 'text/markdown',
        },
        {
          cacheUri: 'file:///cache/mindbox-share/bad.pdf',
          fileName: 'bad.pdf',
          error: 'File is too large to import (maximum 100 MB).',
        },
      ],
    });

    expect(detailed.items).toHaveLength(1);
    expect(detailed.partialErrors).toEqual([
      'bad.pdf: File is too large to import (maximum 100 MB).',
    ]);
    expect(mockDelete).toHaveBeenCalledTimes(1);

    const compatItems = await handleIncomingShareBatch(
      db,
      {
        items: [
          {
            content: '# Second Note',
            fileName: 'second.md',
            mimeType: 'text/markdown',
          },
          {
            fileName: 'empty.md',
            content: '   ',
          },
        ],
      },
      null,
      (errs) => partialErrors.push(...errs),
    );
    expect(compatItems).toHaveLength(1);
    expect(partialErrors).toEqual(['empty.md: File is empty.']);
  });

  it('recovers real filenames via native inspectContentUri for opaque UUID content:// URIs', async () => {
    const originalOS = Platform.OS;
    const originalNative = NativeModules.MindBoxShareIntent;
    const inspectMock = jest.fn().mockResolvedValue({
      fileName: 'Algorithm Notes.html',
      mimeType: 'text/html',
      sizeBytes: 512,
    });
    Platform.OS = 'android';
    NativeModules.MindBoxShareIntent = { inspectContentUri: inspectMock };

    try {
      const whatsappUri =
        'content://com.whatsapp.provider.media/item/9ee718c6-5f8f-4dc3-a412-728812345678';
      const note = await handleIncomingUrl(db, whatsappUri);

      expect(inspectMock).toHaveBeenCalledWith(whatsappUri);
      expect(note?.title).toBe('Algorithm Notes');
      expect(note?.format).toBe('html');
    } finally {
      Platform.OS = originalOS;
      NativeModules.MindBoxShareIntent = originalNative;
    }
  });

  it('falls back to HTML <title> when opaque UUID cannot be resolved natively, while preserving real filenames verbatim', async () => {
    const originalOS = Platform.OS;
    const originalNative = NativeModules.MindBoxShareIntent;
    const inspectMock = jest.fn().mockResolvedValue(null);
    Platform.OS = 'android';
    NativeModules.MindBoxShareIntent = { inspectContentUri: inspectMock };

    try {
      expect(
        isOpaqueUuidFilename('9ee718c6-5f8f-4dc3-a412-728812345678.html'),
      ).toBe(true);
      expect(isOpaqueUuidFilename('a1b2c3d4e5f60718293a4b5c6d7e8f90.md')).toBe(
        true,
      );
      expect(isOpaqueUuidFilename('Algorithm Notes.html')).toBe(false);
      expect(isOpaqueUuidFilename('Slides.pptx')).toBe(false);
      expect(
        recoverReadableTitleFromContent(
          '<html><head><title>Graph Theory &amp; Trees</title></head><body></body></html>',
          'html',
        ),
      ).toBe('Graph Theory & Trees');

      const opaqueNote = await handleIncomingSharePayload(db, {
        uri: 'content://org.telegram.messenger.provider/media/9ee718c6-5f8f-4dc3-a412-728812345678',
        fileName: '9ee718c6-5f8f-4dc3-a412-728812345678.html',
        mimeType: 'text/html',
        content:
          '<!DOCTYPE html><html><head><title>Graph Theory Lecture</title></head><body><h1>Trees</h1></body></html>',
      });
      expect(inspectMock).toHaveBeenCalledTimes(1);
      expect(opaqueNote?.title).toBe('Graph Theory Lecture');

      inspectMock.mockClear();
      const realItems = await handleIncomingShareBatch(db, {
        action: 'view',
        items: [
          {
            uri: 'content://org.telegram.messenger.provider/media/1',
            fileName: 'Algorithm Notes.html',
            mimeType: 'text/html',
            content:
              '<!DOCTYPE html><html><head><title>Different Title</title></head><body>Hi</body></html>',
          },
          {
            cacheUri: 'file:///cache/share/Slides.pptx',
            uri: 'content://org.telegram.messenger.provider/media/2',
            fileName: 'Slides.pptx',
            mimeType:
              'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            sizeBytes: 4096,
          },
        ],
      });
      expect(inspectMock).not.toHaveBeenCalled();
      expect(realItems).toHaveLength(2);
      expect(realItems[0].kind === 'note' && realItems[0].note.title).toBe(
        'Algorithm Notes',
      );
      expect(realItems[1].kind === 'file' && realItems[1].file.name).toBe(
        'Slides',
      );
    } finally {
      Platform.OS = originalOS;
      NativeModules.MindBoxShareIntent = originalNative;
    }
  });
});
