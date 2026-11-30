const GREEK_AND_SYMBOLS: Record<string, string> = {
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  iota: 'ι',
  kappa: 'κ',
  lambda: 'λ',
  mu: 'μ',
  nu: 'ν',
  xi: 'ξ',
  pi: 'π',
  rho: 'ρ',
  sigma: 'σ',
  tau: 'τ',
  upsilon: 'υ',
  phi: 'φ',
  chi: 'χ',
  psi: 'ψ',
  omega: 'ω',
  Gamma: 'Γ',
  Delta: 'Δ',
  Theta: 'Θ',
  Lambda: 'Λ',
  Xi: 'Ξ',
  Pi: 'Π',
  Sigma: 'Σ',
  Phi: 'Φ',
  Psi: 'Ψ',
  Omega: 'Ω',
  le: '≤',
  leq: '≤',
  ge: '≥',
  geq: '≥',
  neq: '≠',
  ne: '≠',
  approx: '≈',
  equiv: '≡',
  sim: '∼',
  pm: '±',
  mp: '∓',
  times: '×',
  div: '÷',
  cdot: '·',
  sum: '∑',
  prod: '∏',
  int: '∫',
  infty: '∞',
  partial: '∂',
  nabla: '∇',
  to: '→',
  rightarrow: '→',
  leftarrow: '←',
  leftrightarrow: '↔',
  Rightarrow: '⇒',
  Leftarrow: '⇐',
  Leftrightarrow: '⇔',
  in: '∈',
  notin: '∉',
  subset: '⊂',
  subseteq: '⊆',
  cup: '∪',
  cap: '∩',
  forall: '∀',
  exists: '∃',
  therefore: '∴',
  because: '∵',
  degree: '°',
  ldots: '…',
  cdots: '⋯',
  vdots: '⋮',
  ddots: '⋱',
  implies: '⇒',
  iff: '⇔',
  mapsto: '↦',
  propto: '∝',
  perp: '⊥',
  parallel: '∥',
  angle: '∠',
  triangle: '△',
  emptyset: '∅',
  varnothing: '∅',
  square: '□',
  langle: '⟨',
  rangle: '⟩',
  lfloor: '⌊',
  rfloor: '⌋',
  lceil: '⌈',
  rceil: '⌉',
  quad: '  ',
  qquad: '    ',
};

const BLACKBOARD_SYMBOLS: Record<string, string> = {
  R: 'ℝ',
  N: 'ℕ',
  Z: 'ℤ',
  Q: 'ℚ',
  C: 'ℂ',
  P: 'ℙ',
  E: '𝔼',
};

const MATH_OPERATORS = new Set([
  'lim',
  'max',
  'min',
  'sup',
  'inf',
  'log',
  'ln',
  'exp',
  'sin',
  'cos',
  'tan',
  'cot',
  'sec',
  'csc',
  'arcsin',
  'arccos',
  'arctan',
  'det',
  'gcd',
  'mod',
  'arg',
  'deg',
  'dim',
  'ker',
  'Pr',
]);

const SUPPORTED_ENVS = new Set([
  'align',
  'align*',
  'aligned',
  'equation',
  'equation*',
  'gather',
  'gather*',
  'gathered',
  'cases',
  'matrix',
  'pmatrix',
  'bmatrix',
  'vmatrix',
]);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function readBracedGroup(
  src: string,
  startIdx: number,
): { content: string; nextIdx: number } {
  if (src[startIdx] !== '{') {
    const ch = src[startIdx] ?? '';
    return { content: ch, nextIdx: startIdx + (ch ? 1 : 0) };
  }
  let depth = 0;
  let i = startIdx;
  while (i < src.length) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) {
        return { content: src.slice(startIdx + 1, i), nextIdx: i + 1 };
      }
    }
    i++;
  }
  return { content: src.slice(startIdx + 1), nextIdx: src.length };
}

