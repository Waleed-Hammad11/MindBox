import { FakeDB } from '../fake-db';
import {
  extractFileNameFromUri,
  handleIncomingSharePayload,
  handleIncomingUrl,
  isFileShareUrl,
} from '../intent-handler';

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));

jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation((uri: string) => ({
    uri,
    text: jest.fn().mockResolvedValue('<h1>From Intent URI</h1><p>Hello</p>'),
  })),
}));

describe('Android share & view intent handler', () => {
  let db: FakeDB;

  beforeEach(async () => {
    db = new FakeDB();
    await db.initialize();
  });

  it('recognizes file share URLs vs internal app deep links', () => {
    expect(isFileShareUrl('content://com.sec.android.app.myfiles/doc/1')).toBe(true);
    expect(isFileShareUrl('file:///storage/emulated/0/Download/note.md')).toBe(true);
    expect(isFileShareUrl('mindbox://note/123')).toBe(false);
    expect(isFileShareUrl('https://example.com/a.html')).toBe(false);
    expect(isFileShareUrl(null)).toBe(false);
  });

  it('extracts decoded filenames from file:// and content:// URIs', () => {
    expect(
      extractFileNameFromUri('file:///storage/emulated/0/Download/My%20Lecture.md'),
    ).toBe('My Lecture.md');
    expect(
      extractFileNameFromUri('content://provider/files/notes.html?version=1'),
    ).toBe('notes.html');
  });

  it('imports native share payloads for markdown, html, and text snippets', async () => {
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

    const textNote = await handleIncomingSharePayload(db, {
      content: 'Quick shared snippet',
      subject: 'Class Reminder',
      mimeType: 'text/plain',
    });
    expect(textNote?.title).toBe('Class Reminder');
    expect(textNote?.format).toBe('markdown');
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
});
