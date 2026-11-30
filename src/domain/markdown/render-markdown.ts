import MarkdownIt from 'markdown-it';
import type { Direction, Note } from '../../data/types';
import {
  cleanHtml,
  collectExplicitElementIds,
  getHtmlTagAttr,
  hasBalancedInlineTags,
  maskHtmlBlocks,
  maskHtmlForInlineSyntax,
  restoreHtmlBlocks,
  restoreInlineMaskedHtml,
} from './sanitize';
import {
  extractMathFromMarkdown,
  restoreMathPlaceholders,
  renderMathInHtml,
} from './math';
import { enhanceCodeBlocks } from './highlight-code';

export interface RenderNoteBodyOptions {
  /** Whether to stamp `dir="auto"` (or explicit `direction`) on blocks lacking `dir`. Defaults to `true`. */
  autoDir?: boolean;
  /** Explicit document direction (`'auto' | 'rtl' | 'ltr'`). When omitted, defaults to `'auto'`. */
  direction?: Direction;
}

const SAFE_HIGHLIGHT_INLINE_TAGS = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'del',
  'mark',
  'span',
  'sub',
  'sup',
  'small',
  'a',
]);

const AUTO_DIR_BODY_TAGS = new Set([
  'p',
  'li',
  'blockquote',
  'h4',
  'h5',
  'h6',
  'th',
  'td',
]);

