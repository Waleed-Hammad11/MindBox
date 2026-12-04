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
  save: () => Promise<boolean>;
  saveNoteContent: (noteId: string, content: string) => Promise<boolean>;
  cleanup: (expectedNoteId?: string) => void;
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

function startDebounce(save: () => Promise<boolean>): void {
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

    const { isDirty: wasDirty, note: prevNote } = get();
    const isSwitchingNote = prevNote !== null && prevNote.id !== id;

    if (!prevNote || isSwitchingNote) {
      set({
        note: null,
        notFound: false,
        loadError: null,
        isDirty: false,
      });
    } else {
      set({ loadError: null, notFound: false });
    }

    try {
      if (pendingSave) {
        try {
          await pendingSave;
        } catch {
          // Swallow prior pendingSave failure so loading/retrying can proceed
        }
        if (seq !== loadSeq) return;
      }

      if (
        wasDirty &&
        prevNote &&
        (pendingSaveFailed || !matchesSnapshot(prevNote, pendingSaveSnapshot))
      ) {
        try {
          await flushNoteToDb(prevNote);
          if (seq !== loadSeq) return;
          if (!isSwitchingNote) {
            const afterFlush = get().note;
            if (afterFlush && matchesSnapshot(afterFlush, prevNote)) {
              set({ isDirty: false });
            }
          }
        } catch (err) {
          if (!isSwitchingNote) {
            throw err;
          }
          // Prior note's flush failed: do not abort loading the new note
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
    loadSeq++;
    set({ note: { ...note, content }, isDirty: true });
    startDebounce(get().save);
  },

  updateTitle: (title: string) => {
    const { note } = get();
    if (!note) return;
    loadSeq++;
    set({ note: { ...note, title }, isDirty: true });
    startDebounce(get().save);
  },

  save: async (): Promise<boolean> => {
    clearDebounce();
    if (pendingSave) {
      try {
        await pendingSave;
      } catch {
        // Swallow prior failure so the current note state can still be saved
      }
    }

    const { note, isDirty } = get();
    if (!note) return false;
    if (!isDirty) return true;

    try {
      await flushNoteToDb(note);
      set((state) => {
        if (matchesSnapshot(state.note, note)) {
          return { isDirty: false, loadError: null };
        }
        return state.loadError ? { loadError: null } : state;
      });
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to save note';
      set({ loadError: message });
      return false;
    }
  },

  saveNoteContent: async (noteId: string, content: string): Promise<boolean> => {
    const current = get().note;
    if (!current || current.id !== noteId) return false;

    loadSeq++;
    clearDebounce();
    const updated: Note = { ...current, content };
    set({ note: updated, isDirty: true, loadError: null });

    if (pendingSave) {
      try {
        await pendingSave;
      } catch {
        // Swallow prior failure so checkbox toggle still persists
      }
    }

    const latest = get().note;
    if (!latest || latest.id !== noteId) return false;

    try {
      await flushNoteToDb(latest);
      set((state) => {
        if (matchesSnapshot(state.note, latest)) {
          return { isDirty: false, loadError: null };
        }
        return state.loadError ? { loadError: null } : state;
      });
      return true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to save note';
      set({ loadError: message });
      return false;
    }
  },

  cleanup: (expectedNoteId?: string) => {
    const seqAtCleanup = loadSeq;
    const { isDirty, note } = get();
    if (expectedNoteId && note?.id !== expectedNoteId) {
      return;
    }
    clearDebounce();

    const canApplyCleanupState = () => {
      if (seqAtCleanup !== loadSeq) return false;
      const current = get().note;
      if (expectedNoteId) {
        return current?.id === expectedNoteId;
      }
      return !current || current.id === note?.id;
    };

    if (isDirty && note) {
      const sameInFlight =
        pendingSave !== null &&
        !pendingSaveFailed &&
        matchesSnapshot(note, pendingSaveSnapshot);

      const flushOp = sameInFlight
        ? pendingSave!
        : (async () => {
            if (pendingSave) {
              try {
                await pendingSave;
              } catch {
                // Swallow prior failure so unmount flush can still attempt latest draft
              }
            }
            if (seqAtCleanup !== loadSeq) return;
            const latest = get().note;
            if (!latest || latest.id !== note.id || !get().isDirty) return;
            await flushNoteToDb(latest);
          })();

      void flushOp
        .then(() => {
          if (!canApplyCleanupState()) return;
          const current = get().note;
          if (current && matchesSnapshot(current, note)) {
            set({
              note: null,
              isDirty: false,
              notFound: false,
              loadError: null,
            });
          }
        })
        .catch((err) => {
          if (!canApplyCleanupState()) return;
          const current = get().note;
          if (!current || !matchesSnapshot(current, note)) return;
          const message =
            err instanceof Error ? err.message : 'Failed to save draft';
          set({ note: current, isDirty: true, loadError: message });
        });
      return;
    }

    if (canApplyCleanupState()) {
      set({ note: null, isDirty: false, notFound: false, loadError: null });
    }
  },

  clearError: () => set({ loadError: null }),
}));
