import { create } from 'zustand';
import { Folder, Note } from '../data/types';
import { getDB } from './db-provider';

interface FolderStoreState {
  folders: Folder[];
  notes: Note[];
  currentFolderId: string | null;
  breadcrumb: Folder[];
  loading: boolean;

  loadFolder: (id: string | null) => Promise<void>;
  createFolder: (name: string) => Promise<Folder>;
  renameFolder: (id: string, name: string) => Promise<void>;
  moveItem: (type: 'folder' | 'note', id: string, targetFolderId: string | null) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;
  createNote: (title: string, format: 'markdown' | 'html') => Promise<Note>;
  renameNote: (id: string, title: string) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}

export const useFolderStore = create<FolderStoreState>((set, get) => ({
  folders: [],
  notes: [],
  currentFolderId: null,
  breadcrumb: [],
  loading: false,

  loadFolder: async (id: string | null) => {
    set({ loading: true });
    try {
      const db = getDB();
      const [folders, notes, breadcrumb] = await Promise.all([
        db.getFolders(id),
        db.getNotes(id),
        id ? db.getFolderPath(id) : Promise.resolve([]),
      ]);
      set({ folders, notes, currentFolderId: id, breadcrumb, loading: false });
    } catch {
      set({ loading: false });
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
    type: 'folder' | 'note',
    id: string,
    targetFolderId: string | null,
  ) => {
    const db = getDB();
    if (type === 'folder') {
      await db.moveFolder(id, targetFolderId);
    } else {
      await db.updateNote(id, { folderId: targetFolderId });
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

  refresh: async () => {
    const { currentFolderId } = get();
    await get().loadFolder(currentFolderId);
  },
}));
