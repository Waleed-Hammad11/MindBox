import type { Note } from '../../data/types';
import type { TocHeading } from '../../reader/bridge';
import { renderNoteBody } from './render-markdown';
import {
  collectExplicitElementIds,
  getHtmlTagAttr,
  maskHtmlBlocks,
} from './sanitize';

export interface TocTreeNode {
  heading: TocHeading;
  children: TocTreeNode[];
}

export interface NoteStats {
  words: number;
  minutes: number;
  headings: number;
}

const BLOCK_BOUNDARY_TAG_RE =
  /<(?:br|hr)\b(?:"[^"]*"|'[^']*'|[^>"'])*>|<\/?(?:p|h[1-6]|li|tr|td|th|div|blockquote|pre|section|article|header|footer|aside|main|figure|figcaption|dt|dd|details|summary|caption)\b(?:"[^"]*"|'[^']*'|[^>"'])*>/gi;

const HTML_TAG_RE = /<\/?[A-Za-z!/?](?:"[^"]*"|'[^']*'|[^>"'])*>/g;

const HEADING_RE =
  /<h([1-3])((?:\s(?:"[^"]*"|'[^']*'|[^>"'])*)?)>([\s\S]*?)<\/h\1>/gi;

const SINGLE_LINE_RAW_HTML_RE =
  /<!--[\s\S]*?-->|<(style|svg|pre|script|template)\b(?:"[^"]*"|'[^']*'|[^>"'])*>[\s\S]*?<\/\1>/gi;

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripNonTextBlocks(html: string): string {
  const { masked, blocks } = maskHtmlBlocks(html, { includeCode: false });
  if (blocks.length === 0) return masked;
  return masked.replace(/\uE002MBXBLK\d+\uE003/g, ' ');
}

/**
 * Strips HTML tags and non-text blocks (<style>, <svg>, <script>, <template>, comments)
 * while preserving inline adjacency to mirror DOM Text node concatenation (for highlight matching).
 */
export function stripBodyTags(html: string): string {
  const withoutProtected = stripNonTextBlocks(html);
  return decodeBasicEntities(withoutProtected.replace(HTML_TAG_RE, '')).trim();
}

/**
 * Extracts readable plain text from HTML by separating block/cell/line-break boundaries
 * with spaces so adjacent elements like `<p>First.</p><p>Second.</p>` become `"First. Second."`.
 */
export function extractReadablePlainText(html: string): string {
  const withoutProtected = stripNonTextBlocks(html);
  const spaced = withoutProtected.replace(BLOCK_BOUNDARY_TAG_RE, ' ');
  return decodeBasicEntities(spaced.replace(HTML_TAG_RE, ''))
    .replace(/[ \t\r\n\u00a0]+/g, ' ')
    .trim();
}

/**
 * Extracts h1-h3 headings from rendered or raw body HTML for the Table of Contents (FR-40),
 * ignoring protected blocks (<style>, <svg>, <pre>, <code>, <script>, <template>, comments)
 * and avoiding `h-N` ID collisions with any existing explicit `id` attributes.
 */
export function extractTocFromHtml(html: string): TocHeading[] {
  const { masked } = maskHtmlBlocks(html);
  const usedIds = collectExplicitElementIds(masked);
  const headings: TocHeading[] = [];

  HEADING_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  let fallbackIndex = 0;

  while ((match = HEADING_RE.exec(masked)) !== null) {
    const level = parseInt(match[1], 10) as 1 | 2 | 3;
    const attrs = match[2] ?? '';
    const inner = match[3] ?? '';

    const explicitId = getHtmlTagAttr(attrs, 'id');
    let id: string;
    if (explicitId) {
      id = explicitId;
    } else {
      while (usedIds.has(`h-${fallbackIndex}`)) {
        fallbackIndex++;
      }
      id = `h-${fallbackIndex++}`;
      usedIds.add(id);
    }

    const text = stripBodyTags(inner);
    if (!text) continue;

    headings.push({ id, level, text });
  }

  return headings;
}

/**
 * Builds a 3-level nested heading tree from flat TocHeading entries.
 */
export function buildTocTree(headings: TocHeading[]): TocTreeNode[] {
  const roots: TocTreeNode[] = [];
  const stack: TocTreeNode[] = [];

  for (const heading of headings) {
    const node: TocTreeNode = { heading, children: [] };

    while (
      stack.length > 0 &&
      stack[stack.length - 1].heading.level >= heading.level
    ) {
      stack.pop();
    }

    if (stack.length === 0) {
      roots.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }

    stack.push(node);
  }

  return roots;
}

/**
 * Computes word count, estimated read time, and heading count from already-rendered body HTML
 * (avoids running sanitize/Markdown parsing twice, and can reuse precomputed readable text).
 */
export function computeNoteStatsFromHtml(
  bodyHtml: string,
  headingsCount?: number,
  precomputedReadableText?: string,
): NoteStats {
  const headings = headingsCount ?? extractTocFromHtml(bodyHtml).length;
  const plain = precomputedReadableText ?? extractReadablePlainText(bodyHtml);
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
 * Computes word count, estimated read time, and heading count for the Reader header.
 */
export function computeNoteStats(
  note: Pick<Note, 'format' | 'content'>,
): NoteStats {
  const bodyHtml = renderNoteBody(note);
  return computeNoteStatsFromHtml(bodyHtml);
}

function findHeadingOffsetById(
  html: string,
  level: 1 | 2 | 3,
  targetId: string,
): number {
  const re = new RegExp(
    `<h${level}((?:\\s(?:"[^"]*"|'[^']*'|[^>"'])*)?)>`,
    'gi',
  );
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    if (getHtmlTagAttr(m[1] ?? '', 'id') === targetId) {
      return m.index;
    }
  }
  return -1;
}

function findUnclosedRawBlockCloseRe(lineWithoutSingleBlocks: string): RegExp | null {
  const m = lineWithoutSingleBlocks.match(
    /<!--|<(style|svg|pre|script|template)(?:\s(?:"[^"]*"|'[^']*'|[^>"'])*>|>)/i,
  );
  if (!m) return null;
  if (m[0] === '<!--') return /-->/;
  return new RegExp(`</${m[1].toLowerCase()}\\s*>`, 'i');
}

function findMarkdownHeadingPositions(
  content: string,
): Array<{ lineIdx: number; level: number }> {
  const lines = content.split('\n');
  const headingPositions: Array<{ lineIdx: number; level: number }> = [];
  let fenceChar: '`' | '~' | null = null;
  let fenceLen = 0;
  let rawCloseRe: RegExp | null = null;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].replace(/\r$/, '');

    if (rawCloseRe) {
      if (rawCloseRe.test(rawLine)) {
        rawCloseRe = null;
      }
      continue;
    }

    if (fenceChar) {
      const closeMatch = rawLine.match(/^\s{0,3}(`+|~+)\s*$/);
      if (
        closeMatch &&
        closeMatch[1][0] === fenceChar &&
        closeMatch[1].length >= fenceLen
      ) {
        fenceChar = null;
        fenceLen = 0;
      }
      continue;
    }

    const fenceMatch = rawLine.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (
      fenceMatch &&
      !(fenceMatch[1][0] === '`' && fenceMatch[2].includes('`'))
    ) {
      fenceChar = fenceMatch[1][0] as '`' | '~';
      fenceLen = fenceMatch[1].length;
      continue;
    }

    const lineWithoutSingle = rawLine.replace(SINGLE_LINE_RAW_HTML_RE, ' ');
    const nextRawClose = findUnclosedRawBlockCloseRe(lineWithoutSingle);
    if (
      nextRawClose &&
      /^\s*(?:<!--|<(?:style|svg|pre|script|template)(?:\s|>|$))/i.test(
        lineWithoutSingle,
      )
    ) {
      rawCloseRe = nextRawClose;
      continue;
    }

    const atxMatch = lineWithoutSingle.match(/^\s{0,3}(#{1,3})\s+(.+)$/);
    if (atxMatch) {
      const cleanedText = atxMatch[2].replace(/\s+#+\s*$/, '');
      if (stripBodyTags(cleanedText)) {
        headingPositions.push({ lineIdx: i, level: atxMatch[1].length });
      }
    } else {
      const htmlHeadingMatch = lineWithoutSingle.match(
        /^\s*<h([1-3])(?:\s(?:"[^"]*"|'[^']*'|[^>"'])*)?>([\s\S]*?)<\/h\1>\s*$/i,
      );
      if (htmlHeadingMatch && stripBodyTags(htmlHeadingMatch[2])) {
        headingPositions.push({
          lineIdx: i,
          level: parseInt(htmlHeadingMatch[1], 10),
        });
      }
    }

    if (nextRawClose) {
      rawCloseRe = nextRawClose;
    }
  }

  return headingPositions;
}

/**
 * Extracts a heading's section as Markdown (or cleaned text for HTML notes) for Copy Section.
 */
export function extractSectionMarkdown(
  note: Pick<Note, 'format' | 'content'>,
  headings: TocHeading[],
  targetId: string,
): string {
  const targetIndex = headings.findIndex((h) => h.id === targetId);
  if (targetIndex === -1) return '';
  const target = headings[targetIndex];

  if (note.format === 'markdown') {
    const lines = note.content.split('\n');
    const headingPositions = findMarkdownHeadingPositions(note.content);

    if (
      headingPositions.length === headings.length &&
      headingPositions[targetIndex]
    ) {
      const pos = headingPositions[targetIndex];
      let endLine = lines.length;
      for (let j = targetIndex + 1; j < headingPositions.length; j++) {
        if (headingPositions[j].level <= pos.level) {
          endLine = headingPositions[j].lineIdx;
          break;
        }
      }
      return lines.slice(pos.lineIdx, endLine).join('\n').trim();
    }
  }

  // Fallback for HTML notes or unmatched Markdown headings
  const bodyHtml = renderNoteBody(note);
  const startOffset = findHeadingOffsetById(bodyHtml, target.level, target.id);
  if (startOffset === -1) return target.text;

  const rest = bodyHtml.slice(startOffset);
  let endOffset = rest.length;

  for (let j = targetIndex + 1; j < headings.length; j++) {
    if (headings[j].level <= target.level) {
      const nextOffset = findHeadingOffsetById(
        rest,
        headings[j].level,
        headings[j].id,
      );
      if (nextOffset > 0) {
        endOffset = nextOffset;
      }
      break;
    }
  }

  const slice = rest.slice(0, endOffset);
  return stripBodyTags(
    slice
      .replace(/<\/(p|li|h[1-6]|tr|div|blockquote|pre)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n'),
  );
}
