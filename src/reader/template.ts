import type { Direction, Highlight, Note } from '../data/types';
import {
  renderNoteBody,
  renderCommentToHtml,
  extractTocFromHtml,
  extractReadablePlainText,
  stripBodyTags,
  type NoteStats,
} from '../domain/markdown';
import type { Theme } from '../theme';
import type { TocHeading } from './bridge';
import {
  buildCollectHeadingsScript,
  buildPostToAppScript,
  buildReaderScript,
  safeJsonForScript,
} from './reader-script';

export type HtmlViewerMode = 'reader' | 'interactive';

export interface RenderNoteOptions {
  fontSize?: number;
  direction?: Direction;
  initialScrollRatio?: number;
  includeScript?: boolean;
  includeHeaderStats?: boolean;
  suppressDuplicateTitle?: boolean;
  highlights?: Highlight[];
  htmlMode?: HtmlViewerMode;
  renderId?: string;
}

export interface PreparedRenderedNote {
  html: string;
  bodyHtml: string;
  headings: TocHeading[];
  plainText: string;
  stats: NoteStats;
}

export type HtmlSegmentKind =
  | 'text'
  | 'comment'
  | 'doctype'
  | 'script'
  | 'style'
  | 'textarea'
  | 'title'
  | 'tag';

export interface HtmlTopLevelSegment {
  kind: HtmlSegmentKind;
  start: number;
  end: number;
  raw: string;
  tagName?: string;
  isClosing?: boolean;
  selfClosing?: boolean;
  openTagEnd?: number;
  closeTagStart?: number;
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
    '--accent': theme.accent,
    '--on-accent': theme.onAccent,
    '--accent-soft': theme.accentSoft,
    '--alt-row': theme.alternateRow,
    '--border': theme.border,
    '--border-strong': theme.borderStrong,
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

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  bull: '•',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
  times: '×',
  divide: '÷',
  plusmn: '±',
  deg: '°',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
};

function decodeBasicEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(
    /&(?:#(\d+)|#x([0-9a-f]+)|([a-z][a-z0-9]*));/gi,
    (full, dec: string | undefined, hex: string | undefined, named: string | undefined) => {
      if (dec !== undefined) {
        const cp = parseInt(dec, 10);
        if (cp > 0 && cp <= 0x10ffff) {
          try {
            return String.fromCodePoint(cp);
          } catch {
            return full;
          }
        }
        return full;
      }
      if (hex !== undefined) {
        const cp = parseInt(hex, 16);
        if (cp > 0 && cp <= 0x10ffff) {
          try {
            return String.fromCodePoint(cp);
          } catch {
            return full;
          }
        }
        return full;
      }
      if (named !== undefined) {
        return NAMED_HTML_ENTITIES[named.toLowerCase()] ?? full;
      }
      return full;
    },
  );
}

