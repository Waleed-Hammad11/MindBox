import { cleanNoteHtml, renderNoteToHTML } from '../preview-fallback';
import { darkTheme } from '../../theme';

describe('Preview HTML cleaner & renderer', () => {
  it('strips scripts, iframes, forms, event handlers, and javascript: links', () => {
    const dirty = `
      <h1>Safe</h1>
      <script>alert(1)</script>
      <iframe src="https://evil.com"></iframe>
      <form><input /></form>
      <p onclick="alert(2)">Click</p>
      <a href="javascript:alert(3)">Bad link</a>
      <a href="https://example.com">Good link</a>
    `;
    const cleaned = cleanNoteHtml(dirty);
    expect(cleaned).not.toContain('<script');
    expect(cleaned).not.toContain('<iframe');
    expect(cleaned).not.toContain('<form');
    expect(cleaned).not.toContain('onclick');
    expect(cleaned).not.toContain('javascript:');
    expect(cleaned).toContain('https://example.com');
  });

  it('renders Markdown callouts, tables, and RTL dir attribute', () => {
    const html = renderNoteToHTML(
      {
        title: 'ملاحظة',
        format: 'markdown',
        content: '> [!note]\n> مهم\n\n| A | B |\n|---|---|\n| 1 | 2 |',
      },
      darkTheme,
      { direction: 'rtl', fontSize: 110 },
    );
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('<div class="box">');
    expect(html).toContain('<div class="table-wrap">');
  });
});
