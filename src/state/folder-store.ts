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

let loadSeq = 0;

export const useFolderStore = create<FolderStoreState>((set, get) => ({
  folders: [],
  notes: [],
  files: [],
  folderCounts: {},
  currentFolderId: null,
  breadcrumb: [],
  loading: false,

  loadFolder: async (id: string | null) => {
    const seq = ++loadSeq;
    set({ loading: true });
    try {
      const db = getDB();
      const [folders, notes, files, breadcrumb] = await Promise.all([
        db.getFolders(id),
        db.getNoteSummaries(id),
        db.getFiles(id),
        id ? db.getFolderPath(id) : Promise.resolve([]),
      ]);
      if (seq !== loadSeq) return;

      const countEntries = await Promise.all(
        folders.map(async (f) => [f.id, await db.getFolderChildCounts(f.id)] as const),
      );
      if (seq !== loadSeq) return;
      const folderCounts = Object.fromEntries(countEntries);

      set({
        folders,
        notes,
        files,
        folderCounts,
        currentFolderId: id,
        breadcrumb,
        loading: false,
      });
    } catch {
      if (seq === loadSeq) {
        set({ loading: false });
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
    const db = getDB();
    if (type === 'folder') {
      if (id === targetFolderId) return;
      if (targetFolderId) {
        const subIds = await db.getSubfolderIds(id);
        if (subIds.includes(targetFolderId)) return;
      }
      await db.moveFolder(id, targetFolderId);
    } else if (type === 'note') {
      await db.updateNote(id, { folderId: targetFolderId });
    } else {
      await db.updateFile(id, { folderId: targetFolderId });
    }
    await get().refresh();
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
