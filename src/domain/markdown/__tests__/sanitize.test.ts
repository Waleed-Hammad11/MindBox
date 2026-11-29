import { cleanHtml } from '../sanitize';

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

  it('strips head/svg text leaks while allowing offline base64 data images', () => {
    const html = `
      <head><title>DoNotLeak</title></head>
      <svg><text>999888</text></svg>
      <img src="https://evil.example/tracker.png" />
      <img src="data:image/png;base64,iVBORw0KGgo=" alt="Offline diagram" />
    `;
    const clean = cleanHtml(html);
    expect(clean).not.toContain('DoNotLeak');
    expect(clean).not.toContain('999888');
    expect(clean).not.toContain('evil.example');
    expect(clean).toContain('data:image/png;base64,iVBORw0KGgo=');
  });
});
