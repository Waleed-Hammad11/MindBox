import { Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';
import type { Direction, Highlight, Note } from '../data/types';
import type { Theme } from '../theme';
import { renderNoteToHTML } from '../reader/template';

/**
 * Sanitizes a note title into a safe filename across Android, iOS, and desktop OSes.
 */
export function sanitizeFilename(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, ' ');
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

async function saveAndShareTextFile(
  filename: string,
  content: string,
  mimeType: string,
  uti?: string,
): Promise<void> {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
    return;
  }

  const file = new File(Paths.cache, filename);
  file.create({ overwrite: true });
  await file.write(content);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Sharing is not available on this device.');
  }

  await Sharing.shareAsync(file.uri, {
    mimeType,
    dialogTitle: filename,
    ...(uti ? { UTI: uti } : {}),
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
  return Clipboard.setStringAsync(text);
}

/**
 * FR-71: Save the note as a `.md` file and open the device's share sheet.
 */
export async function exportNoteAsMarkdown(
  note: Pick<Note, 'title' | 'content' | 'format'>,
  highlights: Highlight[] = [],
): Promise<void> {
  const filename = `${sanitizeFilename(note.title)}.md`;
  const text = buildExportMarkdown(note, highlights);
  await saveAndShareTextFile(
    filename,
    text,
    'text/markdown',
    'net.daringfireball.markdown',
  );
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
  } = {},
): Promise<void> {
  const filename = `${sanitizeFilename(note.title)}.html`;
  const html = renderNoteToHTML(note, theme, {
    fontSize: options.fontSize ?? 100,
    direction: options.direction ?? 'auto',
    highlights: options.highlights ?? [],
    includeScript: true,
    includeHeaderStats: true,
  });
  await saveAndShareTextFile(filename, html, 'text/html', 'public.html');
}

/**
 * Export the rendered note as a PDF (preserving dark/light theme colors).
 */
export async function exportNoteAsPdf(
  note: Pick<Note, 'title' | 'format' | 'content'>,
  theme: Theme,
  options: {
    fontSize?: number;
    direction?: Direction;
    highlights?: Highlight[];
  } = {},
): Promise<void> {
  const html = renderNoteToHTML(note, theme, {
    fontSize: options.fontSize ?? 100,
    direction: options.direction ?? 'auto',
    highlights: options.highlights ?? [],
    includeScript: false,
    includeHeaderStats: true,
  });

  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return;
  }

  const { uri } = await Print.printToFileAsync({ html });
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    dialogTitle: `${sanitizeFilename(note.title)}.pdf`,
    UTI: 'com.adobe.pdf',
  });
}