function isAsciiAlpha(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isTagNameChar(code: number): boolean {
  return (
    isAsciiAlpha(code) ||
    (code >= 48 && code <= 57) ||
    code === 45 || // '-'
    code === 58 // ':'
  );
}

function findHtmlTagEnd(html: string, start: number): number {
  let quote: '"' | "'" | null = null;
  for (let i = start + 1; i < html.length; i++) {
    const ch = html[i];
    if (quote !== null) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return html.length - 1;
}

type RawTextTagName = 'script' | 'style' | 'textarea' | 'title';

function findRawTextCloseTag(
  html: string,
  from: number,
  tagName: RawTextTagName,
): { closeTagStart: number; closeTagEnd: number } | null {
  const closeRe = new RegExp(`</${tagName}(?=[\\s/>])`, 'gi');
  closeRe.lastIndex = from;
  const match = closeRe.exec(html);
  if (!match) return null;
  const closeGt = html.indexOf('>', match.index + 2 + tagName.length);
  return {
    closeTagStart: match.index,
    closeTagEnd: closeGt !== -1 ? closeGt : html.length - 1,
  };
}

/**
 * Lightweight HTML5-compliant top-level segment scanner.
 * Recognizes comments, declarations, <script>...</script>, <style>...</style>, and HTML tags
 * without matching tags or quotes inside <script>, <style>, or <!--...--> comments.
 */
export function scanHtmlTopLevel(html: string): HtmlTopLevelSegment[] {
  const segments: HtmlTopLevelSegment[] = [];
  let textStart = 0;
  let i = 0;

  const flushText = (end: number) => {
    if (end > textStart) {
      segments.push({
        kind: 'text',
        start: textStart,
        end,
        raw: html.slice(textStart, end),
      });
    }
  };

  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) break;

    if (html.startsWith('<!--', lt)) {
      flushText(lt);
      const closeIdx = html.indexOf('-->', lt + 4);
      const end = closeIdx !== -1 ? closeIdx + 3 : html.length;
      segments.push({
        kind: 'comment',
        start: lt,
        end,
        raw: html.slice(lt, end),
      });
      i = end;
      textStart = end;
      continue;
    }

    const nextChar = html[lt + 1];
    if (nextChar === '!' || nextChar === '?') {
      flushText(lt);
      const tagEnd = findHtmlTagEnd(html, lt);
      const end = Math.min(html.length, tagEnd + 1);
      segments.push({
        kind: 'doctype',
        start: lt,
        end,
        raw: html.slice(lt, end),
      });
      i = end;
      textStart = end;
      continue;
    }

    const isClosing = nextChar === '/';
    const nameStart = isClosing ? lt + 2 : lt + 1;
    if (
      nameStart >= html.length ||
      !isAsciiAlpha(html.charCodeAt(nameStart))
    ) {
      i = lt + 1;
      continue;
    }

    let nameEnd = nameStart + 1;
    while (nameEnd < html.length && isTagNameChar(html.charCodeAt(nameEnd))) {
      nameEnd++;
    }
    const tagName = html.slice(nameStart, nameEnd).toLowerCase();
    const tagEnd = findHtmlTagEnd(html, lt);
    const openEnd = Math.min(html.length, tagEnd + 1);
    const rawTag = html.slice(lt, openEnd);
    const selfClosing =
      !isClosing &&
      rawTag.length >= 2 &&
      rawTag.endsWith('>') &&
      rawTag.slice(0, -1).trimEnd().endsWith('/');

    flushText(lt);

    if (
      !isClosing &&
      (tagName === 'script' ||
        tagName === 'style' ||
        tagName === 'textarea' ||
        tagName === 'title')
    ) {
      if (selfClosing) {
        segments.push({
          kind: tagName,
          start: lt,
          end: openEnd,
          raw: rawTag,
          tagName,
          isClosing: false,
          selfClosing: true,
          openTagEnd: openEnd,
          closeTagStart: openEnd,
        });
        i = openEnd;
        textStart = openEnd;
      } else {
        const closeInfo = findRawTextCloseTag(html, openEnd, tagName);
        const end = closeInfo
          ? Math.min(html.length, closeInfo.closeTagEnd + 1)
          : html.length;
        segments.push({
          kind: tagName,
          start: lt,
          end,
          raw: html.slice(lt, end),
          tagName,
          isClosing: false,
          selfClosing: false,
          openTagEnd: openEnd,
          closeTagStart: closeInfo ? closeInfo.closeTagStart : html.length,
        });
        i = end;
        textStart = end;
      }
      continue;
    }

    segments.push({
      kind: 'tag',
      start: lt,
      end: openEnd,
      raw: rawTag,
      tagName,
      isClosing,
      selfClosing,
    });
    i = openEnd;
    textStart = openEnd;
  }

  flushText(html.length);
  return segments;
}

function getHtmlAttribute(rawTag: string, attrName: string): string | null {
  const target = attrName.toLowerCase();
  let pos = 1;
  if (rawTag[pos] === '/') pos++;
  while (pos < rawTag.length && isTagNameChar(rawTag.charCodeAt(pos))) {
    pos++;
  }

  while (pos < rawTag.length) {
    while (pos < rawTag.length && /\s/.test(rawTag[pos])) pos++;
    if (
      pos >= rawTag.length ||
      rawTag[pos] === '>' ||
      (rawTag[pos] === '/' && rawTag[pos + 1] === '>')
    ) {
      break;
    }

    const nameStart = pos;
    while (pos < rawTag.length && !/[\s=/>]/.test(rawTag[pos])) {
      pos++;
    }
    const name = rawTag.slice(nameStart, pos).toLowerCase();
    if (!name) {
      pos++;
      continue;
    }

    while (pos < rawTag.length && /\s/.test(rawTag[pos])) pos++;
    let value = '';
    if (rawTag[pos] === '=') {
      pos++;
      while (pos < rawTag.length && /\s/.test(rawTag[pos])) pos++;
      const quote = rawTag[pos];
      if (quote === '"' || quote === "'") {
        pos++;
        const valStart = pos;
        while (pos < rawTag.length && rawTag[pos] !== quote) pos++;
        value = rawTag.slice(valStart, pos);
        if (rawTag[pos] === quote) pos++;
      } else {
        const valStart = pos;
        while (pos < rawTag.length && !/[\s>]/.test(rawTag[pos])) pos++;
        value = rawTag.slice(valStart, pos);
      }
    }

    if (name === target) {
      return value;
    }
  }

  return null;
}

