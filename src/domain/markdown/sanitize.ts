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
  'caption',
  'colgroup',
  'col',
  'pre',
  'code',
  'blockquote',
  'hr',
  'span',
  'div',
  'img',
  'br',
  'section',
  'article',
  'header',
  'footer',
  'nav',
  'aside',
  'main',
  'figure',
  'figcaption',
  'dl',
  'dt',
  'dd',
  'button',
  'kbd',
  'samp',
  'abbr',
  'time',
  'sub',
  'sup',
  'small',
  // Safe SVG diagram/chart elements
  'svg',
  'g',
  'path',
  'circle',
  'rect',
  'line',
  'polyline',
  'polygon',
  'ellipse',
  'text',
  'tspan',
  'defs',
  'lineargradient',
  'radialgradient',
  'stop',
  'marker',
  'clippath',
  'use',
];

const DATA_IMAGE_URI_RE =
  /^data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/i;

const COMMON_ATTRS = ['class', 'id', 'dir', 'style', 'title', 'role', 'aria-label'];
const SVG_ATTRS = [
  'class',
  'id',
  'style',
  'viewbox',
  'viewBox',
  'width',
  'height',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-dasharray',
  'stroke-linecap',
  'stroke-linejoin',
  'opacity',
  'fill-opacity',
  'stroke-opacity',
  'transform',
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'dx',
  'dy',
  'points',
  'text-anchor',
  'dominant-baseline',
  'font-size',
  'font-weight',
  'font-family',
  'offset',
  'stop-color',
  'stop-opacity',
  'gradientunits',
  'gradientUnits',
  'href',
  'marker-end',
  'marker-start',
  'clip-path',
  'preserveaspectratio',
  'preserveAspectRatio',
];

/**
 * Strips remote network URLs and unsafe expressions from inline CSS or <style> blocks
 * so HTML styling stays 100% offline and script-free.
 */