function splitMatrixCells(row: string): string[] {
  const cells: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (ch === '{') depth++;
    else if (ch === '}' && depth > 0) depth--;
    else if (ch === '&' && depth === 0 && row[i - 1] !== '\\') {
      cells.push(row.slice(start, i).trim());
      start = i + 1;
    }
  }
  cells.push(row.slice(start).trim());
  return cells;
}

function splitEnvironmentRows(body: string): string[] {
  const rows: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < body.length - 1; i++) {
    const ch = body[i];
    if (ch === '{') depth++;
    else if (ch === '}' && depth > 0) depth--;
    else if (ch === '\\' && body[i + 1] === '\\' && depth === 0) {
      rows.push(body.slice(start, i).trim());
      i++;
      start = i + 1;
    }
  }
  const tail = body.slice(start).trim();
  if (tail) rows.push(tail);
  return rows;
}

function renderEnvironment(envName: string, body: string): string {
  const rows = splitEnvironmentRows(body);

  if (envName === 'cases') {
    const rowHtml = rows
      .map((row) => {
        const cols = splitMatrixCells(row)
          .map((cell) => `<span>${renderLatexExpr(cell)}</span>`)
          .join('<span class="m-case-gap"> </span>');
        return `<div class="m-row">${cols}</div>`;
      })
      .join('');
    return `<span class="m-cases"><span class="m-brace">{</span><span class="m-rows">${rowHtml}</span></span>`;
  }

  if (
    envName === 'matrix' ||
    envName === 'pmatrix' ||
    envName === 'bmatrix' ||
    envName === 'vmatrix'
  ) {
    const leftDelim =
      envName === 'pmatrix'
        ? '('
        : envName === 'bmatrix'
          ? '['
          : envName === 'vmatrix'
            ? '|'
            : '';
    const rightDelim =
      envName === 'pmatrix'
        ? ')'
        : envName === 'bmatrix'
          ? ']'
          : envName === 'vmatrix'
            ? '|'
            : '';
    const rowHtml = rows
      .map((row) => {
        const cols = splitMatrixCells(row)
          .map((cell) => `<span class="m-cell">${renderLatexExpr(cell)}</span>`)
          .join('');
        return `<div class="m-mrow">${cols}</div>`;
      })
      .join('');
    return `<span class="m-matrix">${leftDelim ? `<span class="m-delim">${leftDelim}</span>` : ''}<span class="m-mgrid">${rowHtml}</span>${rightDelim ? `<span class="m-delim">${rightDelim}</span>` : ''}</span>`;
  }

  // align, equation, gather, etc.
  return rows
    .map((row) => {
      const cleanedRow = splitMatrixCells(row)
        .map((part) => renderLatexExpr(part))
        .join(' ');
      return `<div class="m-row">${cleanedRow}</div>`;
    })
    .join('');
}

/**
 * Converts a safe subset of LaTeX math expressions into semantic HTML spans
 * without external fonts or network requests.
 */
