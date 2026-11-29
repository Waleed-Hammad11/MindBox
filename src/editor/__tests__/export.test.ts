import {
  sanitizeFilename,
  buildExportMarkdown,
  buildNotesSummaryMarkdown,
} from '../export';
import type { Highlight } from '../../data/types';

describe('Markdown export helpers', () => {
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
});
