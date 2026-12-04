import type { MindBoxDB } from './db-interface';
import type { Folder } from './types';

function pluralize(count: number, singular: string): string {
  return `${count} ${singular}${count === 1 ? '' : 's'}`;
}

/**
 * Builds a permanent-deletion summary across a folder and all nested subfolders,
 * including notes, files, and highlights.
 */
export async function getFolderDeleteSummary(
  db: MindBoxDB,
  folder: Folder,
): Promise<string> {
  const subIds = await db.getSubfolderIds(folder.id);
  const allFolderIds = [folder.id, ...subIds];

  const [notesArrays, filesArrays] = await Promise.all([
    Promise.all(allFolderIds.map((fid) => db.getNoteSummaries(fid))),
    Promise.all(allFolderIds.map((fid) => db.getFiles(fid))),
  ]);
  const allNotes = notesArrays.flat();
  const allFiles = filesArrays.flat();
  const highlightsArrays = await Promise.all(
    allNotes.map((n) => db.getHighlights(n.id)),
  );
  const totalHighlights = highlightsArrays.reduce(
    (sum, list) => sum + list.length,
    0,
  );

  const parts: string[] = [];
  if (subIds.length > 0) parts.push(pluralize(subIds.length, 'subfolder'));
  if (allNotes.length > 0) parts.push(pluralize(allNotes.length, 'note'));
  if (allFiles.length > 0) parts.push(pluralize(allFiles.length, 'file'));
  if (totalHighlights > 0) parts.push(pluralize(totalHighlights, 'highlight'));

  return parts.length > 0
    ? `This permanently deletes ${parts.join(', ')}. This cannot be undone.`
    : 'This folder is empty. This cannot be undone.';
}