export function renderLatexExpr(latex: string): string {
  let out = '';
  let i = 0;

  while (i < latex.length) {
    const ch = latex[i];

    if (ch === '\\') {
      let end = i + 1;
      while (end < latex.length && /[A-Za-z]/.test(latex[end])) {
        end++;
      }
      const cmd = latex.slice(i + 1, end);

      if (!cmd) {
        const nextCh = latex[i + 1] ?? '\\';
        if (nextCh === '\\') {
          out += '<br />';
        } else if (nextCh === ' ' || nextCh === ',' || nextCh === ';' || nextCh === ':') {
          out += ' ';
        } else if (nextCh === '|') {
          out += '∥';
        } else {
          out += escapeHtml(nextCh);
        }
        i += 2;
        continue;
      }

      if (cmd === 'begin') {
        while (latex[end] === ' ') end++;
        const env = readBracedGroup(latex, end);
        const envName = env.content.trim();
        const endToken = `\\end{${envName}}`;
        const closeIdx = latex.indexOf(endToken, env.nextIdx);
        if (closeIdx !== -1 && SUPPORTED_ENVS.has(envName)) {
          const innerBody = latex.slice(env.nextIdx, closeIdx);
          out += renderEnvironment(envName, innerBody);
          i = closeIdx + endToken.length;
          continue;
        }
      }

      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        while (latex[end] === ' ') end++;
        const num = readBracedGroup(latex, end);
        let denStart = num.nextIdx;
        while (latex[denStart] === ' ') denStart++;
        const den = readBracedGroup(latex, denStart);
        out += `<span class="m-frac"><span class="m-num">${renderLatexExpr(num.content)}</span><span class="m-den">${renderLatexExpr(den.content)}</span></span>`;
        i = den.nextIdx;
        continue;
      }

      if (cmd === 'binom') {
        while (latex[end] === ' ') end++;
        const top = readBracedGroup(latex, end);
        let botStart = top.nextIdx;
        while (latex[botStart] === ' ') botStart++;
        const bot = readBracedGroup(latex, botStart);
        out += `<span class="m-binom">(<span class="m-frac m-binom-inner"><span class="m-num-plain">${renderLatexExpr(top.content)}</span><span class="m-den-plain">${renderLatexExpr(bot.content)}</span></span>)</span>`;
        i = bot.nextIdx;
        continue;
      }

      if (cmd === 'sqrt') {
        while (latex[end] === ' ') end++;
        let indexHtml = '';
        if (latex[end] === '[') {
          const closeBracket = latex.indexOf(']', end + 1);
          if (closeBracket !== -1) {
            indexHtml = `<sup>${renderLatexExpr(latex.slice(end + 1, closeBracket))}</sup>`;
            end = closeBracket + 1;
            while (latex[end] === ' ') end++;
          }
        }
        const body = readBracedGroup(latex, end);
        out += `<span class="m-sqrt">${indexHtml}√<span class="m-rad">${renderLatexExpr(body.content)}</span></span>`;
        i = body.nextIdx;
        continue;
      }

      if (cmd === 'bar' || cmd === 'overline') {
        while (latex[end] === ' ') end++;
        const body = readBracedGroup(latex, end);
        out += `<span class="m-bar">${renderLatexExpr(body.content)}</span>`;
        i = body.nextIdx;
        continue;
      }

      if (cmd === 'hat' || cmd === 'widehat') {
        while (latex[end] === ' ') end++;
        const body = readBracedGroup(latex, end);
        out += `<span class="m-hat">${renderLatexExpr(body.content)}</span>`;
        i = body.nextIdx;
        continue;
      }

      if (cmd === 'vec') {
        while (latex[end] === ' ') end++;
        const body = readBracedGroup(latex, end);
        out += `<span class="m-vec">${renderLatexExpr(body.content)}⃗</span>`;
        i = body.nextIdx;
        continue;
      }

      if (cmd === 'dot' || cmd === 'ddot' || cmd === 'tilde') {
        while (latex[end] === ' ') end++;
        const body = readBracedGroup(latex, end);
        const accent = cmd === 'dot' ? '̇' : cmd === 'ddot' ? '̈' : '̃';
        out += `${renderLatexExpr(body.content)}${accent}`;
        i = body.nextIdx;
        continue;
      }

      if (cmd === 'mathbb') {
        while (latex[end] === ' ') end++;
        const body = readBracedGroup(latex, end);
        const mapped = body.content
          .split('')
          .map((c) => BLACKBOARD_SYMBOLS[c] ?? escapeHtml(c))
          .join('');
        out += `<span class="m-bb">${mapped}</span>`;
        i = body.nextIdx;
        continue;
      }

      if (
        cmd === 'text' ||
        cmd === 'textrm' ||
        cmd === 'mathrm' ||
        cmd === 'mathbf' ||
        cmd === 'boldsymbol' ||
        cmd === 'mathit'
      ) {
        while (latex[end] === ' ') end++;
        const body = readBracedGroup(latex, end);
        const cls = cmd === 'mathbf' || cmd === 'boldsymbol' ? 'm-bold' : 'm-text';
        out += `<span class="${cls}">${escapeHtml(body.content)}</span>`;
        i = body.nextIdx;
        continue;
      }

      if (cmd === 'left' || cmd === 'right' || cmd === 'displaystyle') {
        i = end;
        continue;
      }

      if (MATH_OPERATORS.has(cmd)) {
        out += `<span class="m-op">${escapeHtml(cmd)}</span>`;
        i = end;
        continue;
      }

      if (cmd in GREEK_AND_SYMBOLS) {
        out += GREEK_AND_SYMBOLS[cmd];
        i = end;
        continue;
      }

      out += escapeHtml(cmd);
      i = end;
      continue;
    }

    if (ch === '^' || ch === '_') {
      const tag = ch === '^' ? 'sup' : 'sub';
      const body = readBracedGroup(latex, i + 1);
      out += `<${tag}>${renderLatexExpr(body.content)}</${tag}>`;
      i = body.nextIdx;
      continue;
    }

    if (ch === '{' || ch === '}') {
      i++;
      continue;
    }

    out += escapeHtml(ch);
    i++;
  }

  return out;
}

