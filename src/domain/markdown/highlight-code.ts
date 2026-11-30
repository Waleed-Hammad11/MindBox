import { maskHtmlBlocks, restoreHtmlBlocks } from './sanitize';

const MAX_HIGHLIGHT_SINGLE_BLOCK_CHARS = 25_000;
const MAX_HIGHLIGHT_TOTAL_CHARS = 100_000;

const KEYWORDS = new Set([
  'abstract', 'and', 'as', 'async', 'await', 'bool', 'break', 'case', 'catch',
  'char', 'class', 'const', 'constexpr', 'constructor', 'continue', 'def',
  'default', 'defer', 'delete', 'do', 'double', 'elif', 'else', 'enum',
  'except', 'export', 'extends', 'false', 'final', 'finally', 'float', 'fn',
  'for', 'from', 'func', 'function', 'go', 'if', 'impl', 'implements',
  'import', 'in', 'include', 'instanceof', 'int', 'interface', 'is', 'lambda',
  'let', 'long', 'match', 'mut', 'namespace', 'new', 'nil', 'None', 'not',
  'null', 'nullptr', 'of', 'or', 'override', 'package', 'pass', 'private',
  'protected', 'pub', 'public', 'raise', 'readonly', 'return', 'select',
  'self', 'short', 'sizeof', 'static', 'struct', 'super', 'switch',
  'template', 'this', 'throw', 'throws', 'trait', 'true', 'True', 'False',
  'try', 'type', 'typedef', 'typeof', 'typename', 'undefined', 'unsigned',
  'use', 'using', 'val', 'var', 'virtual', 'void', 'volatile', 'where',
  'while', 'with', 'yield',
  'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET',
  'DELETE', 'CREATE', 'TABLE', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'ON',
  'GROUP', 'BY', 'ORDER', 'LIMIT', 'AS', 'AND', 'OR', 'NOT', 'NULL',
]);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function unescapeBasicHtml(text: string): string {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_m, dec: string) =>
      String.fromCodePoint(parseInt(dec, 10)),
    )
    .replace(/&amp;/g, '&');
}

const TOKEN_RE =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|--[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][A-Za-z0-9_$]*\b)/g;

export function highlightCodeText(rawCode: string, lang = ''): string {
  const isHashCommentLang = /^(py|python|sh|bash|zsh|yaml|yml|rb|ruby|r|pl|perl|toml|conf|ini)$/i.test(
    lang,
  );
  const isDashCommentLang = /^(sql|lua|hs|haskell)$/i.test(lang);
  let result = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  TOKEN_RE.lastIndex = 0;
  while ((match = TOKEN_RE.exec(rawCode)) !== null) {
    if (match.index > lastIndex) {
      result += escapeHtml(rawCode.slice(lastIndex, match.index));
    }
    const token = match[0];
    const escaped = escapeHtml(token);

    if (
      token.startsWith('//') ||
      token.startsWith('/*') ||
      (token.startsWith('#') && isHashCommentLang) ||
      (token.startsWith('--') && isDashCommentLang)
    ) {
      result += `<span class="tok-comment">${escaped}</span>`;
    } else if (
      token.startsWith('"') ||
      token.startsWith("'") ||
      token.startsWith('`')
    ) {
      result += `<span class="tok-string">${escaped}</span>`;
    } else if (/^\d/.test(token)) {
      result += `<span class="tok-number">${escaped}</span>`;
    } else if (KEYWORDS.has(token)) {
      result += `<span class="tok-keyword">${escaped}</span>`;
    } else if (/^[A-Z][A-Za-z0-9_]*$/.test(token)) {
      result += `<span class="tok-type">${escaped}</span>`;
    } else {
      result += escaped;
    }

    lastIndex = TOKEN_RE.lastIndex;
  }

  if (lastIndex < rawCode.length) {
    result += escapeHtml(rawCode.slice(lastIndex));
  }
  return result;
}

function wrapCodeBlock(
  cleanLang: string,
  rawCode: string,
  highlight: boolean,
): string {
  const codeHtml = highlight
    ? highlightCodeText(rawCode, cleanLang)
    : escapeHtml(rawCode);
  const label = cleanLang || 'code';
  return `<div class="code-block"><div class="code-head"><span class="code-lang">${escapeHtml(label)}</span><button type="button" class="code-copy-btn" data-copy-code="1">Copy</button></div><pre><code>${codeHtml}</code></pre></div>`;
}

const PRE_BLOCK_RE =
  /<pre(?:\s+((?:"[^"]*"|'[^']*'|[^>"'])*))?>\s*(?:<code(?:\s+((?:"[^"]*"|'[^']*'|[^>"'])*))?>([\s\S]*?)<\/code>\s*<\/pre>|([\s\S]*?)<\/pre>)/gi;

/**
 * Enhances <pre><code>...</code></pre> and standalone <pre>...</pre> blocks
 * with syntax highlighting and a compact header bar displaying language + Copy button.
 * Falls back to escaped plain code (preserving the Copy header) when a single block or
 * cumulative highlighted code exceeds safe DOM budget limits.
 */
export function enhanceCodeBlocks(html: string): string {
  const { masked, blocks } = maskHtmlBlocks(html, { includeCode: false });
  let remainingBudget = MAX_HIGHLIGHT_TOTAL_CHARS;

  PRE_BLOCK_RE.lastIndex = 0;
  const enhanced = masked.replace(
    PRE_BLOCK_RE,
    (
      _full,
      preAttrs: string | undefined,
      codeAttrs: string | undefined,
      codeInner: string | undefined,
      plainInner: string | undefined,
    ) => {
      const innerHtml = codeInner ?? plainInner ?? '';
      const langMatch = `${codeAttrs ?? ''} ${preAttrs ?? ''}`.match(
        /language-([^\s"']+)/i,
      );
      const cleanLang = (langMatch?.[1] ?? '').trim();
      const rawCode = unescapeBasicHtml(
        innerHtml.replace(/<[^>]+>/g, ''),
      ).replace(/\n$/, '');

      const shouldHighlight =
        rawCode.length <= MAX_HIGHLIGHT_SINGLE_BLOCK_CHARS &&
        rawCode.length <= remainingBudget;
      if (shouldHighlight) {
        remainingBudget -= rawCode.length;
      }

      return wrapCodeBlock(cleanLang, rawCode, shouldHighlight);
    },
  );

  return restoreHtmlBlocks(enhanced, blocks);
}
