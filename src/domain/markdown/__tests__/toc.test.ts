import { renderNoteBody } from '../render-markdown';
import {
  extractTocFromHtml,
  buildTocTree,
  extractSectionMarkdown,
} from '../toc';

describe('TOC extraction, tree builder & section copy (FR-40)', () => {
  it('extracts h1-h3 headings including Arabic, ignoring h4+', () => {
    const md = `# Introduction
## هياكل البيانات
### Linked Lists
#### Implementation Detail
## Summary &amp; Next`;

    const body = renderNoteBody({ format: 'markdown', content: md });
    const toc = extractTocFromHtml(body);

    expect(toc).toEqual([
      { id: 'h-0', level: 1, text: 'Introduction' },
      { id: 'h-1', level: 2, text: 'هياكل البيانات' },
      { id: 'h-2', level: 3, text: 'Linked Lists' },
      { id: 'h-3', level: 2, text: 'Summary & Next' },
    ]);

    const tree = buildTocTree(toc);
    expect(tree).toHaveLength(1);
    expect(tree[0].children).toHaveLength(2);
    expect(tree[0].children[0].children).toHaveLength(1);
  });

  it('extracts Markdown section up to next same-level heading', () => {
    const md = `# Intro
Hello
## Part A
Detail A
### Nested A1
More A1
## Part B
Detail B`;

    const toc = extractTocFromHtml(renderNoteBody({ format: 'markdown', content: md }));
    const sectionA = extractSectionMarkdown({ format: 'markdown', content: md }, toc, 'h-1');
    expect(sectionA).toBe('## Part A\nDetail A\n### Nested A1\nMore A1');
  });
});
