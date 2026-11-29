import { Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { Note } from '../data/types';

/**
 * Sanitizes a note title into a safe `.md` filename across Android, iOS, and desktop OSes.
 */
export function sanitizeFilename(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, ' ');
  return cleaned.length > 0 ? cleaned : 'untitled';
}

/**
 * FR-70: Copy the note's source text to the clipboard.
 */
export async function copyNoteAsMarkdown(
  note: Pick<Note, 'content'>,
): Promise<boolean> {
  return Clipboard.setStringAsync(note.content);
}

/**
 * FR-71: Save the note as a `.md` file and open the device's share sheet.
 * On web preview, triggers a browser file download instead.
 */
export async function exportNoteAsMarkdown(
  note: Pick<Note, 'title' | 'content'>,
): Promise<void> {
  const filename = `${sanitizeFilename(note.title)}.md`;

  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const blob = new Blob([note.content], { type: 'text/markdown;charset=utf-8' });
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
  await file.write(note.content);

  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Sharing is not available on this device.');
  }

  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/markdown',
    dialogTitle: filename,
    UTI: 'net.daringfireball.markdown',
  });
}