/**
 * Renders a plain-text LaTeX expression to Unicode-friendly plain text
 * (used by native comment cards in NotesPanel).
 */
export function renderLatexToPlainText(latex: string): string {
  const html = renderLatexExpr(latex);
  return html
    .replace(
      /<span class="m-frac"><span class="m-num">([\s\S]*?)<\/span><span class="m-den">([\s\S]*?)<\/span><\/span>/g,
      '($1)/($2)',
    )
    .replace(/<span class="m-num-plain">([\s\S]*?)<\/span><span class="m-den-plain">([\s\S]*?)<\/span>/g, '$1, $2')
    .replace(/<sup>([\s\S]*?)<\/sup>/g, '^($1)')
    .replace(/<sub>([\s\S]*?)<\/sub>/g, '_($1)')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/div><div class="m-(?:row|mrow)">/g, '\n')
    .replace(/<\/span><span class="m-cell">/g, '  ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function replaceMathDelimiters(
  input: string,
  onBlock: (expr: string) => string,
  onInline: (expr: string) => string,
): string {
  // Display math: $$...$$, \[...\], and \\[...\\]
  let out = input.replace(/\$\$([\s\S]{1,4000}?)\$\$/g, (_m, expr: string) => {
    const trimmed = expr.trim();
    return trimmed ? onBlock(trimmed) : _m;
  });

  out = out.replace(/\\\\\[([\s\S]{1,4000}?)\\\\\]/g, (_m, expr: string) => {
    const trimmed = expr.trim();
    return trimmed ? onBlock(trimmed) : _m;
  });

  out = out.replace(/\\\[([\s\S]{1,4000}?)\\\]/g, (_m, expr: string) => {
    const trimmed = expr.trim();
    return trimmed ? onBlock(trimmed) : _m;
  });

  // Bare LaTeX display environments (\begin{align}...\end{align}, cases, matrix, equation)
  out = out.replace(
    /\\begin\{(align\*?|aligned|equation\*?|gather\*?|gathered|cases|matrix|pmatrix|bmatrix|vmatrix)\}([\s\S]{1,4000}?)\\end\{\1\}/g,
    (full) => onBlock(full.trim()),
  );

  // Inline math: \\(...\\) and \(...\)
  out = out.replace(/\\\\\(([^\n]{1,300}?)\\\\\)/g, (_m, expr: string) => {
    const trimmed = expr.trim();
    return trimmed ? onInline(trimmed) : _m;
  });

  out = out.replace(/\\\(([^\n]{1,300}?)\\\)/g, (_m, expr: string) => {
    const trimmed = expr.trim();
    return trimmed ? onInline(trimmed) : _m;
  });

  // Inline math: $...$ (avoid matching currency like $50, $50/$100, or ($50, $100))
  out = out.replace(
    /(^|[^\\$])\$(?!\s)([^\n$]{1,300}?)(?<!\s)\$/g,
    (full, prefix: string, expr: string) => {
      const trimmed = expr.trim();
      if (
        /^\d+(?:[.,]\d+)?(?:[,;:/)\]]|\s+(?:and|or|to|per|USD|EUR|EGP)\b|$)/i.test(
          trimmed,
        )
      ) {
        return full;
      }
      return `${prefix}${onInline(trimmed)}`;
    },
  );

  return out;
}

