import MarkdownIt from 'markdown-it';
import type { Note } from '../../data/types';
import { cleanHtml } from './sanitize';
import {
  extractMathFromMarkdown,
  restoreMathPlaceholders,
  renderMathInHtml,
} from './math';
import { enhanceCodeBlocks } from './highlight-code';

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

function transformCallouts(html: string): string {
  let out = html.replace(
    /<blockquote>\s*<p(?:\s+dir="[^"]*")?>\[!(note|tip|info)\]\s*([\s\S]*?)<\/p>([\s\S]*?)<\/blockquote>/gi,
    (_m, _kind: string, firstPara: string, rest: string) => {
      const pHtml = firstPara.trim() ? `<p dir="auto">${firstPara}</p>` : '';
      return `<div class="box">${pHtml}${rest}</div>`;
    },
  );
  out = out.replace(
    /<blockquote>\s*<p(?:\s+dir="[^"]*")?>\[!(gold|warning|important|caution)\]\s*([\s\S]*?)<\/p>([\s\S]*?)<\/blockquote>/gi,
    (_m, _kind: string, firstPara: string, rest: string) => {
      const pHtml = firstPara.trim() ? `<p dir="auto">${firstPara}</p>` : '';
      return `<div class="gold">${pHtml}${rest}</div>`;
    },
  );
  return out;
}

function transformInlineHighlights(html: string): string {
  const preserved: string[] = [];
  const masked = html.replace(/<(pre|code)\b[\s\S]*?<\/\1>/gi, (block) => {
    const token = `__MINDBOX_HL_${preserved.length}__`;
    preserved.push(block);
    return token;
  });

  const transformed = masked.replace(
    /==([^\n=][\s\S]*?[^\n=]|[^\n=])==/g,
    '<mark class="md-hl" data-color="yellow">$1</mark>',
  );

  return transformed.replace(/__MINDBOX_HL_(\d+)__/g, (_m, idx: string) => {
    return preserved[parseInt(idx, 10)] ?? '';
  });
}

function transformTaskLists(html: string): string {
  let taskIdx = 0;
  return html.replace(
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
}

function wrapTables(html: string): string {
  return html
    .replace(/<table(\b[^>]*)>/gi, '<div class="table-wrap"><table$1>')
    .replace(/<\/table>/gi, '</table></div>');
}

function assignHeadingIdsAndAutoDir(html: string): string {
  let headingIndex = 0;

  // Mask <style> and <svg> blocks so headings or elements inside SVG are untouched.
  const preservedBlocks: string[] = [];
  let out = html.replace(/<(style|svg)\b[\s\S]*?<\/\1>/gi, (block) => {
    const token = `@@MINDBOX_RAWBLOCK_${preservedBlocks.length}@@`;
    preservedBlocks.push(block);
    return token;
  });

  out = out.replace(
    /<(h[1-3])(\s[^>]*)?>/gi,
    (_match, tag: string, attrs = '') => {
      let nextAttrs = attrs;
      if (!/\bid=/i.test(nextAttrs)) {
        nextAttrs += ` id="h-${headingIndex++}"`;
      }
      if (!/\bdir=/i.test(nextAttrs)) {
        nextAttrs += ' dir="auto"';
      }
      return `<${tag.toLowerCase()}${nextAttrs}>`;
    },
  );

  out = out.replace(
    /<(p|li|blockquote|h[4-6]|th|td)(\s[^>]*)?>/gi,
    (_match, tag: string, attrs = '') => {
      if (/\bdir=/i.test(attrs)) return `<${tag.toLowerCase()}${attrs}>`;
      return `<${tag.toLowerCase()}${attrs} dir="auto">`;
    },
  );

  if (preservedBlocks.length > 0) {
    out = out.replace(/@@MINDBOX_RAWBLOCK_(\d+)@@/g, (_m, idxStr: string) => {
      return preservedBlocks[parseInt(idxStr, 10)] ?? '';
    });
  }

  return out;
}

/**
 * Renders either a Markdown or HTML note into sanitized, Reader-ready body HTML.
 */
export function renderNoteBody(
  note: Pick<Note, 'format' | 'content'>,
): string {
  const source = note.content || '';
  if (!source.trim()) return '';

  if (note.format === 'html') {
    const cleaned = cleanHtml(source);
    const withMath = renderMathInHtml(cleaned);
    const withCode = enhanceCodeBlocks(withMath);
    const withTables = wrapTables(withCode);
    return assignHeadingIdsAndAutoDir(withTables);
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
  return assignHeadingIdsAndAutoDir(withTables);
}

/**
 * Renders a comment string with escaped HTML, Markdown formatting, ==highlights==,
 * code blocks, and LaTeX math ($...$, $$...$$, \(...\), \[...\]).
 */
export function renderCommentToHtml(comment: string): string {
  if (!comment.trim()) return '';
  const { masked, renderedSegments } = extractMathFromMarkdown(comment);
  const rendered = commentMd.render(masked);
  const withCallouts = transformCallouts(transformTaskLists(rendered));
  const withHighlights = transformInlineHighlights(withCallouts);
  const withCode = enhanceCodeBlocks(withHighlights);
  const withMath = restoreMathPlaceholders(withCode, renderedSegments);
  return wrapTables(withMath);
}
