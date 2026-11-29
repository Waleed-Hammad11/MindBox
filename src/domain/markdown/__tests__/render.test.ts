import { renderNoteBody } from '../render-markdown';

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
});