function isRemoteLoaderUrl(url: string): boolean {
  const normalized = url.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (!normalized || normalized.startsWith('#')) return false;
  if (normalized.startsWith('data:') || normalized.startsWith('blob:')) {
    return false;
  }
  if (normalized.startsWith('//')) return true;
  return /^[a-z][a-z0-9+.-]*:/i.test(normalized);
}

function hasRemoteSrcset(srcset: string): boolean {
  const candidates = srcset.split(',');
  for (const candidate of candidates) {
    const token = candidate.trim().split(/\s+/)[0] ?? '';
    if (token && isRemoteLoaderUrl(token)) return true;
  }
  return false;
}

function removeHtmlAttribute(rawTag: string, attrName: string): string {
  const re = new RegExp(
    `\\s+${attrName}(?:\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'>]+))?`,
    'gi',
  );
  return rawTag.replace(re, '');
}

function findMatchingCloseSegmentIndex(
  segments: HtmlTopLevelSegment[],
  openIndex: number,
  tagName: string,
): number {
  let depth = 1;
  for (let j = openIndex + 1; j < segments.length; j++) {
    const inner = segments[j];
    if (inner.kind === 'tag' && inner.tagName === tagName) {
      if (inner.isClosing) {
        depth--;
        if (depth === 0) return j;
      } else if (!inner.selfClosing) {
        depth++;
      }
    }
  }
  return -1;
}

function isMindboxBridgeScript(seg: HtmlTopLevelSegment): boolean {
  if (seg.kind !== 'script') return false;
  const openTag = seg.raw.slice(0, (seg.openTagEnd ?? seg.end) - seg.start);
  if (
    getHtmlAttribute(openTag, 'id') === 'mindbox-reader-script' ||
    getHtmlAttribute(openTag, 'data-mindbox-reader') === '1'
  ) {
    return true;
  }
  const bodyStart = (seg.openTagEnd ?? seg.end) - seg.start;
  const bodyEnd = (seg.closeTagStart ?? seg.end) - seg.start;
  const body = seg.raw.slice(bodyStart, bodyEnd);
  return body.includes('window.__mindboxReceiveMessage');
}

function stripSegments(
  segments: HtmlTopLevelSegment[],
  options: { stripMindboxBridge: boolean },
): string {
  const parts: string[] = [];

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (
      seg.kind === 'text' ||
      seg.kind === 'comment' ||
      seg.kind === 'doctype' ||
      seg.kind === 'style' ||
      seg.kind === 'textarea' ||
      seg.kind === 'title'
    ) {
      parts.push(seg.raw);
      continue;
    }

    if (seg.kind === 'script') {
      if (options.stripMindboxBridge && isMindboxBridgeScript(seg)) {
        continue;
      }
      const openTag = seg.raw.slice(
        0,
        (seg.openTagEnd ?? seg.end) - seg.start,
      );
      const src = getHtmlAttribute(openTag, 'src');
      if (src !== null && isRemoteLoaderUrl(src)) {
        continue;
      }
      parts.push(seg.raw);
      continue;
    }

    if (seg.kind === 'tag' && !seg.isClosing) {
      if (seg.tagName === 'base') {
        continue;
      }
      if (seg.tagName === 'meta') {
        const httpEquiv = getHtmlAttribute(seg.raw, 'http-equiv');
        const equivLower = httpEquiv ? httpEquiv.trim().toLowerCase() : '';
        if (
          equivLower === 'content-security-policy' ||
          equivLower === 'refresh'
        ) {
          continue;
        }
      } else if (seg.tagName === 'link') {
        const href = getHtmlAttribute(seg.raw, 'href');
        if (href !== null && isRemoteLoaderUrl(href)) {
          continue;
        }
      } else if (seg.tagName === 'img') {
        const src = getHtmlAttribute(seg.raw, 'src');
        if (src !== null && isRemoteLoaderUrl(src)) {
          continue;
        }
        const srcset = getHtmlAttribute(seg.raw, 'srcset');
        if (srcset !== null && hasRemoteSrcset(srcset)) {
          if (src === null) continue;
          parts.push(removeHtmlAttribute(seg.raw, 'srcset'));
          continue;
        }
      } else if (seg.tagName === 'source' || seg.tagName === 'track') {
        const src = getHtmlAttribute(seg.raw, 'src');
        const srcset = getHtmlAttribute(seg.raw, 'srcset');
        if (
          (src !== null && isRemoteLoaderUrl(src)) ||
          (srcset !== null && hasRemoteSrcset(srcset))
        ) {
          continue;
        }
      } else if (seg.tagName === 'video' || seg.tagName === 'audio') {
        let nextTag = seg.raw;
        const src = getHtmlAttribute(nextTag, 'src');
        if (src !== null && isRemoteLoaderUrl(src)) {
          nextTag = removeHtmlAttribute(nextTag, 'src');
        }
        const poster =
          seg.tagName === 'video' ? getHtmlAttribute(nextTag, 'poster') : null;
        if (poster !== null && isRemoteLoaderUrl(poster)) {
          nextTag = removeHtmlAttribute(nextTag, 'poster');
        }
        parts.push(nextTag);
        continue;
      } else if (seg.tagName === 'embed') {
        const src = getHtmlAttribute(seg.raw, 'src');
        if (src !== null && isRemoteLoaderUrl(src)) {
          continue;
        }
      } else if (seg.tagName === 'object') {
        const data = getHtmlAttribute(seg.raw, 'data');
        const archive = getHtmlAttribute(seg.raw, 'archive');
        const codebase = getHtmlAttribute(seg.raw, 'codebase');
        if (
          (data !== null && isRemoteLoaderUrl(data)) ||
          (archive !== null && isRemoteLoaderUrl(archive)) ||
          (codebase !== null && isRemoteLoaderUrl(codebase))
        ) {
          if (!seg.selfClosing) {
            const closeIndex = findMatchingCloseSegmentIndex(
              segments,
              i,
              'object',
            );
            if (closeIndex !== -1) i = closeIndex;
          }
          continue;
        }
      } else if (seg.tagName === 'iframe') {
        const src = getHtmlAttribute(seg.raw, 'src');
        if (src !== null && isRemoteLoaderUrl(src)) {
          if (!seg.selfClosing) {
            const closeIndex = findMatchingCloseSegmentIndex(
              segments,
              i,
              'iframe',
            );
            if (closeIndex !== -1) {
              i = closeIndex;
            }
          }
          continue;
        }
      }
    }

    parts.push(seg.raw);
  }

  return parts.join('');
}

