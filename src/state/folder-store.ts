import { create } from 'zustand';
import { Folder, FolderFile, Note } from '../data/types';
import { getDB } from './db-provider';

export interface FolderCounts {
  folders: number;
  notes: number;
  files: number;
}

interface FolderStoreState {
  folders: Folder[];
  notes: Note[];
  files: FolderFile[];
  folderCounts: Record<string, FolderCounts>;
  currentFolderId: string | null;
  breadcrumb: Folder[];
  loading: boolean;
  error: string | null;

  loadFolder: (id: string | null) => Promise<void>;
  createFolder: (name: string) => Promise<Folder>;
  renameFolder: (id: string, name: string) => Promise<void>;
  moveItem: (type: 'folder' | 'note' | 'file', id: string, targetFolderId: string | null) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;
  createNote: (title: string, format: 'markdown' | 'html') => Promise<Note>;
  renameNote: (id: string, title: string) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  renameFile: (id: string, name: string) => Promise<void>;
  deleteFile: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}

interface BatchCountCapableDB {
  getBatchFolderChildCounts?: (ids: string[]) => Promise<Record<string, FolderCounts>>;
}

let loadSeq = 0;

export const useFolderStore = create<FolderStoreState>((set, get) => ({
  folders: [],
  notes: [],
  files: [],
  folderCounts: {},
  currentFolderId: null,
  breadcrumb: [],
  loading: false,
  error: null,

  loadFolder: async (id: string | null) => {
    const seq = ++loadSeq;
    set({ loading: true, error: null });
    try {
      const db = getDB();
      const [folders, notes, files, breadcrumb] = await Promise.all([
        db.getFolders(id),
        db.getNoteSummaries(id),
        db.getFiles(id),
        id ? db.getFolderPath(id) : Promise.resolve([]),
      ]);
      if (seq !== loadSeq) return;

      const batchDb = db as unknown as BatchCountCapableDB;
      let folderCounts: Record<string, FolderCounts>;
      if (typeof batchDb.getBatchFolderChildCounts === 'function') {
        folderCounts = await batchDb.getBatchFolderChildCounts(
          folders.map((f) => f.id),
        );
      } else {
        const countEntries = await Promise.all(
          folders.map(async (f) => [f.id, await db.getFolderChildCounts(f.id)] as const),
        );
        folderCounts = Object.fromEntries(countEntries);
      }
      if (seq !== loadSeq) return;

      set({
        folders,
        notes,
        files,
        folderCounts,
        currentFolderId: id,
        breadcrumb,
        loading: false,
        error: null,
      });
    } catch (err) {
      if (seq === loadSeq) {
        set({
          loading: false,
          error: err instanceof Error ? err.message : 'Unable to load folder.',
        });
      }
    }
  },

  createFolder: async (name: string) => {
    const db = getDB();
    const folder = await db.createFolder(name, get().currentFolderId);
    await get().refresh();
    return folder;
  },

  renameFolder: async (id: string, name: string) => {
    const db = getDB();
    await db.renameFolder(id, name);
    await get().refresh();
  },

  moveItem: async (
    type: 'folder' | 'note' | 'file',
    id: string,
    targetFolderId: string | null,
  ) => {
    set({ error: null });
    try {
      const db = getDB();
      if (type === 'folder') {
        if (id === targetFolderId) {
          throw new Error('Cannot move a folder into itself.');
        }
        if (targetFolderId) {
          const subIds = await db.getSubfolderIds(id);
          if (subIds.includes(targetFolderId)) {
            throw new Error('Cannot move a folder into one of its subfolders.');
          }
        }
        await db.moveFolder(id, targetFolderId);
      } else if (type === 'note') {
        await db.updateNote(id, { folderId: targetFolderId });
      } else {
        await db.updateFile(id, { folderId: targetFolderId });
      }
      await get().refresh();
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Unable to move item.',
      });
      throw err;
    }
  },

  deleteFolder: async (id: string) => {
    const db = getDB();
    await db.deleteFolder(id);
    await get().refresh();
  },

  createNote: async (title: string, format: 'markdown' | 'html') => {
    const db = getDB();
    const note = await db.createNote(title, format, get().currentFolderId);
    await get().refresh();
    return note;
  },

  renameNote: async (id: string, title: string) => {
    const db = getDB();
    await db.updateNote(id, { title });
    await get().refresh();
  },

  deleteNote: async (id: string) => {
    const db = getDB();
    await db.deleteNote(id);
    await get().refresh();
  },

  renameFile: async (id: string, name: string) => {
    const db = getDB();
    await db.updateFile(id, { name });
    await get().refresh();
  },

  deleteFile: async (id: string) => {
    const db = getDB();
    await db.deleteFile(id);
    await get().refresh();
  },

  refresh: async () => {
    const { currentFolderId } = get();
    await get().loadFolder(currentFolderId);
  },
}));
