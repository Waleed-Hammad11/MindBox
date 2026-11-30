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

  it('renders LaTeX environments, advanced commands, double-escaped delimiters, and avoids currency collisions', () => {
    const md = `
\\begin{align}
x &= \\frac{1}{2} \\\\
y &= \\mathbb{R} \\ni \\vec{v}
\\end{align}

$$f(x) = \\begin{cases} x^2 & x \\ge 0 \\\\ -x & x < 0 \\end{cases}$$

$$A = \\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}$$

Double escaped \\\\(Z\\\\) and $\\binom{n}{k} = \\lim_{x \\to 0} \\sin(x)$.
Budget range is $500/$300 or ($50, $100).
`;
    const body = renderNoteBody({ format: 'markdown', content: md });
    expect(body).toContain('class="m-row"');
    expect(body).toContain('class="m-cases"');
    expect(body).toContain('class="m-matrix"');
    expect(body).toContain('ℝ');
    expect(body).toContain('class="m-vec"');
    expect(body).toContain('class="m-binom"');
    expect(body).toContain('<span class="math-inline" dir="ltr">Z</span>');
    expect(body).toContain('$500/$300');
    expect(body).toContain('($50, $100)');

    const htmlMath = renderMathInHtml('<p>Condition $x &lt; 5$ holds.</p>');
    expect(htmlMath).toContain('<span class="math-inline" dir="ltr">x &lt; 5</span>');

    const htmlProtected = renderMathInHtml(
      '<style>.x::before { content: "$a$"; }</style><svg><text>$y^2$</text></svg><div data-val="$k$">$z^2$</div>',
    );
    expect(htmlProtected).toContain('content: "$a$"');
    expect(htmlProtected).toContain('<svg><text>$y^2$</text></svg>');
    expect(htmlProtected).toContain('data-val="$k$"');
    expect(htmlProtected).toContain('<span class="math-inline" dir="ltr">z<sup>2</sup></span>');
  });

  it('cleanly renders split-tag inline/block math without MINDBOXCODE leaks', () => {
    const inlineSplit = renderMathInHtml('<p>$a + <b>b</b> = c$</p>');
    expect(inlineSplit).toBe(
      '<p><span class="math-inline" dir="ltr">a + <b>b</b> = c</span></p>',
    );
    expect(inlineSplit).not.toContain('MINDBOX');

    const bracedAndParen = renderMathInHtml(
      '<p>\\(x + <span class="v">y</span>\\) and $$\\frac{<i>a</i>}{b}$$</p>',
    );
    expect(bracedAndParen).toContain(
      '<span class="math-inline" dir="ltr">x + <span class="v">y</span></span>',
    );
    expect(bracedAndParen).toContain(
      '<div class="math-block" dir="ltr"><span class="m-frac"><span class="m-num"><i>a</i></span><span class="m-den">b</span></span></div>',
    );
    expect(bracedAndParen).not.toContain('MINDBOX');
  });

  it('never pairs currency or math delimiters across table cells, blocks, or unbalanced tags', () => {
    expect(renderMathInHtml('<table><tr><td>$50</td><td>$100</td></tr></table>')).toBe(
      '<table><tr><td>$50</td><td>$100</td></tr></table>',
    );
    expect(renderMathInHtml('<p>$50</p><p>$100</p>')).toBe('<p>$50</p><p>$100</p>');
    expect(renderMathInHtml('<p>$$50</p><p>$$x^2$$</p>')).toBe(
      '<p>$$50</p><p><div class="math-block" dir="ltr">x<sup>2</sup></div></p>',
    );
    expect(renderMathInHtml('<td>$50</td><td>$x^2$</td>')).toBe(
      '<td>$50</td><td><span class="math-inline" dir="ltr">x<sup>2</sup></span></td>',
    );
    expect(renderMathInHtml('<b>$50</b><b>$x^2$</b>')).toBe(
      '<b>$50</b><b><span class="math-inline" dir="ltr">x<sup>2</sup></span></b>',
    );
    expect(
      renderMathInHtml(
        '<!-- $secret$ --><template>$t^2$</template><script>$s^2$</script><span data-val="$k$">$z^2$</span>$$\\$a + \\$b$$',
      ),
    ).toBe(
      '<!-- $secret$ --><template>$t^2$</template><script>$s^2$</script><span data-val="$k$"><span class="math-inline" dir="ltr">z<sup>2</sup></span></span><div class="math-block" dir="ltr">$a + $b</div>',
    );
  });
});
