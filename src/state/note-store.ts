import { create } from 'zustand';
import { Note } from '../data/types';
import { getDB } from './db-provider';

interface NoteStoreState {
  note: Note | null;
  isDirty: boolean;
  notFound: boolean;
  loadError: string | null;

  loadNote: (id: string) => Promise<void>;
  updateContent: (content: string) => void;
  updateTitle: (title: string) => void;
  save: () => Promise<void>;
  cleanup: () => void;
  clearError: () => void;
}

let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSave: Promise<void> | null = null;
let pendingSaveSnapshot: { id: string; title: string; content: string } | null =
  null;
let pendingSaveFailed = false;
let loadSeq = 0;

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
  const snapshot = {
    id: note.id,
    title: note.title,
    content: note.content,
  };
  const op = db.updateNote(note.id, {
    title: note.title,
    content: note.content,
  });
  pendingSave = op;
  pendingSaveSnapshot = snapshot;
  pendingSaveFailed = false;
  try {
    await op;
  } catch (err) {
    if (pendingSave === op) {
      pendingSaveFailed = true;
    }
    throw err;
  } finally {
    if (pendingSave === op) {
      pendingSave = null;
    }
  }
}

function matchesSnapshot(
  note: Note | null,
  snapshot: { id: string; title: string; content: string } | null,
): boolean {
  if (!note || !snapshot) return false;
  return (
    note.id === snapshot.id &&
    note.title === snapshot.title &&
    note.content === snapshot.content
  );
}

export const useNoteStore = create<NoteStoreState>((set, get) => ({
  note: null,
  isDirty: false,
  notFound: false,
  loadError: null,

  loadNote: async (id: string) => {
    const seq = ++loadSeq;
    clearDebounce();
    set({ loadError: null });

    try {
      if (pendingSave) {
        await pendingSave;
        if (seq !== loadSeq) return;
      }

      const { isDirty, note: currentNote } = get();
      if (
        isDirty &&
        currentNote &&
        (pendingSaveFailed || !matchesSnapshot(currentNote, pendingSaveSnapshot))
      ) {
        await flushNoteToDb(currentNote);
        if (seq !== loadSeq) return;
        const afterFlush = get().note;
        if (
          afterFlush &&
          afterFlush.id === currentNote.id &&
          afterFlush.title === currentNote.title &&
          afterFlush.content === currentNote.content
        ) {
          set({ isDirty: false });
        }
      }

      const db = getDB();
      const loaded = await db.getNote(id);
      if (seq !== loadSeq) return;

      set({
        note: loaded,
        isDirty: false,
        notFound: loaded === null,
        loadError: null,
      });
    } catch (err) {
      if (seq !== loadSeq) return;
      const message =
        err instanceof Error ? err.message : 'Failed to load note';
      set({ loadError: message, notFound: false });
    }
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
    try {
      await flushNoteToDb(note);
      set((state) => {
        if (
          state.note &&
          state.note.id === note.id &&
          state.note.title === note.title &&
          state.note.content === note.content
        ) {
          return { isDirty: false, loadError: null };
        }
        return state;
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to save note';
      set({ loadError: message });
    }
  },

  cleanup: () => {
    const seq = ++loadSeq;
    const { isDirty, note } = get();
    clearDebounce();
    if (isDirty && note) {
      void flushNoteToDb(note)
        .then(() => {
          if (seq !== loadSeq) return;
          const current = get().note;
          if (
            current &&
            current.id === note.id &&
            current.title === note.title &&
            current.content === note.content
          ) {
            set({
              note: null,
              isDirty: false,
              notFound: false,
              loadError: null,
            });
          }
        })
        .catch((err) => {
          if (seq !== loadSeq) return;
          const message =
            err instanceof Error ? err.message : 'Failed to save draft';
          set({ note, isDirty: true, loadError: message });
        });
      return;
    }
    set({ note: null, isDirty: false, notFound: false, loadError: null });
  },

  clearError: () => set({ loadError: null }),
}));
