const KEYWORDS = new Set([
  'abstract', 'as', 'async', 'await', 'break', 'case', 'catch', 'class',
  'const', 'constructor', 'continue', 'default', 'def', 'delete', 'do',
  'elif', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for',
  'from', 'function', 'if', 'implements', 'import', 'in', 'instanceof',
  'interface', 'let', 'new', 'null', 'of', 'package', 'pass', 'private',
  'protected', 'public', 'raise', 'readonly', 'return', 'static', 'super',
  'switch', 'this', 'throw', 'true', 'try', 'type', 'typeof', 'undefined',
  'var', 'void', 'while', 'with', 'yield', 'None', 'True', 'False', 'self',
]);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function unescapeBasicHtml(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

const TOKEN_RE =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][A-Za-z0-9_$]*\b)/g;

export function highlightCodeText(rawCode: string, lang = ''): string {
  const isHashCommentLang = /^(py|python|sh|bash|zsh|yaml|yml)$/i.test(lang);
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
      (token.startsWith('#') && isHashCommentLang)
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

/**
 * Enhances <pre><code>...</code></pre> blocks with syntax highlighting and
 * a compact header bar displaying language + Copy button.
 */
export function enhanceCodeBlocks(html: string): string {
  return html.replace(
    /<pre><code(?:\s+class="language-([a-zA-Z0-9_-]+)")?>([\s\S]*?)<\/code><\/pre>/gi,
    (_full, lang: string | undefined, innerHtml: string) => {
      const cleanLang = (lang ?? '').trim();
      const rawCode = unescapeBasicHtml(innerHtml.replace(/<[^>]+>/g, '')).replace(/\n$/, '');
      const highlighted = highlightCodeText(rawCode, cleanLang);
      const label = cleanLang || 'code';

      return `<div class="code-block"><div class="code-head"><span class="code-lang">${escapeHtml(label)}</span><button type="button" class="code-copy-btn" data-copy-code="1">Copy</button></div><pre><code>${highlighted}</code></pre></div>`;
    },
  );
}
