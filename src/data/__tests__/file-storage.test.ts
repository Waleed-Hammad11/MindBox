import {
  classifyFile,
  formatFileSize,
  persistAttachmentFile,
  stripFileExtension,
} from '../file-storage';

jest.mock('expo-file-system', () => {
  const mockCopy = jest.fn().mockResolvedValue(undefined);
  const mockCreate = jest.fn();
  const mockDelete = jest.fn();
  return {
    Paths: { document: 'file:///mock-docs' },
    Directory: jest.fn().mockImplementation((...args: unknown[]) => ({
      uri: `file:///mock-docs/${String(args[1] ?? '')}`,
      create: mockCreate,
    })),
    File: jest.fn().mockImplementation((...args: unknown[]) => ({
      uri: typeof args[0] === 'string' ? args[0] : `file:///mock-docs/mindbox-files/${String(args[1] ?? 'file')}`,
      size: 4096,
      exists: true,
      copy: mockCopy,
      delete: mockDelete,
      text: jest.fn().mockResolvedValue('col1,col2\n1,2'),
      preview: jest.fn().mockResolvedValue(undefined),
    })),
  };
});

describe('File classification & persistent attachment storage', () => {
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
});
