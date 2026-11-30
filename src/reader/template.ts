import type { Direction, Highlight, Note } from '../data/types';
import {
  renderNoteBody,
  renderCommentToHtml,
  extractTocFromHtml,
  computeNoteStatsFromHtml,
  stripBodyTags,
  type NoteStats,
} from '../domain/markdown';
import type { Theme } from '../theme';
import type { TocHeading } from './bridge';
import { buildReaderScript } from './reader-script';

export type HtmlViewerMode = 'reader' | 'interactive';

export interface RenderNoteOptions {
  fontSize?: number;
  direction?: Direction;
  initialScrollRatio?: number;
  includeScript?: boolean;
  includeHeaderStats?: boolean;
  highlights?: Highlight[];
  htmlMode?: HtmlViewerMode;
}

export interface PreparedRenderedNote {
  html: string;
  bodyHtml: string;
  headings: TocHeading[];
  plainText: string;
  stats: NoteStats;
}

export function themeToCssVars(theme: Theme): Record<string, string> {
  return {
    '--bg': theme.background,
    '--surface': theme.surface,
    '--text': theme.text,
    '--muted': theme.muted,
    '--h1': theme.h1,
    '--h2': theme.h2,
    '--h3': theme.h3,
    '--h4': theme.h4,
    '--border': theme.border,
    '--panel': theme.panel,
    '--panel2': theme.panel2,
    '--panel3': theme.panel3,
    '--popover': theme.popover,
    '--callout': theme.callout,
    '--gold-callout': theme.goldCallout,
    '--gold-border': theme.goldBorder,
    '--hl-yellow': theme.highlight.yellow,
    '--hl-green': theme.highlight.green,
    '--hl-blue': theme.highlight.blue,
    '--hl-pink': theme.highlight.pink,
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripExternalNetworkLoaders(rawHtml: string): string {
  return rawHtml
    .replace(
      /<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi,
      '',
    )
    .replace(
      /<script\b[^>]*\bsrc\s*=\s*["']?(?:https?:|\/\/)[^>]*>[\s\S]*?<\/script>/gi,
      '',
    )
    .replace(
      /<link\b[^>]*\bhref\s*=\s*["']?(?:https?:|\/\/)[^>]*>/gi,
      '',
    )
    .replace(
      /<iframe\b[^>]*\bsrc\s*=\s*["']?(?:https?:|\/\/)[^>]*>[\s\S]*?<\/iframe>/gi,
      '',
    )
    .replace(
      /<img\b([^>]*?)\bsrc\s*=\s*["']?(?:https?:|\/\/)[^"'\s>]*["']?([^>]*)>/gi,
      '',
    );
}

function buildInteractiveBridgeScript(initialScrollRatio = 0): string {
  const safeRatio = Number.isFinite(initialScrollRatio)
    ? Math.max(0, Math.min(1, initialScrollRatio))
    : 0;
  return `<script>
(function () {
  function postToApp(msg) {
    var payload = JSON.stringify(msg);
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(payload);
    } else if (window.parent && window.parent !== window) {
      window.parent.postMessage(payload, '*');
    }
  }
  function collectHeadings() {
    var nodes = document.querySelectorAll('h1, h2, h3');
    var list = [];
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el.id) el.id = 'h-' + i;
      var level = parseInt(el.tagName.substring(1), 10);
      var text = (el.textContent || '').trim();
      if (text) list.push({ id: el.id, level: level, text: text });
    }
    return list;
  }
  var lastProgress = -1;
  var lastTs = 0;
  function emitProgress(force) {
    var now = Date.now();
    var st = window.scrollY || document.documentElement.scrollTop || 0;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var p = max > 0 ? Math.max(0, Math.min(1, st / max)) : 0;
    if (force || now - lastTs >= 140 || Math.abs(p - lastProgress) >= 0.02) {
      lastProgress = p;
      lastTs = now;
      postToApp({ type: 'SCROLL_PROGRESS', progress: p });
    }
  }
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(function () {
        ticking = false;
        emitProgress(false);
      });
    }
  }, { passive: true });
  document.addEventListener('click', function (e) {
    var t = e.target;
    while (t && t.tagName !== 'A') t = t.parentElement;
    if (!t) return;
    var href = t.getAttribute('href');
    if (!href || href.charAt(0) === '#') return;
    if (/^https?:/i.test(href) || /^mailto:/i.test(href)) {
      e.preventDefault();
      postToApp({ type: 'LINK_TAPPED', url: href });
    }
  });
  window.__mindboxReceiveMessage = function (msg) {
    if (!msg || !msg.type) return;
    if (msg.type === 'SCROLL_TO_HEADING') {
      var target = document.getElementById(msg.headingId);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (msg.type === 'SET_DIRECTION') {
      document.documentElement.setAttribute('dir', msg.direction || 'auto');
    } else if (msg.type === 'SET_FONT_SIZE') {
      document.documentElement.style.fontSize = String(msg.percent || 100) + '%';
    }
  };
  window.addEventListener('message', function (ev) {
    try {
      var data = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
      window.__mindboxReceiveMessage(data);
    } catch (_) {}
  });
  function init() {
    postToApp({ type: 'TOC', headings: collectHeadings() });
    if (${safeRatio} > 0) {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      if (max > 0) window.scrollTo(0, Math.round(max * ${safeRatio}));
    }
    emitProgress(true);
    postToApp({ type: 'READY' });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
</script>`;
}

/**
 * Renders a self-contained HTML file as a faithful offline Interactive HTML Viewer page
 * with strict network-blocking CSP (no remote scripts/images/connections allowed).
 */
export function renderInteractiveHtmlDocument(
  note: Pick<Note, 'title' | 'content'>,
  options: Pick<RenderNoteOptions, 'initialScrollRatio' | 'includeScript'> = {},
): string {
  const cspMeta =
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; connect-src \'none\'; frame-src \'none\'; object-src \'none\'; img-src data:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; font-src data:;" />';
  const stripped = stripExternalNetworkLoaders(note.content || '');
  const bridge =
    options.includeScript === false
      ? ''
      : buildInteractiveBridgeScript(options.initialScrollRatio ?? 0);

  if (/<html\b/i.test(stripped)) {
    let out = /<head\b[^>]*>/i.test(stripped)
      ? stripped.replace(/<head\b([^>]*)>/i, `<head$1>\n  ${cspMeta}`)
      : stripped.replace(
          /<html\b([^>]*)>/i,
          `<html$1>\n<head>\n  <meta charset="utf-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  ${cspMeta}\n</head>`,
        );
    if (bridge) {
      out = /<\/body>/i.test(out)
        ? out.replace(/<\/body>/i, `${bridge}\n</body>`)
        : `${out}\n${bridge}`;
    }
    return out;
  }

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  ${cspMeta}
  <title>${escapeHtml(note.title || 'HTML Note')}</title>
</head>
<body>
${stripped}
${bridge}
</body>
</html>`;
}

/**
 * Single-pass helper that renders note body once and derives full Reader HTML, TOC headings,
 * plain text for highlight matching, and stats without repeating sanitization/parsing.
 */
export function prepareRenderedNoteHtml(
  note: Pick<Note, 'title' | 'format' | 'content'>,
  theme: Theme,
  options: RenderNoteOptions = {},
): PreparedRenderedNote {
  if (note.format === 'html' && options.htmlMode === 'interactive') {
    const html = renderInteractiveHtmlDocument(note, options);
    const headings = extractTocFromHtml(note.content || '');
    const plainText = stripBodyTags(note.content || '');
    const stats = computeNoteStatsFromHtml(note.content || '', headings.length);
    return { html, bodyHtml: note.content || '', headings, plainText, stats };
  }

  const fontSize = options.fontSize ?? 100;
  const direction = options.direction ?? 'auto';
  const includeScript = options.includeScript ?? true;
  const includeHeaderStats = options.includeHeaderStats ?? true;
  const initialScrollRatio = options.initialScrollRatio ?? 0;

  const vars = themeToCssVars(theme);
  const rootVarsCss = Object.entries(vars)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join('\n');

  const bodyHtml = renderNoteBody(note);
  const headings = extractTocFromHtml(bodyHtml);
  const plainText = stripBodyTags(bodyHtml);
  const stats = computeNoteStatsFromHtml(bodyHtml, headings.length);

  const enrichedHighlights = (options.highlights ?? []).map((h) => ({
    ...h,
    renderedCommentHtml:
      h.comment && h.comment.trim() ? renderCommentToHtml(h.comment) : '',
  }));
  const highlightsJson = JSON.stringify(enrichedHighlights).replace(
    /<\//g,
    '<\\/',
  );

  const quickChipsHtml =
    includeHeaderStats && headings.length > 0
      ? `<div class="quick-chips">${headings
          .slice(0, 6)
          .map(
            (h) =>
              `<button class="chip" type="button" data-jump-id="${escapeHtml(h.id)}">${escapeHtml(h.text)}</button>`,
          )
          .join('')}</div>`
      : '';

  const statsHtml =
    includeHeaderStats && stats.words > 0
      ? `<div class="page-stats"><span>${stats.words} words</span><span>·</span><span>${stats.minutes} min read</span><span>·</span><span>${stats.headings} section${stats.headings === 1 ? '' : 's'}</span><span class="fmt-pill">${note.format.toUpperCase()}</span></div>`
      : '';

  const dirAttr =
    direction === 'rtl' || direction === 'ltr' ? ` dir="${direction}"` : ' dir="auto"';

  const html = `<!DOCTYPE html>
<html${dirAttr}>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline';" />
  <style>
    :root {
${rootVarsCss}
      --font-scale: ${fontSize / 100};
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background-color: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans Arabic", Tahoma, Arial, sans-serif;
      font-size: calc(17px * var(--font-scale));
      line-height: 1.85;
      overflow-x: hidden;
      -webkit-text-size-adjust: 100%;
    }
    main {
      max-width: 880px;
      margin: 0 auto;
      padding: 12px 16px 72px;
    }
    .doc-header {
      margin-bottom: 14px;
    }
    .note-title {
      background: linear-gradient(90deg, var(--h1), var(--h2));
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      color: var(--h1);
      font-size: 1.5em;
      font-weight: 800;
      line-height: 1.35;
      margin: 4px 0 6px;
    }
    .page-stats {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      font-size: 0.76em;
      color: var(--muted);
      margin-bottom: 8px;
    }
    .fmt-pill {
      padding: 1px 7px;
      border-radius: 6px;
      background: var(--panel3);
      color: var(--h4);
      font-weight: 700;
      font-size: 0.9em;
    }
    .quick-chips {
      display: flex;
      gap: 6px;
      overflow-x: auto;
      padding-bottom: 4px;
      scrollbar-width: none;
    }
    .quick-chips::-webkit-scrollbar { display: none; }
    .chip {
      border: 1px solid var(--border);
      background: var(--panel);
      color: var(--text);
      border-radius: 999px;
      padding: 4px 10px;
      font-size: 0.74em;
      white-space: nowrap;
      cursor: pointer;
    }
    .chip:hover { border-color: var(--h2); color: var(--h2); }
    h1 { color: var(--h1); font-size: 1.47em; font-weight: 700; margin-top: 1.05em; margin-bottom: 0.4em; }
    h2 { color: var(--h2); font-size: 1.24em; font-weight: 700; margin-top: 1.15em; margin-bottom: 0.35em; }
    h3 { color: var(--h3); font-size: 1.06em; font-weight: 700; margin-top: 1em; margin-bottom: 0.3em; }
    h4 { color: var(--h4); font-size: 0.96em; font-weight: 700; margin-top: 0.9em; margin-bottom: 0.25em; }
    p { margin: 0.55em 0; overflow-wrap: anywhere; }
    a { color: var(--h2); text-decoration: underline; word-break: break-word; }
    ul, ol { padding-inline-start: 22px; margin: 0.5em 0; }
    ul ul, ol ul, ul ol, ol ol { margin: 0.25em 0; }
    li { margin: 0.2em 0; overflow-wrap: anywhere; }
    li::marker { color: var(--h1); }
    li.task { list-style: none; margin-inline-start: -18px; }
    li.task input[type="checkbox"] {
      width: 18px;
      height: 18px;
      vertical-align: middle;
      margin-inline-end: 7px;
      accent-color: var(--h2);
      cursor: pointer;
    }
    li.task.task-done { opacity: 0.72; }
    blockquote {
      margin: 12px 0;
      padding: 10px 14px;
      border-inline-start: 3px solid var(--h2);
      background: var(--panel);
      border-radius: 8px;
      overflow-wrap: anywhere;
    }
    blockquote blockquote {
      margin: 8px 0 4px;
      background: var(--panel2);
      border-inline-start-color: var(--h3);
    }
    .box {
      background: var(--callout);
      border-inline-start: 4px solid var(--h2);
      padding: 11px 14px;
      border-radius: 10px;
      margin: 14px 0;
    }
    .box p:first-child, .gold p:first-child { margin-top: 0; }
    .box p:last-child, .gold p:last-child { margin-bottom: 0; }
    .gold {
      background: var(--gold-callout);
      border-inline-start: 4px solid var(--gold-border);
      padding: 11px 14px;
      border-radius: 10px;
      margin: 14px 0;
    }
    code {
      color: var(--h4);
      background: var(--panel3);
      padding: 2px 7px;
      border-radius: 6px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.88em;
    }
    .code-block {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 12px;
      margin: 14px 0;
      overflow: hidden;
      direction: ltr;
      text-align: left;
    }
    .code-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6px 12px;
      background: var(--panel3);
      border-bottom: 1px solid var(--border);
    }
    .code-lang {
      font-size: 0.72em;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: var(--muted);
    }
    .code-copy-btn {
      border: 1px solid var(--border);
      background: var(--panel);
      color: var(--text);
      border-radius: 6px;
      padding: 2px 9px;
      font-size: 0.72em;
      font-weight: 600;
      cursor: pointer;
    }
    pre {
      margin: 0;
      padding: 12px 14px;
      overflow-x: auto;
      line-height: 1.48;
      font-size: 0.85em;
      direction: ltr;
      text-align: left;
    }
    pre code { background: transparent; padding: 0; color: var(--text); font-size: 1em; }
    .tok-keyword { color: var(--h1); font-weight: 600; }
    .tok-type { color: var(--h2); }
    .tok-string { color: var(--h3); }
    .tok-number { color: var(--h4); }
    .tok-comment { color: var(--muted); font-style: italic; }
    .table-wrap {
      overflow-x: auto;
      max-width: 100%;
      margin: 14px 0;
      border: 1px solid var(--border);
      border-radius: 10px;
      -webkit-overflow-scrolling: touch;
    }
    table { border-collapse: collapse; width: 100%; min-width: 280px; }
    th, td { border-bottom: 1px solid var(--border); padding: 10px 12px; text-align: start; font-size: 0.92em; overflow-wrap: anywhere; }
    tr:last-child td { border-bottom: none; }
    th { background: var(--panel); font-weight: 700; }
    hr { border: none; border-top: 1px solid var(--border); margin: 20px 0; }
    img, svg { max-width: 100%; height: auto; }
    img { border-radius: 8px; display: block; margin: 10px auto; }
    details { background: var(--panel); border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; margin: 10px 0; }
    summary { cursor: pointer; font-weight: 600; }
    .empty { color: var(--muted); font-style: italic; }

    /* Highlights & hover comments */
    mark.hl, mark.md-hl {
      color: inherit;
      padding: 1px 2px;
      border-radius: 4px;
      cursor: pointer;
    }
    mark[data-color="yellow"] { background-color: var(--hl-yellow); }
    mark[data-color="green"] { background-color: var(--hl-green); }
    mark[data-color="blue"] { background-color: var(--hl-blue); }
    mark[data-color="pink"] { background-color: var(--hl-pink); }
    mark.hl.has-comment {
      border-bottom: 2px dotted var(--text);
    }
    @keyframes hlFlash {
      0%, 100% { outline: 0 solid transparent; }
      30%, 70% { outline: 3px solid var(--h2); }
    }
    mark.hl-flash {
      animation: hlFlash 1.2s ease;
    }
    #mindbox-hover-card {
      position: fixed;
      z-index: 9999;
      max-width: 290px;
      background: var(--popover);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 10px 14px;
      font-size: 0.84em;
      line-height: 1.55;
      box-shadow: 0 10px 28px rgba(0,0,0,0.48);
      pointer-events: none;
    }
    #mindbox-hover-card p { margin: 3px 0; }
    #mindbox-hover-card .code-block { margin: 6px 0; }
    #mindbox-hover-card .code-copy-btn { display: none; }

    /* Offline LaTeX Math */
    .math-block {
      margin: 12px 0;
      padding: 10px 14px;
      background: var(--panel);
      border-radius: 8px;
      text-align: center;
      overflow-x: auto;
      font-family: "Cambria Math", "Times New Roman", Georgia, serif;
      font-size: 1.08em;
    }
    .math-inline {
      font-family: "Cambria Math", "Times New Roman", Georgia, serif;
      padding: 0 2px;
    }
    .m-frac {
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      vertical-align: middle;
      margin: 0 3px;
      font-size: 0.86em;
      line-height: 1.15;
    }
    .m-num { border-bottom: 1px solid currentColor; padding: 0 3px 1px; }
    .m-den { padding: 1px 3px 0; }
    .m-rad { border-top: 1px solid currentColor; padding: 0 2px; margin-left: 1px; }
    .m-bar { border-top: 1px solid currentColor; padding-top: 1px; }
    .m-hat { text-decoration: overline; }
    .m-text { font-family: inherit; }
    .m-bold, .m-bb { font-weight: 700; }
    .m-op { font-style: normal; margin: 0 2px; }
    .m-row { line-height: 1.5; }
    .m-cases { display: inline-flex; align-items: center; gap: 6px; text-align: start; }
    .m-brace { font-size: 1.9em; line-height: 1; font-weight: 300; }
    .m-rows { display: inline-flex; flex-direction: column; gap: 2px; }
    .m-case-gap { display: inline-block; width: 14px; }
    .m-matrix { display: inline-flex; align-items: center; gap: 4px; vertical-align: middle; }
    .m-delim { font-size: 1.7em; line-height: 1; font-weight: 300; }
    .m-mgrid { display: inline-flex; flex-direction: column; gap: 3px; }
    .m-mrow { display: flex; justify-content: center; gap: 12px; }
    .m-cell { min-width: 14px; text-align: center; }
    .m-binom { display: inline-flex; align-items: center; }
    .m-binom-inner { margin: 0 1px; }
    .m-num-plain, .m-den-plain { padding: 0 2px; }

    @media print {
      * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      html, body { background-color: var(--bg) !important; color: var(--text) !important; }
      .quick-chips, #mindbox-hover-card { display: none !important; }
    }
  </style>
</head>
<body>
  <main>
    <div class="doc-header">
      <h1 class="note-title" dir="auto">${escapeHtml(note.title || 'Untitled')}</h1>
      ${statsHtml}
      ${quickChipsHtml}
    </div>
    <div id="note-body">
      ${bodyHtml || '<p class="empty">This note is empty. Tap Edit to start writing.</p>'}
    </div>
  </main>
  ${includeScript ? `<script>\n${buildReaderScript(initialScrollRatio, highlightsJson)}\n</script>` : ''}
</body>
</html>`;

  return { html, bodyHtml, headings, plainText, stats };
}

/**
 * Renders a note into a complete offline HTML page styled with CSS variables
 * so theme, font size, direction, and highlights update instantly without reload.
 */
export function renderNoteToHTML(
  note: Pick<Note, 'title' | 'format' | 'content'>,
  theme: Theme,
  options: RenderNoteOptions = {},
): string {
  return prepareRenderedNoteHtml(note, theme, options).html;
}
