import sanitizeHtml from 'sanitize-html';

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
  'tfoot',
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

/**
 * Cleans raw HTML before rendering in the Reader WebView.
 * Strips scripts, iframes, forms, external images, event handlers, and javascript: links.
 */
export function cleanHtml(rawHtml: string): string {
  return sanitizeHtml(rawHtml, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel'],
      div: ['class', 'dir', 'id'],
      span: ['class', 'dir'],
      p: ['dir'],
      li: ['class', 'dir'],
      blockquote: ['dir'],
      h1: ['id', 'dir'],
      h2: ['id', 'dir'],
      h3: ['id', 'dir'],
      h4: ['id', 'dir'],
      h5: ['id', 'dir'],
      h6: ['id', 'dir'],
      mark: ['class', 'data-color', 'data-highlight-id'],
      details: ['open'],
      input: [
        { name: 'type', values: ['checkbox'] },
        'checked',
        'disabled',
      ],
      code: ['class'],
      th: ['align', 'dir'],
      td: ['align', 'dir'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: {
      a: ['http', 'https', 'mailto'],
    },
    disallowedTagsMode: 'discard',
  });
}