export function sanitizeCssText(css: string): string {
  return css
    .replace(/<\/style/gi, '')
    .replace(/@import\b[^;]*(?:;|$)/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/-moz-binding\s*:[^;]*(?:;|$)/gi, '')
    .replace(
      /url\s*\(\s*(['"]?)\s*(?:https?:|\/\/|file:|javascript:)[^)]*\1\s*\)/gi,
      'none',
    );
}

function sanitizeInlineStyleAttr(styleVal: string): string {
  return sanitizeCssText(styleVal).trim();
}

const PRE_EXTRACT_STYLE_AND_RAW_RE =
  /<!--[\s\S]*?-->|<script\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?(?:<\/script(?:\s[^>]*)?>|$)|<textarea\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?(?:<\/textarea(?:\s[^>]*)?>|$)|<title\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?(?:<\/title(?:\s[^>]*)?>|$)|<style\b(?:"[^"]*"|'[^']*'|[^>"'])*>([\s\S]*?)<\/style>/gi;

function extractBodyInnerHtml(html: string): string {
  HTML_TAG_WITH_ATTRS_RE.lastIndex = 0;
  let bodyContentStart = -1;
  let bodyContentEnd = -1;
  let m: RegExpExecArray | null;
  while ((m = HTML_TAG_WITH_ATTRS_RE.exec(html)) !== null) {
    if (m[2].toLowerCase() !== 'body') continue;
    const isClose = m[1] === '/';
    if (!isClose && bodyContentStart === -1) {
      bodyContentStart = HTML_TAG_WITH_ATTRS_RE.lastIndex;
    } else if (isClose && bodyContentStart !== -1) {
      bodyContentEnd = m.index;
    }
  }
  if (bodyContentStart !== -1 && bodyContentEnd !== -1 && bodyContentEnd >= bodyContentStart) {
    return html.slice(bodyContentStart, bodyContentEnd);
  }
  return html;
}

/**
 * Cleans raw HTML before rendering in the Reader WebView.
 * Strips scripts, iframes, forms, external images, event handlers, and javascript: links,
 * while safely preserving offline <style> CSS, <svg> charts, semantic layout tags, and data: images.
 */
export function cleanHtml(rawHtml: string): string {
  const preservedStyles: string[] = [];
  PRE_EXTRACT_STYLE_AND_RAW_RE.lastIndex = 0;
  const withoutRawStyles = rawHtml.replace(
    PRE_EXTRACT_STYLE_AND_RAW_RE,
    (_m, cssBody: string | undefined) => {
      if (cssBody === undefined) return '';
      const cleanedCss = sanitizeCssText(cssBody).trim();
      if (!cleanedCss) return '';
      const token = `@@MINDBOX_STYLE_${preservedStyles.length}@@`;
      preservedStyles.push(`<style>${cleanedCss}</style>`);
      return token;
    },
  );

  // Extract body if a full document shell is present, keeping styles extracted above.
  const contentToClean = extractBodyInnerHtml(withoutRawStyles);

  const cleanedHtml = sanitizeHtml(contentToClean, {
    allowedTags: ALLOWED_TAGS,
    nonTextTags: [
      'script',
      'textarea',
      'option',
      'noscript',
      'head',
      'title',
      'template',
    ],
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel', ...COMMON_ATTRS],
      img: ['src', 'alt', 'width', 'height', ...COMMON_ATTRS],
      div: COMMON_ATTRS,
      span: COMMON_ATTRS,
      p: COMMON_ATTRS,
      section: COMMON_ATTRS,
      article: COMMON_ATTRS,
      header: COMMON_ATTRS,
      footer: COMMON_ATTRS,
      nav: COMMON_ATTRS,
      aside: COMMON_ATTRS,
      main: COMMON_ATTRS,
      figure: COMMON_ATTRS,
      figcaption: COMMON_ATTRS,
      ul: COMMON_ATTRS,
      ol: ['start', 'type', ...COMMON_ATTRS],
      li: COMMON_ATTRS,
      blockquote: COMMON_ATTRS,
      h1: COMMON_ATTRS,
      h2: COMMON_ATTRS,
      h3: COMMON_ATTRS,
      h4: COMMON_ATTRS,
      h5: COMMON_ATTRS,
      h6: COMMON_ATTRS,
      mark: ['data-color', 'data-highlight-id', ...COMMON_ATTRS],
      details: ['open', ...COMMON_ATTRS],
      summary: COMMON_ATTRS,
      button: ['type', 'disabled', ...COMMON_ATTRS],
      input: [
        { name: 'type', values: ['checkbox'] },
        'checked',
        'disabled',
        ...COMMON_ATTRS,
      ],
      code: COMMON_ATTRS,
      pre: COMMON_ATTRS,
      table: COMMON_ATTRS,
      thead: COMMON_ATTRS,
      tbody: COMMON_ATTRS,
      tfoot: COMMON_ATTRS,
      tr: COMMON_ATTRS,
      th: ['align', 'colspan', 'rowspan', 'scope', ...COMMON_ATTRS],
      td: ['align', 'colspan', 'rowspan', 'headers', ...COMMON_ATTRS],
      col: ['span', 'width', ...COMMON_ATTRS],
      svg: SVG_ATTRS,
      g: SVG_ATTRS,
      path: SVG_ATTRS,
      circle: SVG_ATTRS,
      rect: SVG_ATTRS,
      line: SVG_ATTRS,
      polyline: SVG_ATTRS,
      polygon: SVG_ATTRS,
      ellipse: SVG_ATTRS,
      text: SVG_ATTRS,
      tspan: SVG_ATTRS,
      defs: ['id'],
      lineargradient: SVG_ATTRS,
      radialgradient: SVG_ATTRS,
      stop: SVG_ATTRS,
      marker: SVG_ATTRS,
      clippath: SVG_ATTRS,
      use: ['href', 'x', 'y', 'width', 'height'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: {
      a: ['http', 'https', 'mailto'],
      img: ['data'],
      use: ['#'],
    },
    transformTags: {
      '*': (tagName, attribs) => {
        if (attribs.style) {
          attribs.style = sanitizeInlineStyleAttr(attribs.style);
        }
        return { tagName, attribs };
      },
    },
    exclusiveFilter: (frame) => {
      if (frame.tag === 'img') {
        const src = (frame.attribs.src ?? '').trim();
        return !DATA_IMAGE_URI_RE.test(src);
      }
      return false;
    },
    disallowedTagsMode: 'discard',
  });

  if (preservedStyles.length === 0) return cleanedHtml;

  const stylesPrefix: string[] = [];
  let output = cleanedHtml.replace(
    /@@MINDBOX_STYLE_(\d+)@@/g,
    (_m, idxStr: string) => {
      const idx = parseInt(idxStr, 10);
      const tag = preservedStyles[idx];
      if (!tag) return '';
      preservedStyles[idx] = '';
      return tag;
    },
  );
  // Styles extracted from <head> are placed at the top so they apply to the body.
  for (const leftover of preservedStyles) {
    if (leftover) stylesPrefix.push(leftover);
  }
  return `${stylesPrefix.join('\n')}${output}`;
}

export interface MaskedHtmlBlocks {
  masked: string;
  blocks: string[];
}

export interface MaskHtmlBlocksOptions {
  /** Whether to also mask `<pre>...</pre>` and `<code>...</code>` blocks (default: true). */
  includeCode?: boolean;
  /** Sentinel prefix (defaults to PUA `\uE002MBXBLK` containing no Markdown/LaTeX metacharacters). */
  prefix?: string;
  /** Sentinel suffix (defaults to PUA `\uE003`). */
  suffix?: string;
}

export interface InlineTagToken {
  tag: string;
  isOpen: boolean;
  isClose: boolean;
  raw: string;
}

export interface InlineMaskedHtml {
  masked: string;
  inlineTags: InlineTagToken[];
  blocks: string[];
}

export const BLOCK_SENTINEL_PREFIX = '\uE002MBXBLK';
export const BLOCK_SENTINEL_SUFFIX = '\uE003';
export const INLINE_SENTINEL_PREFIX = '\uE000MBXTAG';
export const INLINE_SENTINEL_SUFFIX = '\uE001';

const BLOCK_SENTINEL_RE = /\uE002MBXBLK(\d+)\uE003/g;
const INLINE_SENTINEL_RE = /\uE000MBXTAG(\d+)\uE001/g;

const PROTECTED_WITH_CODE_RE =
  /<!--[\s\S]*?-->|<style\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/style>|<svg\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/svg>|<script\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/script>|<template\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/template>|<pre\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/pre>|<code\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/code>/gi;

const PROTECTED_NO_CODE_RE =
  /<!--[\s\S]*?-->|<style\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/style>|<svg\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/svg>|<script\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/script>|<template\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/template>/gi;

const HTML_TAG_WITH_ATTRS_RE =
  /<(\/?)([A-Za-z][A-Za-z0-9:-]*)(\s(?:"[^"]*"|'[^']*'|[^>"'])*|\s*\/?)>/g;

const ANY_OPEN_TAG_RE =
  /<[A-Za-z][A-Za-z0-9:-]*((?:\s(?:"[^"]*"|'[^']*'|[^>"'])*)?)\s*\/?>/g;

const TAG_ATTR_RE =
  /\s+([A-Za-z_:][A-Za-z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Masks protected HTML blocks (`<style>`, `<svg>`, `<script>`, `<template>`, comments,
 * and optionally `<pre>`/`<code>`) using Private-Use-Area sentinels with zero LaTeX/Markdown metacharacters.
 */
export function maskHtmlBlocks(
  html: string,
  options: MaskHtmlBlocksOptions = {},
): MaskedHtmlBlocks {
  const {
    includeCode = true,
    prefix = BLOCK_SENTINEL_PREFIX,
    suffix = BLOCK_SENTINEL_SUFFIX,
  } = options;
  const blocks: string[] = [];
  const pattern = includeCode ? PROTECTED_WITH_CODE_RE : PROTECTED_NO_CODE_RE;
  pattern.lastIndex = 0;

  const masked = html.replace(pattern, (block) => {
    const idx = blocks.length;
    blocks.push(block);
    return `${prefix}${idx}${suffix}`;
  });

  return { masked, blocks };
}

/**
 * Restores blocks previously masked by `maskHtmlBlocks`.
 */
export function restoreHtmlBlocks(
  html: string,
  blocks: string[],
  prefix = BLOCK_SENTINEL_PREFIX,
  suffix = BLOCK_SENTINEL_SUFFIX,
): string {
  if (blocks.length === 0) return html;
  const re =
    prefix === BLOCK_SENTINEL_PREFIX && suffix === BLOCK_SENTINEL_SUFFIX
      ? BLOCK_SENTINEL_RE
      : new RegExp(`${escapeRegExp(prefix)}(\\d+)${escapeRegExp(suffix)}`, 'g');
  re.lastIndex = 0;
  return html.replace(re, (_m, idxStr: string) => {
    return blocks[parseInt(idxStr, 10)] ?? '';
  });
}

/**
 * Masks protected container blocks plus individual HTML tags so inline syntax transforms
 * (math, `==highlight==`) preserve safe inline formatting tags while never crossing block boundaries
 * or rewriting attribute values.
 */
export function maskHtmlForInlineSyntax(
  html: string,
  safeInlineTags: ReadonlySet<string>,
): InlineMaskedHtml {
  const { masked: blocksMasked, blocks } = maskHtmlBlocks(html, {
    includeCode: true,
  });
  const inlineTags: InlineTagToken[] = [];

  HTML_TAG_WITH_ATTRS_RE.lastIndex = 0;
  const masked = blocksMasked.replace(
    HTML_TAG_WITH_ATTRS_RE,
    (full, slash: string, tagName: string, rest: string) => {
      const lowerTag = tagName.toLowerCase();
      if (safeInlineTags.has(lowerTag)) {
        const isClose = slash === '/';
        const isSelfClosing = !isClose && /\/\s*$/.test(rest);
        const idx = inlineTags.length;
        inlineTags.push({
          tag: lowerTag,
          isOpen: !isClose && !isSelfClosing,
          isClose,
          raw: full,
        });
        return `${INLINE_SENTINEL_PREFIX}${idx}${INLINE_SENTINEL_SUFFIX}`;
      }
      const blkIdx = blocks.length;
      blocks.push(full);
      return `${BLOCK_SENTINEL_PREFIX}${blkIdx}${BLOCK_SENTINEL_SUFFIX}`;
    },
  );

  return { masked, inlineTags, blocks };
}

/**
 * Verifies that an inline expression contains no block sentinels (`\uE002`)
 * and that any inline formatting tag sentinels (`\uE000`) inside it are properly balanced.
 */
export function hasBalancedInlineTags(
  expr: string,
  inlineTags: readonly InlineTagToken[],
): boolean {
  if (expr.includes('\uE002')) return false;
  if (!expr.includes('\uE000')) return true;

  const stack: string[] = [];
  INLINE_SENTINEL_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INLINE_SENTINEL_RE.exec(expr)) !== null) {
    const token = inlineTags[parseInt(m[1], 10)];
    if (!token) return false;
    if (token.isOpen) {
      stack.push(token.tag);
    } else if (token.isClose) {
      if (stack.length === 0 || stack[stack.length - 1] !== token.tag) {
        return false;
      }
      stack.pop();
    }
  }
  return stack.length === 0;
}

/**
 * Restores only inline tag sentinels (`\uE000MBXTAG...\uE001`).
 */
export function restoreInlineTags(
  html: string,
  inlineTags: readonly InlineTagToken[],
): string {
  if (inlineTags.length === 0 || !html.includes('\uE000')) return html;
  INLINE_SENTINEL_RE.lastIndex = 0;
  return html.replace(INLINE_SENTINEL_RE, (_m, idxStr: string) => {
    return inlineTags[parseInt(idxStr, 10)]?.raw ?? '';
  });
}

/**
 * Restores both inline tag sentinels and protected block sentinels produced by `maskHtmlForInlineSyntax`.
 */
export function restoreInlineMaskedHtml(
  html: string,
  inlineTags: readonly InlineTagToken[],
  blocks: string[],
): string {
  return restoreHtmlBlocks(restoreInlineTags(html, inlineTags), blocks);
}

/**
 * Reads an attribute value from an HTML tag's attribute substring without falsely matching
 * `data-*` prefixes (e.g. `data-id`) or text inside other attributes' quotes.
 */
export function getHtmlTagAttr(attrs: string, attrName: string): string | null {
  if (!attrs) return null;
  const target = attrName.toLowerCase();
  const input = /^\s/.test(attrs) ? attrs : ` ${attrs}`;
  TAG_ATTR_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TAG_ATTR_RE.exec(input)) !== null) {
    if (m[1].toLowerCase() === target) {
      return m[2] ?? m[3] ?? m[4] ?? '';
    }
  }
  return null;
}

/**
 * Collects all non-empty explicit `id` attribute values across opening tags in an HTML string.
 */
export function collectExplicitElementIds(html: string): Set<string> {
  const ids = new Set<string>();
  ANY_OPEN_TAG_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ANY_OPEN_TAG_RE.exec(html)) !== null) {
    const attrs = m[1];
    if (!attrs) continue;
    const idVal = getHtmlTagAttr(attrs, 'id');
    if (idVal) ids.add(idVal);
  }
  return ids;
}
