import { renderLatexExpr, renderMathInHtml, renderLatexToPlainText } from '../math';
import { renderNoteBody, renderCommentToHtml } from '../render-markdown';

describe('Offline LaTeX math renderer', () => {
  it('renders fractions, roots, bars, subscripts, superscripts, and Greek symbols', () => {
    const expr = renderLatexExpr('\\frac{a}{b} + \\sqrt{x^2} + \\bar{x}_i \\le \\infty');
    expect(expr).toContain('class="m-frac"');
    expect(expr).toContain('<sup>2</sup>');
    expect(expr).toContain('<sub>i</sub>');
    expect(expr).toContain('class="m-bar"');
    expect(expr).toContain('≤ ∞');
  });

  it('renders $...$, $$...$$, \\(...\\), and \\[...\\] in Markdown, HTML, and comments', () => {
    const input =
      '<p>Inline $x^2$ and \\(Y\\) and price $50.</p><pre><code>$not_math$</code></pre>$$\\sum_{i=1}^n i$$ \\[\\alpha + \\beta\\]';
    const out = renderMathInHtml(input);
    expect(out).toContain('<span class="math-inline" dir="ltr">x<sup>2</sup></span>');
    expect(out).toContain('<span class="math-inline" dir="ltr">Y</span>');
    expect(out).toContain('price $50.');
    expect(out).toContain('<code>$not_math$</code>');
    expect(out).toContain('<div class="math-block" dir="ltr">∑<sub>i=1</sub><sup>n</sup> i</div>');
    expect(out).toContain('<div class="math-block" dir="ltr">α + β</div>');

    const mdBody = renderNoteBody({
      format: 'markdown',
      content: 'المحور الأفقي \\(X\\) والمحور الرأسي \\(Y\\).',
    });
    expect(mdBody).toContain('<span class="math-inline" dir="ltr">X</span>');
    expect(mdBody).toContain('<span class="math-inline" dir="ltr">Y</span>');

    const commentHtml = renderCommentToHtml('Check \\(X\\) and $\\frac{1}{2}$');
    expect(commentHtml).toContain('<span class="math-inline" dir="ltr">X</span>');
    expect(commentHtml).toContain('class="m-frac"');
    expect(renderLatexToPlainText('\\frac{a}{b} + \\alpha')).toBe('(a)/(b) + α');
  });
});
