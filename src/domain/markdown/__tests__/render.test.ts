import { renderNoteBody } from '../render-markdown';
import {
  prepareRenderedNoteHtml,
  renderInteractiveHtmlDocument,
} from '../../../reader/template';
import { darkTheme } from '../../../theme';

describe('Markdown & HTML rendering pipeline', () => {
  it('renders headings with IDs, task lists, callouts, and wrapped tables', () => {
    const md = `# Main Title
## Sub Section

- [ ] Todo item
- [x] Done item

> [!note]
> Remember this note.

> [!gold]
> Golden tip!

| Col1 | Col2 |
|------|------|
| A    | B    |
`;

    const html = renderNoteBody({ format: 'markdown', content: md });
    expect(html).toContain('<h1 id="h-0" dir="auto">Main Title</h1>');
    expect(html).toContain('<h2 id="h-1" dir="auto">Sub Section</h2>');
    expect(html).toContain('<input type="checkbox" disabled />');
    expect(html).toContain('<input type="checkbox" checked disabled />');
    expect(html).toContain('<div class="box">');
    expect(html).toContain('<div class="gold">');
    expect(html).toContain('<div class="table-wrap"><table>');
  });

  it('cleans HTML notes and preserves safe structure without scripts', () => {
    const htmlNote = `<h1>HTML Title</h1><script>evil()</script><table><tr><th>A</th></tr></table>`;
    const html = renderNoteBody({ format: 'html', content: htmlNote });
    expect(html).not.toContain('<script');
    expect(html).toContain('<h1 id="h-0" dir="auto">HTML Title</h1>');
    expect(html).toContain('<div class="table-wrap"><table>');
  });

  it('formats fenced code blocks with syntax highlighting tokens and copy header', () => {
    const md = '```typescript\nclass ListNode<T> {\n  // pointer\n  return null;\n}\n```';
    const html = renderNoteBody({ format: 'markdown', content: md });
    expect(html).toContain('class="code-block"');
    expect(html).toContain('class="code-lang">typescript<');
    expect(html).toContain('class="tok-keyword">class<');
    expect(html).toContain('class="tok-type">ListNode<');
    expect(html).toContain('class="tok-comment">// pointer<');
  });

  it('handles HTML tables with attributes, <pre> variants, C++ fences, and [!warning] callouts', () => {
    const htmlNote = `<!DOCTYPE html><html><head><title>Hidden Title</title><style>body{color:red}</style></head><body><table class="data"><tr><th>H</th></tr><tr><td>D</td></tr></table><pre class="language-python">def f():\n  return 1</pre><svg><text>246810</text></svg></body></html>`;
    const renderedHtml = renderNoteBody({ format: 'html', content: htmlNote });
    expect(renderedHtml).not.toContain('Hidden Title');
    expect(renderedHtml).toContain('<style>body{color:red}</style>');
    expect(renderedHtml).toContain('<svg><text>246810</text></svg>');
    expect(renderedHtml).toContain('<div class="table-wrap"><table class="data">');
    expect(renderedHtml).toContain('class="code-lang">python<');
    expect(renderedHtml).toContain('class="tok-keyword">def<');

    const mdExtra = '> [!warning]\n> Watch out!\n\n```c++\nint main() { return 0; }\n```\n\n- [ ] Loose task 1\n\n- [x] Loose task 2';
    const renderedMd = renderNoteBody({ format: 'markdown', content: mdExtra });
    expect(renderedMd).toContain('<div class="gold">');
    expect(renderedMd).toContain('class="code-lang">c++<');
    expect(renderedMd).toContain('class="tok-keyword">int<');
    expect(renderedMd).toContain('data-task-index="0"');
    expect(renderedMd).toContain('data-task-index="1"');
  });

  it('prepares single-pass HTML Viewer output fast and strips only remote loaders in interactive mode', () => {
    const bigSection = '<section class="box"><h2>Item</h2><p>Content $x^2$</p></section>\n'.repeat(
      1500,
    );
    const largeHtml = `<!DOCTYPE html><html><head><style>.box{border:1px solid #444}</style><script src="https://evil.cdn/lib.js"></script><script>function toggleTab(){return 1;}</script></head><body><h1>Big HTML</h1>${bigSection}</body></html>`;

    const prepared = prepareRenderedNoteHtml(
      { title: 'Big HTML', format: 'html', content: largeHtml },
      darkTheme,
    );
    expect(prepared.stats.headings).toBeGreaterThan(100);
    expect(prepared.html).toContain('.box{border:1px solid #444}');

    const interactive = renderInteractiveHtmlDocument({
      title: 'Interactive Page',
      content: largeHtml,
    });
    expect(interactive).not.toContain('https://evil.cdn/lib.js');
    expect(interactive).toContain("connect-src 'none'");
    expect(interactive).toContain('function toggleTab(){return 1;}');
  });
});
