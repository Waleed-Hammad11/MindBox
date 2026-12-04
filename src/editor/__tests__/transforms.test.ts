import {
  wrapSelection,
  cycleHeading,
  toggleLinePrefix,
  toggleNumberedList,
  insertLink,
  insertImage,
  applyToolbarAction,
  toggleMarkdownTask,
} from '../transforms';
import { continueListOnEnter } from '../list-continuation';

describe('Editor toolbar text transforms', () => {
  it('wraps selected text or inserts placeholder at cursor for bold/italic/code', () => {
    const wrapped = wrapSelection('hello world', { start: 6, end: 11 }, '**', '**', 'bold');
    expect(wrapped.content).toBe('hello **world**');
    expect(wrapped.selection).toEqual({ start: 8, end: 13 });

    const inserted = wrapSelection('hello ', { start: 6, end: 6 }, '*', '*', 'italic');
    expect(inserted.content).toBe('hello *italic*');
    expect(inserted.selection).toEqual({ start: 7, end: 13 });

    const code = applyToolbarAction('code', 'let x', { start: 4, end: 5 });
    expect(code.content).toBe('let `x`');
  });

  it('cycles headings # -> ## -> ### -> none', () => {
    let res = cycleHeading('Title', { start: 5, end: 5 });
    expect(res.content).toBe('# Title');

    res = cycleHeading(res.content, res.selection);
    expect(res.content).toBe('## Title');

    res = cycleHeading(res.content, res.selection);
    expect(res.content).toBe('### Title');

    res = cycleHeading(res.content, res.selection);
    expect(res.content).toBe('Title');
  });

  it('toggles quote, bullet, and checkbox prefixes on single or multiple lines', () => {
    const bullet = toggleLinePrefix('first\nsecond', { start: 0, end: 12 }, '- ');
    expect(bullet.content).toBe('- first\n- second');

    const untoggled = toggleLinePrefix(bullet.content, bullet.selection, '- ');
    expect(untoggled.content).toBe('first\nsecond');

    const checkbox = applyToolbarAction('checkbox', 'task one', { start: 2, end: 2 });
    expect(checkbox.content).toBe('- [ ] task one');

    const quote = applyToolbarAction('quote', 'wise words', { start: 0, end: 10 });
    expect(quote.content).toBe('> wise words');
  });

  it('toggles sequential numbered lists', () => {
    const added = toggleNumberedList('alpha\nbeta\ngamma', { start: 0, end: 16 });
    expect(added.content).toBe('1. alpha\n2. beta\n3. gamma');

    const removed = toggleNumberedList(added.content, added.selection);
    expect(removed.content).toBe('alpha\nbeta\ngamma');
  });

  it('inserts or wraps links intelligently', () => {
    const withText = insertLink('read docs', { start: 5, end: 9 });
    expect(withText.content).toBe('read [docs](https://)');
    expect(withText.selection).toEqual({ start: 12, end: 20 });

    const withUrl = insertLink('https://example.com', { start: 0, end: 19 });
    expect(withUrl.content).toBe('[link text](https://example.com)');
    expect(withUrl.selection).toEqual({ start: 1, end: 10 });

    const atCursor = insertLink('', { start: 0, end: 0 });
    expect(atCursor.content).toBe('[link text](https://)');
  });

  it('inserts Markdown images cleanly inline or on new lines with proper alt & cursor', () => {
    // Empty document + concrete URL places cursor after inserted image
    const concrete = insertImage('', { start: 0, end: 0 }, 'mindbox-img://abc.png', '  Diagram  ');
    expect(concrete.content).toBe('![Diagram](mindbox-img://abc.png)');
    expect(concrete.selection).toEqual({
      start: concrete.content.length,
      end: concrete.content.length,
    });

    // Surrounded by non-empty text inserts clean line breaks
    const surrounded = insertImage('BeforeAfter', { start: 6, end: 6 }, 'mindbox-img://x.jpg');
    expect(surrounded.content).toBe('Before\n![image description](mindbox-img://x.jpg)\nAfter');
    expect(surrounded.selection).toEqual({ start: 48, end: 48 });

    // On an empty line between lines inserts inline without extra blank lines
    const emptyLine = insertImage('Before\n\nAfter', { start: 7, end: 7 }, 'mindbox-img://y.webp', 'Chart');
    expect(emptyLine.content).toBe('Before\n![Chart](mindbox-img://y.webp)\nAfter');

    // Uses selected text as alt when altText is omitted
    const selectedAlt = insertImage('circuit', { start: 0, end: 7 }, 'mindbox-img://z.png');
    expect(selectedAlt.content).toBe('![circuit](mindbox-img://z.png)');

    // Toolbar fallback inserts template URL and selects alt text
    const template = applyToolbarAction('image', 'Hello', { start: 5, end: 5 });
    expect(template.content).toBe('Hello\n![image description](https://)');
    expect(template.selection).toEqual({ start: 8, end: 25 });
  });
});

describe('List continuation (FR-14)', () => {
  it('continues bullet, numbered, and checkbox lists on Enter', () => {
    const bullet = continueListOnEnter('- first item', '- first item\n');
    expect(bullet?.content).toBe('- first item\n- ');
    expect(bullet?.selection).toEqual({ start: 15, end: 15 });

    const numbered = continueListOnEnter('1. step one', '1. step one\n');
    expect(numbered?.content).toBe('1. step one\n2. ');
    expect(numbered?.selection).toEqual({ start: 15, end: 15 });

    const checked = continueListOnEnter('- [x] done task', '- [x] done task\n');
    expect(checked?.content).toBe('- [x] done task\n- [ ] ');
    expect(checked?.selection).toEqual({ start: 22, end: 22 });
  });

  it('ends the list when pressing Enter on an empty list item', () => {
    const emptyBullet = continueListOnEnter('- item\n- ', '- item\n- \n');
    expect(emptyBullet?.content).toBe('- item\n');
    expect(emptyBullet?.selection).toEqual({ start: 7, end: 7 });

    const emptyNumbered = continueListOnEnter('1. item\n2. ', '1. item\n2. \n');
    expect(emptyNumbered?.content).toBe('1. item\n');

    const emptyCheckbox = continueListOnEnter('- [ ] ', '- [ ] \n');
    expect(emptyCheckbox?.content).toBe('');
    expect(emptyCheckbox?.selection).toEqual({ start: 0, end: 0 });
  });

  it('preserves indentation and ignores non-list newlines', () => {
    const nested = continueListOnEnter('  * nested', '  * nested\n');
    expect(nested?.content).toBe('  * nested\n  * ');

    expect(continueListOnEnter('plain paragraph', 'plain paragraph\n')).toBeNull();
  });

  it('toggles specific Markdown task checkboxes while ignoring code fences', () => {
    const md = [
      '# Tasks',
      '- [ ] First task',
      '```markdown',
      '- [ ] Not a real task',
      '```',
      '',
      '- [x] Second real task',
      '1. [ ] Numbered task',
    ].join('\n');

    const step1 = toggleMarkdownTask(md, 0, true);
    expect(step1).toContain('- [x] First task');
    expect(step1).toContain('- [ ] Not a real task');

    const step2 = toggleMarkdownTask(step1, 1, false);
    expect(step2).toContain('- [ ] Second real task');

    const step3 = toggleMarkdownTask(step2, 2, true);
    expect(step3).toContain('1. [x] Numbered task');
  });
});
