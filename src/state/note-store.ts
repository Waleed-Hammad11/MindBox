import { create } from 'zustand';
import { Note } from '../data/types';
import { getDB } from './db-provider';

interface NoteStoreState {
  note: Note | null;
  isDirty: boolean;

  loadNote: (id: string) => Promise<void>;
  updateContent: (content: string) => void;
  updateTitle: (title: string) => void;
  save: () => Promise<void>;
  cleanup: () => void;
}

let debounceTimer: ReturnType<typeof setTimeout> | null = null;

function clearDebounce(): void {
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
}

function startDebounce(save: () => Promise<void>): void {
  clearDebounce();
  debounceTimer = setTimeout(() => {
    void save();
  }, 1000);
}

export const useNoteStore = create<NoteStoreState>((set, get) => ({
  note: null,
  isDirty: false,

  loadNote: async (id: string) => {
    // Clean up any previous note state
    get().cleanup();
    const db = getDB();
    const note = await db.getNote(id);
    set({ note, isDirty: false });
  },

  updateContent: (content: string) => {
    const { note } = get();
    if (!note) return;
    set({ note: { ...note, content }, isDirty: true });
    startDebounce(get().save);
  },

  updateTitle: (title: string) => {
    const { note } = get();
    if (!note) return;
    set({ note: { ...note, title }, isDirty: true });
    startDebounce(get().save);
  },

  save: async () => {
    const { note, isDirty } = get();
    if (!note || !isDirty) return;
    clearDebounce();
    const db = getDB();
    await db.updateNote(note.id, { title: note.title, content: note.content });
    set({ isDirty: false });
  },

  cleanup: () => {
    const { isDirty, note } = get();
    clearDebounce();
    if (isDirty && note) {
      const db = getDB();
      void db.updateNote(note.id, { title: note.title, content: note.content });
    }
    set({ note: null, isDirty: false });
  },
}));
