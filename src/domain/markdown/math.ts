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
};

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
        out += nextCh === ' ' || nextCh === ',' || nextCh === ';' ? ' ' : escapeHtml(nextCh);
        i += 2;
        continue;
      }

      if (cmd === 'frac') {
        while (latex[end] === ' ') end++;
        const num = readBracedGroup(latex, end);
        let denStart = num.nextIdx;
        while (latex[denStart] === ' ') denStart++;
        const den = readBracedGroup(latex, denStart);
        out += `<span class="m-frac"><span class="m-num">${renderLatexExpr(num.content)}</span><span class="m-den">${renderLatexExpr(den.content)}</span></span>`;
        i = den.nextIdx;
        continue;
      }

      if (cmd === 'sqrt') {
        while (latex[end] === ' ') end++;
        const body = readBracedGroup(latex, end);
        out += `<span class="m-sqrt">√<span class="m-rad">${renderLatexExpr(body.content)}</span></span>`;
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

      if (cmd === 'hat') {
        while (latex[end] === ' ') end++;
        const body = readBracedGroup(latex, end);
        out += `<span class="m-hat">${renderLatexExpr(body.content)}</span>`;
        i = body.nextIdx;
        continue;
      }

      if (cmd === 'text' || cmd === 'mathrm' || cmd === 'mathbf' || cmd === 'mathit') {
        while (latex[end] === ' ') end++;
        const body = readBracedGroup(latex, end);
        const cls = cmd === 'mathbf' ? 'm-bold' : 'm-text';
        out += `<span class="${cls}">${escapeHtml(body.content)}</span>`;
        i = body.nextIdx;
        continue;
      }

      if (cmd === 'left' || cmd === 'right') {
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
    .replace(/<span class="m-frac"><span class="m-num">([\s\S]*?)<\/span><span class="m-den">([\s\S]*?)<\/span><\/span>/g, '($1)/($2)')
    .replace(/<sup>([\s\S]*?)<\/sup>/g, '^($1)')
    .replace(/<sub>([\s\S]*?)<\/sub>/g, '_($1)')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function replaceMathDelimiters(
  input: string,
  onBlock: (expr: string) => string,
  onInline: (expr: string) => string,
): string {
  // Display math: $$...$$ and \[...\]
  let out = input.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr: string) => {
    const trimmed = expr.trim();
    return trimmed ? onBlock(trimmed) : _m;
  });

  out = out.replace(/\\\[([\s\S]+?)\\\]/g, (_m, expr: string) => {
    const trimmed = expr.trim();
    return trimmed ? onBlock(trimmed) : _m;
  });

  // Inline math: \(...\)
  out = out.replace(/\\\(([^\n]+?)\\\)/g, (_m, expr: string) => {
    const trimmed = expr.trim();
    return trimmed ? onInline(trimmed) : _m;
  });

  // Inline math: $...$ (avoid matching currency like $50 or $100)
  out = out.replace(
    /(^|[^\\$])\$(?!\s)([^\n$]+?)(?<!\s)\$/g,
    (full, prefix: string, expr: string) => {
      if (/^\d+(?:[.,]\d+)?$/.test(expr.trim())) return full;
      return `${prefix}${onInline(expr.trim())}`;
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
    .replace(/```[\s\S]*?```/g, (block) => {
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

/**
 * Replaces $$...$$, \[...\], \(...\), and $...$ math expressions in HTML while
 * preserving <code> and <pre> blocks untouched.
 */
export function renderMathInHtml(html: string): string {
  const preserved: string[] = [];
  const masked = html.replace(/<(pre|code)\b[\s\S]*?<\/\1>/gi, (block) => {
    const token = `__MINDBOX_CODE_${preserved.length}__`;
    preserved.push(block);
    return token;
  });

  const withMath = replaceMathDelimiters(
    masked,
    (expr) => `<div class="math-block" dir="ltr">${renderLatexExpr(expr)}</div>`,
    (expr) => `<span class="math-inline" dir="ltr">${renderLatexExpr(expr)}</span>`,
  );

  return withMath.replace(/__MINDBOX_CODE_(\d+)__/g, (_m, idx: string) => {
    return preserved[parseInt(idx, 10)] ?? '';
  });
}