/**
 * Strips remote network loaders (CSP meta, remote script/link/iframe/img) ONLY from
 * top-level HTML outside <style>, comments, and inline <script> bodies.
 */
export function stripExternalNetworkLoaders(rawHtml: string): string {
  const segments = scanHtmlTopLevel(rawHtml);
  return stripSegments(segments, { stripMindboxBridge: false });
}

function buildInteractiveBridgeScript(
  initialScrollRatio = 0,
  renderId?: string,
): string {
  const safeRatio = Number.isFinite(initialScrollRatio)
    ? Math.max(0, Math.min(1, initialScrollRatio))
    : 0;
  return `<script id="mindbox-reader-script" data-mindbox-reader="1">
(function () {
${buildPostToAppScript(renderId)}
${buildCollectHeadingsScript('h1, h2, h3')}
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
    if (!href) return;
    var trimmed = href.trim();
    if (trimmed.charAt(0) === '#') {
      var targetEl = document.getElementById(trimmed.slice(1));
      if (targetEl) {
        e.preventDefault();
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    e.preventDefault();
    var compact = trimmed.replace(/[\\u0000-\\u0020]+/g, '');
    if (/^https?:/i.test(compact) || /^mailto:/i.test(compact)) {
      postToApp({ type: 'LINK_TAPPED', url: trimmed });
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
    } else if (msg.type === 'RESTORE_SCROLL') {
      var ratio = Number(msg.ratio || 0);
      if (ratio > 0) {
        var max = document.documentElement.scrollHeight - window.innerHeight;
        if (max > 0) window.scrollTo(0, Math.round(max * ratio));
      }
    }
  };
  window.addEventListener('message', function (ev) {
    try {
      var data = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
      window.__mindboxReceiveMessage(data);
    } catch (_) {}
  });
  var initialized = false;
  function init() {
    if (initialized) return;
    initialized = true;
    postToApp({ type: 'TOC', headings: collectHeadings() });
    if (${safeRatio} > 0) {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      if (max > 0) window.scrollTo(0, Math.round(max * ${safeRatio}));
    }
    emitProgress(true);
    postToApp({ type: 'READY' });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      setTimeout(init, 0);
    });
  } else {
    setTimeout(init, 0);
  }
})();
</script>`;
}

interface TextEdit {
  pos: number;
  deleteLen: number;
  insert: string;
}

function applyTextEdits(source: string, edits: TextEdit[]): string {
  const sorted = [...edits].sort((a, b) => b.pos - a.pos);
  let out = source;
  for (const edit of sorted) {
    out =
      out.slice(0, edit.pos) +
      edit.insert +
      out.slice(edit.pos + edit.deleteLen);
  }
  return out;
}

