import MarkdownIt from 'markdown-it';
import sanitizeHtml from 'sanitize-html';
import type { Direction, Note } from '../data/types';
import type { Theme } from '../theme';

const md = new MarkdownIt({
  html: true,
  linkify: true,
  typographer: false,
});

const ALLOWED_TAGS = [
  ...sanitizeHtml.defaults.allowedTags,
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'del',
  's',
  'mark',
  'details',
  'summary',
  'input',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'pre',
  'code',
  'blockquote',
  'hr',
  'span',
  'div',
];

export function cleanNoteHtml(rawHtml: string): string {
  return sanitizeHtml(rawHtml, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel'],
      div: ['class', 'dir'],
      span: ['class', 'dir'],
      p: ['dir'],
      mark: ['class', 'data-color'],
      input: ['type', 'checked', 'disabled'],
      code: ['class'],
      th: ['align'],
      td: ['align'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    disallowedTagsMode: 'discard',
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function convertCalloutsAndTasks(html: string): string {
  // Basic callouts for [!note] and [!gold] (FR-25)
  let out = html.replace(
    /<blockquote>\s*<p>\[!note\]\s*([\s\S]*?)<\/p>([\s\S]*?)<\/blockquote>/gi,
    '<div class="box"><p>$1</p>$2</div>',
  );
  out = out.replace(
    /<blockquote>\s*<p>\[!gold\]\s*([\s\S]*?)<\/p>([\s\S]*?)<\/blockquote>/gi,
    '<div class="gold"><p>$1</p>$2</div>',
  );
  // Basic task list checkboxes
  out = out.replace(
    /<li>\s*\[ \]\s*/g,
    '<li class="task"><input type="checkbox" disabled /> ',
  );
  out = out.replace(
    /<li>\s*\[[xX]\]\s*/g,
    '<li class="task"><input type="checkbox" checked disabled /> ',
  );
  // Scrollable table wrapper (FR-26)
  out = out.replace(/<table>/g, '<div class="table-wrap"><table>');
  out = out.replace(/<\/table>/g, '</table></div>');
  return out;
}

export interface PreviewRenderOptions {
  fontSize?: number;
  direction?: Direction;
}

/**
 * Fallback renderer matching Dev 4's `renderNoteToHTML` contract so Dev 3
 * Preview works offline and safely before Dev 4 merges `src/reader/`.
 */
export function renderNoteToHTML(
  note: Pick<Note, 'title' | 'format' | 'content'>,
  theme: Theme,
  options: PreviewRenderOptions = {},
): string {
  const fontSizePercent = options.fontSize ?? 100;
  const dirAttr =
    options.direction === 'rtl' || options.direction === 'ltr'
      ? ` dir="${options.direction}"`
      : ' dir="auto"';

  const rawBody =
    note.format === 'html' ? note.content : md.render(note.content || '');
  const sanitized = cleanNoteHtml(rawBody);
  const bodyHtml =
    note.format === 'markdown' ? convertCalloutsAndTasks(sanitized) : sanitized;

  return `<!DOCTYPE html>
<html${dirAttr}>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background-color: ${theme.background};
      color: ${theme.text};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Arabic", Tahoma, Arial, sans-serif;
      font-size: ${(17 * fontSizePercent) / 100}px;
      line-height: 1.85;
      overflow-x: hidden;
    }
    main {
      max-width: 880px;
      margin: 0 auto;
      padding: 16px 16px 48px;
    }
    h1 { color: ${theme.h1}; font-size: 1.7em; margin-top: 0.4em; }
    h2 { color: ${theme.h2}; font-size: 1.38em; margin-top: 1.2em; border-bottom: 1px solid ${theme.border}; padding-bottom: 4px; }
    h3 { color: ${theme.h3}; font-size: 1.18em; margin-top: 1em; }
    h4 { color: ${theme.h4}; font-size: 1.05em; }
    a { color: ${theme.h2}; }
    ul, ol { padding-inline-start: 24px; }
    li::marker { color: ${theme.h1}; }
    li.task { list-style: none; margin-inline-start: -18px; }
    blockquote {
      margin: 12px 0;
      padding: 8px 14px;
      border-inline-start: 3px solid ${theme.h2};
      background: ${theme.panel};
      border-radius: 6px;
    }
    .box {
      background: ${theme.callout};
      border-inline-start: 4px solid ${theme.h2};
      padding: 12px 14px;
      border-radius: 8px;
      margin: 12px 0;
    }
    .gold {
      background: ${theme.goldCallout};
      border-inline-start: 4px solid ${theme.goldBorder};
      padding: 12px 14px;
      border-radius: 8px;
      margin: 12px 0;
    }
    code {
      color: ${theme.h4};
      background: ${theme.panel};
      padding: 2px 5px;
      border-radius: 4px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.9em;
    }
    pre {
      background: ${theme.panel};
      border: 1px solid ${theme.border};
      border-radius: 8px;
      padding: 12px;
      overflow-x: auto;
    }
    pre code { background: transparent; padding: 0; color: ${theme.text}; }
    .table-wrap { overflow-x: auto; margin: 12px 0; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 1px solid ${theme.border}; padding: 8px 10px; text-align: start; }
    th { background: ${theme.panel}; }
    hr { border: none; border-top: 1px solid ${theme.border}; margin: 20px 0; }
    .note-title { color: ${theme.h1}; margin-bottom: 12px; }
    .empty { color: ${theme.muted}; font-style: italic; }
  </style>
</head>
<body>
  <main>
    <h1 class="note-title">${escapeHtml(note.title || 'Untitled')}</h1>
    ${bodyHtml || '<p class="empty">Nothing to preview yet.</p>'}
  </main>
</body>
</html>`;
}
