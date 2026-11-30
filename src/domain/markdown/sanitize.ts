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

/**
 * Cleans raw HTML before rendering in the Reader WebView.
 * Strips scripts, iframes, forms, external images, event handlers, and javascript: links,
 * while safely preserving offline <style> CSS, <svg> charts, semantic layout tags, and data: images.
 */
export function cleanHtml(rawHtml: string): string {
  const preservedStyles: string[] = [];
  const withoutRawStyles = rawHtml.replace(
    /<style\b[^>]*>([\s\S]*?)<\/style>/gi,
    (_m, cssBody: string) => {
      const cleanedCss = sanitizeCssText(cssBody).trim();
      if (!cleanedCss) return '';
      const token = `@@MINDBOX_STYLE_${preservedStyles.length}@@`;
      preservedStyles.push(`<style>${cleanedCss}</style>`);
      return token;
    },
  );

  // Extract body if a full document shell is present, keeping styles extracted above.
  const bodyMatch = withoutRawStyles.match(/<body\b[^>]*>([\s\S]*)<\/body>/i);
  const contentToClean = bodyMatch ? bodyMatch[1] : withoutRawStyles;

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