const OPEN_TAG_RE =
  /<([A-Za-z][A-Za-z0-9:-]*)((?:\s(?:"[^"]*"|'[^']*'|[^>"'])*)?)(\s*\/?)>/g;

const ANY_TAG_RE =
  /<(\/?)([A-Za-z][A-Za-z0-9:-]*)(\s(?:"[^"]*"|'[^']*'|[^>"'])*|\s*\/?)>/g;

const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: false,
});

const commentMd = new MarkdownIt({
  html: false, // Escape raw HTML inside user comments for safety
  linkify: true,
  breaks: true,
});

function transformCallouts(html: string, firstParaDirAttr = ''): string {
  let out = html.replace(
    /<blockquote>\s*<p(?:\s+dir="[^"]*")?>\[!(note|tip|info)\]\s*([\s\S]*?)<\/p>([\s\S]*?)<\/blockquote>/gi,
    (_m, _kind: string, firstPara: string, rest: string) => {
      const pHtml = firstPara.trim()
        ? `<p${firstParaDirAttr}>${firstPara}</p>`
        : '';
      return `<div class="box">${pHtml}${rest}</div>`;
    },
  );
  out = out.replace(
    /<blockquote>\s*<p(?:\s+dir="[^"]*")?>\[!(gold|warning|important|caution)\]\s*([\s\S]*?)<\/p>([\s\S]*?)<\/blockquote>/gi,
    (_m, _kind: string, firstPara: string, rest: string) => {
      const pHtml = firstPara.trim()
        ? `<p${firstParaDirAttr}>${firstPara}</p>`
        : '';
      return `<div class="gold">${pHtml}${rest}</div>`;
    },
  );
  return out;
}

function transformInlineHighlights(html: string): string {
  const { masked, inlineTags, blocks } = maskHtmlForInlineSyntax(
    html,
    SAFE_HIGHLIGHT_INLINE_TAGS,
  );
  const highlightRe = /==([^\n=\uE002](?:[^\uE002]*?[^\n=\uE002])?)==/g;

  let out = '';
  let cursor = 0;
  let m: RegExpExecArray | null;
  while ((m = highlightRe.exec(masked)) !== null) {
    const inner = m[1];
    if (!hasBalancedInlineTags(inner, inlineTags)) {
      const openEnd = m.index + 2;
      out += masked.slice(cursor, openEnd);
      cursor = openEnd;
      highlightRe.lastIndex = openEnd;
      continue;
    }
    out +=
      masked.slice(cursor, m.index) +
      `<mark class="md-hl" data-color="yellow">${inner}</mark>`;
    cursor = highlightRe.lastIndex;
  }

  const transformed = cursor === 0 ? masked : out + masked.slice(cursor);
  return restoreInlineMaskedHtml(transformed, inlineTags, blocks);
}

function transformTaskLists(html: string): string {
  const { masked, blocks } = maskHtmlBlocks(html);
  let taskIdx = 0;
  const transformed = masked.replace(
    /<li>\s*(<p(?:\s[^>]*)?>)?\s*\[([ xX])\]\s*/g,
    (_full, openP: string | undefined, stateChar: string) => {
      const isChecked = stateChar.toLowerCase() === 'x';
      const idx = taskIdx++;
      const checkbox = isChecked
        ? '<input type="checkbox" checked disabled />'
        : '<input type="checkbox" disabled />';
      const doneClass = isChecked ? ' task-done' : '';
      return `<li class="task${doneClass}" data-task-index="${idx}">${openP ?? ''}${checkbox} `;
    },
  );
  return restoreHtmlBlocks(transformed, blocks);
}

function wrapTables(html: string): string {
  const { masked, blocks } = maskHtmlBlocks(html);
  ANY_TAG_RE.lastIndex = 0;
  const wrapped = masked.replace(
    ANY_TAG_RE,
    (full, slash: string, tagName: string, rest: string) => {
      if (tagName.toLowerCase() !== 'table') return full;
      if (slash) return '</table></div>';
      return `<div class="table-wrap"><table${rest}>`;
    },
  );
  return restoreHtmlBlocks(wrapped, blocks);
}

function assignHeadingIdsAndAutoDir(
  html: string,
  options: RenderNoteBodyOptions = {},
): string {
  const targetDir =
    options.autoDir === false
      ? null
      : options.direction === 'rtl' || options.direction === 'ltr'
        ? options.direction
        : 'auto';

  const { masked, blocks } = maskHtmlBlocks(html);
  const usedIds = collectExplicitElementIds(masked);
  let headingIndex = 0;

  OPEN_TAG_RE.lastIndex = 0;
  const out = masked.replace(
    OPEN_TAG_RE,
    (full, tag: string, attrs = '', selfClose = '') => {
      const lowerTag = tag.toLowerCase();
      const isTocHeading =
        lowerTag === 'h1' || lowerTag === 'h2' || lowerTag === 'h3';

      if (!isTocHeading && !AUTO_DIR_BODY_TAGS.has(lowerTag)) {
        return full;
      }

      let nextAttrs = attrs;
      if (isTocHeading) {
        const existingId = getHtmlTagAttr(nextAttrs, 'id');
        if (!existingId) {
          while (usedIds.has(`h-${headingIndex}`)) {
            headingIndex++;
          }
          const assignedId = `h-${headingIndex++}`;
          usedIds.add(assignedId);
          if (existingId === '') {
            nextAttrs = nextAttrs.replace(/\s+id\s*=\s*(?:""|'')/i, '');
          }
          nextAttrs += ` id="${assignedId}"`;
        }
      }

      if (targetDir && getHtmlTagAttr(nextAttrs, 'dir') === null) {
        nextAttrs += ` dir="${targetDir}"`;
      }

      return `<${lowerTag}${nextAttrs}${selfClose}>`;
    },
  );

  return restoreHtmlBlocks(out, blocks);
}

/**
 * Renders either a Markdown or HTML note into sanitized, Reader-ready body HTML.
 */
export function renderNoteBody(
  note: Pick<Note, 'format' | 'content'>,
  options: RenderNoteBodyOptions = {},
): string {
  const source = note.content || '';
  if (!source.trim()) return '';

  if (note.format === 'html') {
    const cleaned = cleanHtml(source);
    const withMath = renderMathInHtml(cleaned);
    const withCode = enhanceCodeBlocks(withMath);
    const withTables = wrapTables(withCode);
    return assignHeadingIdsAndAutoDir(withTables, options);
  }

  const { masked, renderedSegments } = extractMathFromMarkdown(source);
  const rawHtml = md.render(masked);
  const cleaned = cleanHtml(rawHtml);
  const formatted = transformInlineHighlights(
    transformTaskLists(transformCallouts(cleaned)),
  );
  const withCode = enhanceCodeBlocks(formatted);
  const withMath = restoreMathPlaceholders(withCode, renderedSegments);
  const withTables = wrapTables(withMath);
  return assignHeadingIdsAndAutoDir(withTables, options);
}

/**
 * Renders a comment string with escaped HTML, Markdown formatting, ==highlights==,
 * code blocks, and LaTeX math ($...$, $$...$$, \(...\), \[...\]).
 */
export function renderCommentToHtml(comment: string): string {
  if (!comment.trim()) return '';
  const { masked, renderedSegments } = extractMathFromMarkdown(comment);
  const rendered = commentMd.render(masked);
  const withCallouts = transformCallouts(
    transformTaskLists(rendered),
    ' dir="auto"',
  );
  const withHighlights = transformInlineHighlights(withCallouts);
  const withCode = enhanceCodeBlocks(withHighlights);
  const withMath = restoreMathPlaceholders(withCode, renderedSegments);
  return wrapTables(withMath);
}
