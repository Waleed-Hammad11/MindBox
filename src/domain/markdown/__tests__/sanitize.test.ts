import {
  cleanHtml,
  collectExplicitElementIds,
  getHtmlTagAttr,
  maskHtmlBlocks,
  restoreHtmlBlocks,
} from '../sanitize';

describe('HTML sanitizer (FR-21, FR-22, Section 10)', () => {
  it('removes scripts, iframes, forms, event handlers, external images, and javascript: links', () => {
    const dirty = `
      <h1>Lecture</h1>
      <script>alert("xss")</script>
      <iframe src="https://evil.com"></iframe>
      <form action="/steal"><input type="text" /></form>
      <img src="https://remote.example/pic.png" />
      <p onclick="hack()">Text</p>
      <a href="javascript:alert(1)">Bad</a>
      <a href="https://example.com">Good</a>
    `;

    const clean = cleanHtml(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('<iframe');
    expect(clean).not.toContain('<form');
    expect(clean).not.toContain('<img');
    expect(clean).not.toContain('onclick');
    expect(clean).not.toContain('javascript:');
    expect(clean).toContain('<h1>Lecture</h1>');
    expect(clean).toContain('href="https://example.com"');
  });

  it('preserves safe inline HTML allowed inside Markdown (FR-22)', () => {
    const safe =
      '<div class="box"><p><span dir="rtl">مهم</span> <mark data-color="yellow">highlighted</mark></p></div><details><summary>More</summary><p>Inside</p></details>';
    const clean = cleanHtml(safe);
    expect(clean).toContain('<div class="box">');
    expect(clean).toContain('<span dir="rtl">مهم</span>');
    expect(clean).toContain('<mark data-color="yellow">highlighted</mark>');
    expect(clean).toContain('<details><summary>More</summary>');
  });

  it('strips head/title leaks while preserving offline styles, SVG diagrams, HTML5 tags, and data images', () => {
    const html = `
      <head>
        <title>DoNotLeak</title>
        <style>.card { display: grid; background: url("https://evil.com/bg.png"); }</style>
      </head>
      <body>
        <section class="card" style="padding: 12px; color: red;">
          <svg viewBox="0 0 100 40"><text x="10" y="20">ChartLabel</text><script>evilSvg()</script></svg>
          <img src="https://evil.example/tracker.png" />
          <img src="data:image/png;base64,iVBORw0KGgo=" alt="Offline diagram" />
        </section>
      </body>
    `;
    const clean = cleanHtml(html);
    expect(clean).not.toContain('DoNotLeak');
    expect(clean).not.toContain('evilSvg');
    expect(clean).not.toContain('https://evil.com/bg.png');
    expect(clean).not.toContain('evil.example');
    expect(clean).toContain('<style>.card { display: grid; background: none; }</style>');
    expect(clean).toContain('<section class="card" style="padding:12px;color:red">');
    expect(clean).toContain('<svg viewbox="0 0 100 40"><text x="10" y="20">ChartLabel</text></svg>');
    expect(clean).toContain('data:image/png;base64,iVBORw0KGgo=');
  });

  it('masks and restores protected HTML blocks case-insensitively and parses exact id attributes', () => {
    const html = `
      <!-- <h2>Commented</h2> -->
      <STYLE>.x { content: "<table>"; }</STYLE>
      <Svg viewBox="0 0 10 10"><text title="a>b">SvgChart</text></Svg>
      <Script>var h1 = "<h1>JS</h1>";</Script>
      <TEMPLATE><div>$x$</div></TEMPLATE>
      <PRE><code>==raw==</code></PRE>
      <div data-id="h-0" title="id=fake" id="real-id">Body</div>
    `;
    const { masked, blocks } = maskHtmlBlocks(html);
    expect(blocks).toHaveLength(6);
    expect(masked).not.toContain('Commented');
    expect(masked).not.toContain('<table>');
    expect(masked).not.toContain('SvgChart');
    expect(masked).not.toContain('<h1>JS</h1>');
    expect(masked).not.toContain('$x$');
    expect(masked).not.toContain('==raw==');
    expect(restoreHtmlBlocks(masked, blocks)).toBe(html);

    const noCode = maskHtmlBlocks(html, { includeCode: false });
    expect(noCode.blocks).toHaveLength(5);
    expect(noCode.masked).toContain('<PRE><code>==raw==</code></PRE>');

    expect(getHtmlTagAttr(' data-id="h-0" title="id=fake"', 'id')).toBeNull();
    expect(getHtmlTagAttr(' data-id="h-0" id="real-id"', 'id')).toBe('real-id');
    expect(Array.from(collectExplicitElementIds(masked))).toEqual(['real-id']);
  });
});
