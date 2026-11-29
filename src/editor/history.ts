import type { TextSelection } from './types';

export interface EditorSnapshot {
  content: string;
  selection: TextSelection;
}

export interface HistoryState {
  past: EditorSnapshot[];
  present: EditorSnapshot;
  future: EditorSnapshot[];
}

const MAX_HISTORY = 100;

export function createHistory(initialContent: string): HistoryState {
  return {
    past: [],
    present: { content: initialContent, selection: { start: 0, end: 0 } },
    future: [],
  };
}

export function pushSnapshot(
  state: HistoryState,
  next: EditorSnapshot,
): HistoryState {
  if (next.content === state.present.content) {
    return { ...state, present: next };
  }
  const past = [...state.past, state.present].slice(-MAX_HISTORY);
  return {
    past,
    present: next,
    future: [],
  };
}

export function undoHistory(state: HistoryState): HistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
  };
}

export function redoHistory(state: HistoryState): HistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
  };
}

export function canUndo(state: HistoryState): boolean {
  return state.past.length > 0;
}

export function canRedo(state: HistoryState): boolean {
  return state.future.length > 0;
}