function extractInteractiveTocFromSegments(
  segments: HtmlTopLevelSegment[],
): TocHeading[] {
  const usedIds = new Set<string>();
  const skipStack: string[] = [];

  for (const seg of segments) {
    if (seg.kind !== 'tag') continue;
    if (
      seg.tagName === 'svg' ||
      seg.tagName === 'template' ||
      seg.tagName === 'noscript'
    ) {
      if (seg.isClosing) {
        if (skipStack[skipStack.length - 1] === seg.tagName) {
          skipStack.pop();
        }
      } else if (!seg.selfClosing) {
        skipStack.push(seg.tagName);
      }
      continue;
    }
    if (skipStack.length > 0 || seg.isClosing) continue;
    const id = getHtmlAttribute(seg.raw, 'id');
    if (id) usedIds.add(id);
  }

  const headings: TocHeading[] = [];
  const activeSkip: string[] = [];
  let nextFallback = 0;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (seg.kind !== 'tag') continue;

    if (
      seg.tagName === 'svg' ||
      seg.tagName === 'template' ||
      seg.tagName === 'noscript'
    ) {
      if (seg.isClosing) {
        if (activeSkip[activeSkip.length - 1] === seg.tagName) {
          activeSkip.pop();
        }
      } else if (!seg.selfClosing) {
        activeSkip.push(seg.tagName);
      }
      continue;
    }

    if (activeSkip.length > 0 || seg.isClosing) continue;

    if (
      seg.tagName === 'h1' ||
      seg.tagName === 'h2' ||
      seg.tagName === 'h3'
    ) {
      const level = parseInt(seg.tagName.slice(1), 10) as 1 | 2 | 3;
      const innerParts: string[] = [];
      const innerSkip: string[] = [];
      let closeIdx = -1;
      for (let j = i + 1; j < segments.length; j++) {
        const inner = segments[j];
        if (
          inner.kind === 'tag' &&
          inner.isClosing &&
          inner.tagName === seg.tagName &&
          innerSkip.length === 0
        ) {
          closeIdx = j;
          break;
        }
        if (
          inner.kind === 'tag' &&
          (inner.tagName === 'svg' ||
            inner.tagName === 'template' ||
            inner.tagName === 'noscript')
        ) {
          if (inner.isClosing) {
            if (innerSkip[innerSkip.length - 1] === inner.tagName) {
              innerSkip.pop();
            }
          } else if (!inner.selfClosing) {
            innerSkip.push(inner.tagName);
          }
          continue;
        }
        if (innerSkip.length === 0 && inner.kind === 'text') {
          innerParts.push(inner.raw);
        }
      }
      const text = decodeBasicEntities(innerParts.join('')).trim();
      if (closeIdx !== -1) {
        i = closeIdx;
      }
      if (!text) continue;

      let id = getHtmlAttribute(seg.raw, 'id');
      if (!id) {
        while (usedIds.has(`h-${nextFallback}`)) {
          nextFallback++;
        }
        id = `h-${nextFallback}`;
        usedIds.add(id);
        nextFallback++;
      }
      headings.push({ id, level, text });
    }
  }

  return headings;
}

function closeTrailingUnclosedSegment(
  source: string,
  segments: HtmlTopLevelSegment[],
): string {
  if (segments.length === 0) return source;
  const last = segments[segments.length - 1];
  if (
    (last.kind === 'script' ||
      last.kind === 'style' ||
      last.kind === 'textarea' ||
      last.kind === 'title') &&
    !last.selfClosing &&
    last.closeTagStart === last.end
  ) {
    return `${source}</${last.tagName}>`;
  }
  if (last.kind === 'comment' && !last.raw.endsWith('-->')) {
    return `${source}-->`;
  }
  return source;
}

