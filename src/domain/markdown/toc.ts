import type { Note } from '../../data/types';
import type { TocHeading } from '../../reader/bridge';
import { renderNoteBody } from './render-markdown';

export interface TocTreeNode {
  heading: TocHeading;
  children: TocTreeNode[];
}

export interface NoteStats {
  words: number;
  minutes: number;
  headings: number;
}

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripTags(html: string): string {
  return decodeBasicEntities(html.replace(/<[^>]+>/g, '')).trim();
}

/**
 * Extracts h1-h3 headings from rendered body HTML for the Table of Contents (FR-40).
 */
export function extractTocFromHtml(html: string): TocHeading[] {
  const headings: TocHeading[] = [];
  const headingRe = /<h([1-3])([^>]*)>([\s\S]*?)<\/h\1>/gi;

  let match: RegExpExecArray | null;
  let fallbackIndex = 0;

  while ((match = headingRe.exec(html)) !== null) {
    const level = parseInt(match[1], 10) as 1 | 2 | 3;
    const attrs = match[2] ?? '';
    const inner = match[3] ?? '';
    const text = stripTags(inner);
    if (!text) continue;

    const idMatch = attrs.match(/\bid=["']([^"']+)["']/i);
    const id = idMatch ? idMatch[1] : `h-${fallbackIndex}`;
    fallbackIndex++;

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
 * Computes word count, estimated read time, and heading count for the Reader header.
 */
export function computeNoteStats(
  note: Pick<Note, 'format' | 'content'>,
): NoteStats {
  const bodyHtml = renderNoteBody(note);
  const headings = extractTocFromHtml(bodyHtml).length;
  const plain = stripTags(bodyHtml);
  const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
  const minutes = Math.max(1, Math.ceil(words / 200));
  return { words, minutes: words === 0 ? 0 : minutes, headings };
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
    const headingPositions: Array<{ lineIdx: number; level: number }> = [];
    let inFence = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;
      const m = line.match(/^(#{1,3})\s+(.+)$/);
      if (m) {
        headingPositions.push({ lineIdx: i, level: m[1].length });
      }
    }

    const pos = headingPositions[targetIndex];
    if (pos) {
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
  const tagPattern = new RegExp(
    `<h${target.level}[^>]*id=["']${target.id}["'][^>]*>`,
    'i',
  );
  const startMatch = tagPattern.exec(bodyHtml);
  if (!startMatch) return target.text;

  const rest = bodyHtml.slice(startMatch.index);
  let endOffset = rest.length;

  for (let j = targetIndex + 1; j < headings.length; j++) {
    if (headings[j].level <= target.level) {
      const nextPattern = new RegExp(
        `<h${headings[j].level}[^>]*id=["']${headings[j].id}["'][^>]*>`,
        'i',
      );
      const nextMatch = nextPattern.exec(rest);
      if (nextMatch && nextMatch.index > 0) {
        endOffset = nextMatch.index;
      }
      break;
    }
  }

  const slice = rest.slice(0, endOffset);
  return stripTags(slice.replace(/<\/(p|li|h[1-6]|tr|div|blockquote)>/gi, '\n'));
}
