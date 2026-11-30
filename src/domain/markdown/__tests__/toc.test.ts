import { renderNoteBody } from '../render-markdown';
import {
  extractTocFromHtml,
  buildTocTree,
  extractSectionMarkdown,
  extractReadablePlainText,
  computeNoteStatsFromHtml,
  stripBodyTags,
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

  it('ignores headings inside <style>, <svg>, <pre>, <code>, and comments and avoids h-0/data-id collisions', () => {
    const rawHtml = `
      <style>/* <h2>CssFake</h2> */</style>
      <svg><text>Axis</text><h2>SvgFake</h2></svg>
      <pre><code><h1>CodeFake</h1></code></pre>
      <!-- <h3>CommentFake</h3> -->
      <div id="h-0">Anchor</div>
      <h1 data-id="h-0" title="id=h-0">Real First</h1>
      <h2 id="h-2">Preset Two</h2>
      <h3></h3>
      <h3>Real Third</h3>
    `;

    const tocFromRaw = extractTocFromHtml(rawHtml);
    const renderedBody = renderNoteBody({ format: 'html', content: rawHtml });
    const tocFromRendered = extractTocFromHtml(renderedBody);

    expect(tocFromRaw).toEqual([
      { id: 'h-1', level: 1, text: 'Real First' },
      { id: 'h-2', level: 2, text: 'Preset Two' },
      { id: 'h-4', level: 3, text: 'Real Third' },
    ]);
    expect(tocFromRendered).toEqual(tocFromRaw);
    expect(renderedBody).toContain('<h1 title="id=h-0" id="h-1" dir="auto">Real First</h1>');
    expect(renderedBody).toContain('<h2 id="h-2" dir="auto">Preset Two</h2>');
    expect(renderedBody).toContain('<h3 id="h-4" dir="auto">Real Third</h3>');
  });

  it('extracts Markdown sections accurately past ~~~ fences and <style>/<svg>/<pre> blocks', () => {
    const md = `
<style>
# CssCommentLike
</style>

~~~bash
# Not a heading inside tilde fence
echo hi
~~~

<pre>
# Not a heading inside pre
</pre>

<svg>
# Not a heading inside svg
</svg>

# First Real
Intro line

## Second Real
Target body
`;
    const toc = extractTocFromHtml(renderNoteBody({ format: 'markdown', content: md }));
    expect(toc).toEqual([
      { id: 'h-0', level: 1, text: 'First Real' },
      { id: 'h-1', level: 2, text: 'Second Real' },
    ]);
    expect(extractSectionMarkdown({ format: 'markdown', content: md }, toc, 'h-1')).toBe(
      '## Second Real\nTarget body',
    );
  });

  it('separates adjacent blocks in extractReadablePlainText and computeNoteStatsFromHtml while preserving stripBodyTags', () => {
    const html = '<p>First.</p><p>Second.</p><table><tr><td>Alpha</td><td>Beta</td></tr></table><p>Line1<br/>Line2</p>';
    expect(stripBodyTags('<p>First.</p><p>Second.</p>')).toBe('First.Second.');
    expect(extractReadablePlainText('<p>First.</p><p>Second.</p>')).toBe('First. Second.');
    expect(extractReadablePlainText(html)).toBe('First. Second. Alpha Beta Line1 Line2');
    expect(computeNoteStatsFromHtml('<p>First.</p><p>Second.</p>', 0)).toEqual({
      words: 2,
      minutes: 1,
      headings: 0,
    });
    expect(computeNoteStatsFromHtml(html, 0)).toEqual({
      words: 6,
      minutes: 1,
      headings: 0,
    });
    expect(computeNoteStatsFromHtml('<p>Ignored</p>', 1, 'One two three')).toEqual({
      words: 3,
      minutes: 1,
      headings: 1,
    });
  });
});