function buildInteractiveDocumentInternal(
  note: Pick<Note, 'title' | 'content'>,
  options: Pick<
    RenderNoteOptions,
    'initialScrollRatio' | 'includeScript' | 'renderId'
  > = {},
): { html: string; segments: HtmlTopLevelSegment[] } {
  const cspMeta =
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'; connect-src \'none\'; frame-src \'none\'; object-src \'none\'; img-src data: blob:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; font-src data:;" />';
  const viewportMeta =
    '<meta name="viewport" content="width=device-width, initial-scale=1.0" />';

  const rawSegments = scanHtmlTopLevel(note.content || '');
  const strippedRaw = stripSegments(rawSegments, { stripMindboxBridge: true });
  const initialSegments = scanHtmlTopLevel(strippedRaw);
  const stripped = closeTrailingUnclosedSegment(strippedRaw, initialSegments);
  const segments =
    stripped === strippedRaw ? initialSegments : scanHtmlTopLevel(stripped);

  const bridge =
    options.includeScript === false
      ? ''
      : buildInteractiveBridgeScript(
          options.initialScrollRatio ?? 0,
          options.renderId,
        );

  let firstHtmlOpen: HtmlTopLevelSegment | null = null;
  let firstHeadOpen: HtmlTopLevelSegment | null = null;
  let lastHeadClose: HtmlTopLevelSegment | null = null;
  let firstBodyOpen: HtmlTopLevelSegment | null = null;
  let hasViewportMeta = false;
  let lastBodyClose: HtmlTopLevelSegment | null = null;
  let lastHtmlClose: HtmlTopLevelSegment | null = null;

  for (const seg of segments) {
    if (seg.kind !== 'tag') continue;
    if (seg.tagName === 'html') {
      if (!seg.isClosing && !firstHtmlOpen) firstHtmlOpen = seg;
      if (seg.isClosing) lastHtmlClose = seg;
    } else if (seg.tagName === 'head') {
      if (!seg.isClosing && !firstHeadOpen) firstHeadOpen = seg;
      if (seg.isClosing) lastHeadClose = seg;
    } else if (seg.tagName === 'meta' && !seg.isClosing) {
      const metaName = getHtmlAttribute(seg.raw, 'name');
      if (metaName && metaName.trim().toLowerCase() === 'viewport') {
        hasViewportMeta = true;
      }
    } else if (seg.tagName === 'body') {
      if (!seg.isClosing && !firstBodyOpen) firstBodyOpen = seg;
      if (seg.isClosing) lastBodyClose = seg;
    }
  }

  const headInjection = hasViewportMeta
    ? cspMeta
    : `${viewportMeta}\n  ${cspMeta}`;

  if (firstHtmlOpen || firstHeadOpen || firstBodyOpen) {
    const edits: TextEdit[] = [];

    if (firstHeadOpen) {
      if (firstHeadOpen.selfClosing) {
        edits.push({
          pos: firstHeadOpen.start,
          deleteLen: firstHeadOpen.end - firstHeadOpen.start,
          insert: `<head>\n  <meta charset="utf-8" />\n  ${headInjection}\n</head>`,
        });
      } else {
        edits.push({
          pos: firstHeadOpen.end,
          deleteLen: 0,
          insert: `\n  ${headInjection}`,
        });
      }
    } else if (firstHtmlOpen) {
      edits.push({
        pos: firstHtmlOpen.end,
        deleteLen: 0,
        insert: `\n<head>\n  <meta charset="utf-8" />\n  ${headInjection}\n</head>`,
      });
    } else if (firstBodyOpen) {
      edits.push({
        pos: firstBodyOpen.start,
        deleteLen: 0,
        insert: `<head>\n  <meta charset="utf-8" />\n  ${headInjection}\n</head>\n`,
      });
    }

    if (bridge) {
      if (lastBodyClose) {
        edits.push({
          pos: lastBodyClose.start,
          deleteLen: 0,
          insert: `\n${bridge}\n`,
        });
      } else if (lastHtmlClose) {
        edits.push({
          pos: lastHtmlClose.start,
          deleteLen: 0,
          insert: `\n${bridge}\n`,
        });
      } else {
        edits.push({
          pos: stripped.length,
          deleteLen: 0,
          insert: `\n${bridge}`,
        });
      }
    }

    let assembled = applyTextEdits(stripped, edits);
    if (!firstHtmlOpen) {
      if (!firstBodyOpen && lastHeadClose) {
        const headCloseTagEnd = assembled.indexOf('</head>');
        if (headCloseTagEnd !== -1) {
          const splitAt = headCloseTagEnd + '</head>'.length;
          const before = assembled.slice(0, splitAt);
          const after = assembled.slice(splitAt);
          assembled = `${before}\n<body>${after}\n</body>`;
        }
      }
      assembled = `<!DOCTYPE html>\n<html>\n${assembled}\n</html>`;
    }

    return { html: assembled, segments };
  }

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  ${headInjection}
  <title>${escapeHtml(note.title || 'HTML Note')}</title>
</head>
<body>
${stripped}
${bridge}
</body>
</html>`;
  return { html, segments };
}

/**
 * Renders a self-contained HTML file as a faithful offline Interactive HTML Viewer page
 * with strict network-blocking CSP (no remote scripts/images/connections allowed).
 */
export function renderInteractiveHtmlDocument(
  note: Pick<Note, 'title' | 'content'>,
  options: Pick<
    RenderNoteOptions,
    'initialScrollRatio' | 'includeScript' | 'renderId'
  > = {},
): string {
  return buildInteractiveDocumentInternal(note, options).html;
}

const DIRECTION_BLOCK_TAGS = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'li',
  'blockquote',
  'th',
  'td',
  'table',
]);

function applyExplicitDirectionToBodyHtml(
  bodyHtml: string,
  direction: 'ltr' | 'rtl',
): string {
  const segments = scanHtmlTopLevel(bodyHtml);
  const parts: string[] = [];

  for (const seg of segments) {
    if (
      seg.kind === 'tag' &&
      !seg.isClosing &&
      seg.tagName &&
      DIRECTION_BLOCK_TAGS.has(seg.tagName)
    ) {
      parts.push(
        seg.raw.replace(/(^|\s)dir=["']auto["']/i, `$1dir="${direction}"`),
      );
    } else {
      parts.push(seg.raw);
    }
  }

  return parts.join('');
}

function computeStatsFromPlainText(
  plain: string,
  headings: number,
): NoteStats {
  if (!plain) return { words: 0, minutes: 0, headings };
  let words = 0;
  let inWord = false;
  for (let i = 0; i < plain.length; i++) {
    const code = plain.charCodeAt(i);
    const isSpace =
      code === 32 || code === 10 || code === 13 || code === 9 || code === 160;
    if (isSpace) {
      inWord = false;
    } else if (!inWord) {
      inWord = true;
      words++;
    }
  }
  const minutes = words === 0 ? 0 : Math.max(1, Math.ceil(words / 200));
  return { words, minutes, headings };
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
    const { html, segments } = buildInteractiveDocumentInternal(note, options);
    const headings = extractInteractiveTocFromSegments(segments);
    return {
      html,
      bodyHtml: note.content || '',
      headings,
      plainText: '',
      stats: { words: 0, minutes: 0, headings: headings.length },
    };
  }

  const fontSize = options.fontSize ?? 100;
  const direction = options.direction ?? 'auto';
  const includeScript = options.includeScript ?? true;
  const includeHeaderStats = options.includeHeaderStats ?? true;
  const suppressDuplicateTitle = options.suppressDuplicateTitle ?? false;
  const initialScrollRatio = options.initialScrollRatio ?? 0;

  const vars = themeToCssVars(theme);
  const rootVarsCss = Object.entries(vars)
    .map(([k, v]) => `      ${k}: ${v};`)
    .join('\n');

  const rawBodyHtml = renderNoteBody(note);
  const bodyHtml =
    direction === 'rtl' || direction === 'ltr'
      ? applyExplicitDirectionToBodyHtml(rawBodyHtml, direction)
      : rawBodyHtml;
  const headings = extractTocFromHtml(bodyHtml);
  const plainText = stripBodyTags(bodyHtml);
  const readableText = extractReadablePlainText(bodyHtml);
  const stats = computeStatsFromPlainText(readableText, headings.length);

  const enrichedHighlights = (options.highlights ?? []).map((h) => ({
    ...h,
    renderedCommentHtml:
      h.comment && h.comment.trim() ? renderCommentToHtml(h.comment) : '',
  }));
  const highlightsJson = safeJsonForScript(enrichedHighlights);

  const quickChipsHtml =
    !suppressDuplicateTitle && includeHeaderStats && headings.length > 0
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

  const titleDir =
    direction === 'rtl' || direction === 'ltr' ? direction : 'auto';
  const titleHtml = suppressDuplicateTitle
    ? ''
    : `<h1 class="note-title" dir="${titleDir}">${escapeHtml(note.title || 'Untitled')}</h1>`;

  const headerParts = [titleHtml, statsHtml, quickChipsHtml]
    .filter(Boolean)
    .join('\n      ');
  const docHeaderHtml = headerParts
    ? `<div class="doc-header">\n      ${headerParts}\n    </div>`
    : '';

  const dirAttr =
    direction === 'rtl' || direction === 'ltr'
      ? ` dir="${direction}"`
      : ' dir="auto"';

  const html = `<!DOCTYPE html>
<html${dirAttr}>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline';" />
  <style>
    :root {
      color-scheme: ${theme.isDark ? 'dark' : 'light'};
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
      line-height: 1.68;
      overflow-x: hidden;
      -webkit-text-size-adjust: 100%;
    }
    [dir="rtl"], :lang(ar) {
      line-height: 1.82;
    }
    main {
      max-width: 72ch;
      margin: 0 auto;
      padding: 16px 18px 92px;
      padding-left: max(18px, env(safe-area-inset-left));
      padding-right: max(18px, env(safe-area-inset-right));
    }
    .doc-header {
      margin-bottom: 16px;
    }
    .note-title {
      color: var(--text);
      font-size: 1.56em;
      font-weight: 800;
      line-height: 1.3;
      letter-spacing: -0.015em;
      margin: 4px 0 8px;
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
      border: 1px solid var(--border);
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
    .chip:hover { border-color: var(--accent); color: var(--accent); }
    h1, h2, h3, h4 {
      line-height: 1.3;
      scroll-margin-top: 20px;
      letter-spacing: -0.01em;
    }
    h1 { color: var(--h1); font-size: 1.48em; font-weight: 750; margin-top: 1.2em; margin-bottom: 0.42em; }
    h2 { color: var(--h2); font-size: 1.25em; font-weight: 700; margin-top: 1.25em; margin-bottom: 0.38em; }
    h3 { color: var(--h3); font-size: 1.07em; font-weight: 680; margin-top: 1.05em; margin-bottom: 0.32em; }
    h4 { color: var(--h4); font-size: 0.97em; font-weight: 650; margin-top: 0.95em; margin-bottom: 0.28em; }
    p { margin: 0.6em 0; overflow-wrap: anywhere; }
    a { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; word-break: break-word; }
    ul, ol { padding-inline-start: 24px; margin: 0.55em 0; }
    ul ul, ol ul, ul ol, ol ol { margin: 0.25em 0; }
    li { margin: 0.24em 0; overflow-wrap: anywhere; }
    li::marker { color: var(--h1); }
    li.task { list-style: none; margin-inline-start: -16px; min-height: 30px; padding: 2px 0; }
    li.task input[type="checkbox"] {
      width: 20px;
      height: 20px;
      min-width: 20px;
      min-height: 20px;
      vertical-align: -4px;
      margin: 0;
      margin-inline-end: 9px;
      accent-color: var(--accent);
      cursor: pointer;
    }
    li.task.task-done { opacity: 0.72; }
    blockquote {
      margin: 14px 0;
      padding: 10px 14px;
      border-inline-start: 3px solid var(--accent);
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
      border-inline-start: 4px solid var(--accent);
      padding: 12px 14px;
      border-radius: 10px;
      margin: 14px 0;
    }
    .box p:first-child, .gold p:first-child { margin-top: 0; }
    .box p:last-child, .gold p:last-child { margin-bottom: 0; }
    .gold {
      background: var(--gold-callout);
      border-inline-start: 4px solid var(--gold-border);
      padding: 12px 14px;
      border-radius: 10px;
      margin: 14px 0;
    }
    code {
      color: var(--h4);
      background: var(--panel3);
      border: 1px solid var(--border);
      padding: 2px 6px;
      border-radius: 6px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 0.87em;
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
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 32px;
      border: 1px solid var(--border);
      background: var(--panel);
      color: var(--text);
      border-radius: 6px;
      padding: 4px 12px;
      font-size: 0.75em;
      font-weight: 600;
      cursor: pointer;
    }
    .code-copy-btn.is-copying {
      border-color: var(--accent);
      color: var(--accent);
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
    pre code { background: transparent; border: none; padding: 0; color: var(--text); font-size: 1em; }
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
    th, td {
      border-bottom: 1px solid var(--border);
      padding: 10px 12px;
      text-align: start;
      font-size: 0.92em;
      overflow-wrap: normal;
      word-break: normal;
    }
    tr:nth-child(even) td { background: var(--alt-row); }
    tr:last-child td { border-bottom: none; }
    th { background: var(--panel); font-weight: 700; border-bottom-color: var(--border-strong); }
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
      30%, 70% { outline: 3px solid var(--accent); }
    }
    mark.hl-flash {
      animation: hlFlash 1.2s ease;
    }
    #mindbox-hover-card {
      position: fixed;
      z-index: 9999;
      max-width: min(280px, calc(100vw - 16px));
      background: var(--popover);
      color: var(--text);
      border: 1px solid var(--border-strong);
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
      border: 1px solid var(--border);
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
      .note-title {
        background: none !important;
        -webkit-background-clip: border-box !important;
        -webkit-text-fill-color: currentColor !important;
        color: var(--text) !important;
      }
      .quick-chips, #mindbox-hover-card { display: none !important; }
    }
  </style>
</head>
<body>
  <main>
    ${docHeaderHtml}
    <div id="note-body">
      ${bodyHtml || '<p class="empty">This note is empty. Tap Edit to start writing.</p>'}
    </div>
  </main>
  ${includeScript ? `<script id="mindbox-reader-script" data-mindbox-reader="1">\n${buildReaderScript(initialScrollRatio, highlightsJson, options.renderId)}\n</script>` : ''}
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