/**
 * Extracts math expressions BEFORE markdown-it runs so markdown-it does not
 * strip backslashes from \(...\) or \[...\]. Code fences & inline code are preserved.
 */
export function extractMathFromMarkdown(source: string): {
  masked: string;
  renderedSegments: string[];
} {
  const preservedCode: string[] = [];
  const codeMasked = source
    .replace(/(```|~~~)[\s\S]*?\1/g, (block) => {
      const token = `@@MINDBOX_MDCODE_${preservedCode.length}@@`;
      preservedCode.push(block);
      return token;
    })
    .replace(/`[^`\n]+`/g, (inline) => {
      const token = `@@MINDBOX_MDCODE_${preservedCode.length}@@`;
      preservedCode.push(inline);
      return token;
    });

  const renderedSegments: string[] = [];
  const mathMasked = replaceMathDelimiters(
    codeMasked,
    (expr) => {
      const idx = renderedSegments.length;
      renderedSegments.push(
        `<div class="math-block" dir="ltr">${renderLatexExpr(expr)}</div>`,
      );
      return `@@MINDBOX_MATH_${idx}@@`;
    },
    (expr) => {
      const idx = renderedSegments.length;
      renderedSegments.push(
        `<span class="math-inline" dir="ltr">${renderLatexExpr(expr)}</span>`,
      );
      return `@@MINDBOX_MATH_${idx}@@`;
    },
  );

  const restoredCode = mathMasked.replace(
    /@@MINDBOX_MDCODE_(\d+)@@/g,
    (_m, idx: string) => preservedCode[parseInt(idx, 10)] ?? '',
  );

  return { masked: restoredCode, renderedSegments };
}

export function restoreMathPlaceholders(
  html: string,
  renderedSegments: string[],
): string {
  if (renderedSegments.length === 0) return html;
  return html.replace(/@@MINDBOX_MATH_(\d+)@@/g, (_m, idx: string) => {
    return renderedSegments[parseInt(idx, 10)] ?? '';
  });
}

function unescapeBasicEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/**
 * Replaces $$...$$, \[...\], \(...\), and $...$ math expressions in HTML while
 * preserving <pre>, <code>, <style>, <svg> blocks and raw HTML tag attributes untouched.
 */
export function renderMathInHtml(html: string): string {
  const preserved: string[] = [];
  const masked = html
    .replace(/<(pre|code|style|svg)\b[\s\S]*?<\/\1>/gi, (block) => {
      const token = `__MINDBOX_CODE_${preserved.length}__`;
      preserved.push(block);
      return token;
    })
    .replace(/<[^>]+>/g, (tag) => {
      const token = `__MINDBOX_CODE_${preserved.length}__`;
      preserved.push(tag);
      return token;
    });

  const withMath = replaceMathDelimiters(
    masked,
    (expr) => `<div class="math-block" dir="ltr">${renderLatexExpr(unescapeBasicEntities(expr))}</div>`,
    (expr) => `<span class="math-inline" dir="ltr">${renderLatexExpr(unescapeBasicEntities(expr))}</span>`,
  );

  return withMath.replace(/__MINDBOX_CODE_(\d+)__/g, (_m, idx: string) => {
    return preserved[parseInt(idx, 10)] ?? '';
  });
}
