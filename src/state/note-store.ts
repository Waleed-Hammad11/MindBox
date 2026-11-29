import { create } from 'zustand';
import { Note } from '../data/types';
import { getDB } from './db-provider';

interface NoteStoreState {
  note: Note | null;
  isDirty: boolean;
  notFound: boolean;

  loadNote: (id: string) => Promise<void>;
  updateContent: (content: string) => void;
  updateTitle: (title: string) => void;
  save: () => Promise<void>;
  cleanup: () => void;
}

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSave: Promise<void> | null = null;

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

async function flushNoteToDb(note: Note): Promise<void> {
  const db = getDB();
  const op = db.updateNote(note.id, {
    title: note.title,
    content: note.content,
  });
  pendingSave = op;
  try {
    await op;
  } finally {
    if (pendingSave === op) {
      pendingSave = null;
    }
  }
}

export const useNoteStore = create<NoteStoreState>((set, get) => ({
  note: null,
  isDirty: false,
  notFound: false,

  loadNote: async (id: string) => {
    get().cleanup();
    if (pendingSave) {
      await pendingSave;
    }
    const db = getDB();
    const note = await db.getNote(id);
    set({ note, isDirty: false, notFound: note === null });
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
    await flushNoteToDb(note);
    set({ isDirty: false });
  },

  cleanup: () => {
    const { isDirty, note } = get();
    clearDebounce();
    if (isDirty && note) {
      void flushNoteToDb(note);
    }
    set({ note: null, isDirty: false, notFound: false });
  },
}));
