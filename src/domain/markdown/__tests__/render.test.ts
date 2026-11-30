import { renderNoteBody } from '../render-markdown';
import { enhanceCodeBlocks } from '../highlight-code';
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

  it('protects <style>, <svg>, <pre>, <code>, and attributes from table wrapping and ==highlight== leaks', () => {
    const htmlNote = `
      <style>.x::before { content: "<table>==css==</table>"; }</style>
      <svg><text><table>==svg==</table></text></svg>
      <div title="<table>">Attr safe</div>
      <table class="data" title="a>b"><tr><th>H</th></tr></table>
    `;
    const renderedHtml = renderNoteBody({ format: 'html', content: htmlNote });
    expect(renderedHtml).toContain('content: "<table>==css==</table>"');
    expect(renderedHtml).toContain('<svg><text><table>==svg==</table></text></svg>');
    expect(renderedHtml).toContain('<div title="&lt;table&gt;">Attr safe</div>');
    expect(renderedHtml).not.toContain('<div class="table-wrap"><table"');
    expect(renderedHtml).toContain('<div class="table-wrap"><table class="data" title="a&gt;b">');

    const md = [
      '==hello **world**== and [link](https://example.com/?q===1==)',
      '',
      '`==code==`',
      '',
      '```html',
      '<table><tr><td>==fence==</td></tr></table>',
      '```',
    ].join('\n');
    const renderedMd = renderNoteBody({ format: 'markdown', content: md });
    expect(renderedMd).toContain('<mark class="md-hl" data-color="yellow">hello <strong>world</strong></mark>');
    expect(renderedMd).toContain('href="https://example.com/?q===1=="');
    expect(renderedMd).toContain('<code>==code==</code>');
    expect(renderedMd).not.toContain('<mark class="md-hl" data-color="yellow">1</mark>');
    expect(renderedMd).not.toContain('<mark class="md-hl" data-color="yellow">code</mark>');
  });

  it('supports explicit autoDir/direction options and avoids data-id and h-0 ID collisions', () => {
    const md = '# First\n\n> [!note]\n> Callout text';
    const noAutoDir = renderNoteBody({ format: 'markdown', content: md }, { autoDir: false });
    expect(noAutoDir).toContain('<h1 id="h-0">First</h1>');
    expect(noAutoDir).toContain('<p>Callout text</p>');
    expect(noAutoDir).not.toContain('dir="auto"');

    const rtlBody = renderNoteBody({ format: 'markdown', content: md }, { direction: 'rtl' });
    expect(rtlBody).toContain('<h1 id="h-0" dir="rtl">First</h1>');
    expect(rtlBody).toContain('<p dir="rtl">Callout text</p>');

    const htmlWithCollision = '<p id="h-0">Existing</p><h1 title="id=h-0">Heading</h1>';
    const rendered = renderNoteBody({ format: 'html', content: htmlWithCollision });
    expect(rendered).toContain('<h1 title="id=h-0" id="h-1" dir="auto">Heading</h1>');
  });

  it('guards enhanceCodeBlocks against token span explosion on huge code blocks while keeping Copy header', () => {
    const hugeCode = 'const x = 123;\n'.repeat(2500); // > 25,000 chars
    const normalCode = 'const ok = 42;';
    const input = `<pre><code class="language-ts">${hugeCode}</code></pre><pre><code class="language-ts">${normalCode}</code></pre>`;
    const out = enhanceCodeBlocks(input);

    expect(out).toContain('class="code-copy-btn"');
    const blocks = out.split('<div class="code-block">').slice(1);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).not.toContain('class="tok-');
    expect(blocks[0]).toContain('const x = 123;');
    expect(blocks[1]).toContain('class="tok-keyword">const<');
    expect(blocks[1]).toContain('class="tok-number">42<');

    // Cumulative > 100,000 chars budget check across multiple 20k blocks
    const medium = 'let v = 99;\n'.repeat(1700); // ~20,400 chars
    const manyInput = Array.from({ length: 6 }, () => `<pre><code class="language-js">${medium}</code></pre>`).join('');
    const manyOut = enhanceCodeBlocks(manyInput);
    const manyBlocks = manyOut.split('<div class="code-block">').slice(1);
    expect(manyBlocks).toHaveLength(6);
    expect(manyBlocks[0]).toContain('class="tok-keyword">let<');
    expect(manyBlocks[5]).not.toContain('class="tok-');
  });
});
