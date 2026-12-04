import { Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Print from 'expo-print';
import type { Direction, Highlight, Note } from '../data/types';
import { resolveMarkdownImageRefs } from '../data/markdown-images';
import {
  htmlToReadableText,
  shareFileToTarget,
  shareTextToTarget,
  type ShareOutcome,
  type ShareTarget,
} from '../data/share-outgoing';
import type { Theme } from '../theme';
import { renderNoteToHTML } from '../reader/template';

/**
 * Sanitizes a note title into a safe filename across Android, iOS, and desktop OSes.
 */
export function sanitizeFilename(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, ' ')
    .slice(0, 120)
    .trim();
  return cleaned.length > 0 ? cleaned : 'untitled';
}

/**
 * Builds exported Markdown including ==highlights== and [^c1] comment footnotes
 * when highlights are present.
 */
export function buildExportMarkdown(
  note: Pick<Note, 'title' | 'content' | 'format'>,
  highlights: Highlight[] = [],
): string {
  let content = note.content || '';
  const footnotes: string[] = [];

  if (note.format === 'markdown' && highlights.length > 0) {
    let commentCounter = 0;
    for (const h of highlights) {
      if (!h.exact) continue;
      const idx = content.indexOf(h.exact);
      let ref = '';
      if (h.comment && h.comment.trim()) {
        commentCounter++;
        const id = `c${commentCounter}`;
        ref = `[^${id}]`;
        footnotes.push(`[^${id}]: ${h.comment.trim().replace(/\n+/g, ' ')}`);
      }
      if (idx !== -1) {
        content =
          content.slice(0, idx) +
          `==${h.exact}==${ref}` +
          content.slice(idx + h.exact.length);
      }
    }
  }

  if (footnotes.length > 0) {
    content = `${content.trimEnd()}\n\n---\n\n${footnotes.join('\n')}\n`;
  }

  return content;
}

/**
 * Formats all highlights and comments of a note as Markdown for the Notes panel Copy button.
 */
export function buildNotesSummaryMarkdown(
  noteTitle: string,
  highlights: Highlight[],
): string {
  if (highlights.length === 0) return `# ${noteTitle}\n\n_No highlights yet._`;
  const lines = [`# ${noteTitle} — Highlights & Notes`, ''];
  highlights.forEach((h, i) => {
    lines.push(`${i + 1}. ==${h.exact}== _(${h.color})_`);
    if (h.comment && h.comment.trim()) {
      lines.push(`   > ${h.comment.trim().replace(/\n/g, '\n   > ')}`);
    }
  });
  return lines.join('\n');
}

/**
 * Builds clean readable message text for sharing a note into chat apps (WhatsApp, Telegram, SMS).
 */
export function buildNoteReadableShareText(
  note: Pick<Note, 'title' | 'content' | 'format'>,
  highlights: Highlight[] = [],
): string {
  if (note.format === 'html') {
    return htmlToReadableText(note.title, note.content || '');
  }
  const body =
    highlights.length > 0
      ? buildExportMarkdown(note, highlights).trim()
      : (note.content || '').trim();
  const title = (note.title || '').trim();
  if (!title) return body;
  if (!body) return title;
  const firstHeading = body.split('\n')[0]?.replace(/^#+\s*/, '').trim().toLowerCase();
  if (firstHeading === title.toLowerCase()) {
    return body;
  }
  return `${title}\n\n${body}`;
}

/**
 * Shares a note directly as readable message text via WhatsApp, Telegram, or OS Share Sheet.
 */
export async function shareNoteAsText(
  note: Pick<Note, 'title' | 'content' | 'format'>,
  highlights: Highlight[] = [],
  target?: ShareTarget | null,
): Promise<ShareOutcome> {
  const message = buildNoteReadableShareText(note, highlights);
  return shareTextToTarget({
    title: note.title || 'Note',
    text: message,
    target,
  });
}

async function saveAndShareTextFile(
  filename: string,
  content: string,
  mimeType: string,
  uti?: string,
  target?: ShareTarget | null,
): Promise<ShareOutcome> {
  return shareFileToTarget({
    filename,
    mimeType,
    uti,
    textContent: content,
    target,
  });
}

/**
 * FR-70: Copy the note's source text (with optional highlight annotations) to the clipboard.
 */
export async function copyNoteAsMarkdown(
  note: Pick<Note, 'title' | 'content' | 'format'>,
  highlights: Highlight[] = [],
): Promise<boolean> {
  const text =
    highlights.length > 0 ? buildExportMarkdown(note, highlights) : note.content;
  try {
    const ok = await Clipboard.setStringAsync(text);
    return ok !== false;
  } catch {
    return false;
  }
}

/**
 * FR-71: Save the note as a `.md` file and open the target app or device share sheet.
 */
export async function exportNoteAsMarkdown(
  note: Pick<Note, 'title' | 'content' | 'format'>,
  highlights: Highlight[] = [],
  target?: ShareTarget | null,
): Promise<ShareOutcome> {
  const filename = `${sanitizeFilename(note.title)}.md`;
  const text = buildExportMarkdown(note, highlights);
  return saveAndShareTextFile(
    filename,
    text,
    'text/markdown',
    'net.daringfireball.markdown',
    target,
  );
}

async function resolveNoteForHtmlExport<
  T extends Pick<Note, 'title' | 'format' | 'content'>,
>(note: T): Promise<T> {
  if (note.format !== 'markdown') return note;
  const resolvedContent = await resolveMarkdownImageRefs(note.content);
  return resolvedContent === note.content
    ? note
    : { ...note, content: resolvedContent };
}

/**
 * Export a self-contained offline HTML document with theme, highlights, and print styles.
 */
export async function exportNoteAsHtml(
  note: Pick<Note, 'title' | 'format' | 'content'>,
  theme: Theme,
  options: {
    fontSize?: number;
    direction?: Direction;
    highlights?: Highlight[];
    target?: ShareTarget | null;
  } = {},
): Promise<ShareOutcome> {
  const filename = `${sanitizeFilename(note.title)}.html`;
  const resolvedNote = await resolveNoteForHtmlExport(note);
  const html = renderNoteToHTML(resolvedNote, theme, {
    fontSize: options.fontSize ?? 100,
    direction: options.direction ?? 'auto',
    highlights: options.highlights ?? [],
    includeScript: true,
    includeHeaderStats: true,
  });
  return saveAndShareTextFile(
    filename,
    html,
    'text/html',
    'public.html',
    options.target,
  );
}

/**
 * Export the rendered note as a cleanly named PDF (preserving dark/light theme colors).
 */
export async function exportNoteAsPdf(
  note: Pick<Note, 'title' | 'format' | 'content'>,
  theme: Theme,
  options: {
    fontSize?: number;
    direction?: Direction;
    highlights?: Highlight[];
    target?: ShareTarget | null;
  } = {},
): Promise<ShareOutcome> {
  const resolvedNote = await resolveNoteForHtmlExport(note);
  const html = renderNoteToHTML(resolvedNote, theme, {
    fontSize: options.fontSize ?? 100,
    direction: options.direction ?? 'auto',
    highlights: options.highlights ?? [],
    includeScript: false,
    includeHeaderStats: true,
  });

  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return { status: 'opened' };
  }

  const { uri } = await Print.printToFileAsync({ html });
  const cleanFilename = `${sanitizeFilename(note.title)}.pdf`;
  return shareFileToTarget({
    localUri: uri,
    filename: cleanFilename,
    mimeType: 'application/pdf',
    uti: 'com.adobe.pdf',
    target: options.target,
  });
}
