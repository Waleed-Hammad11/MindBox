import {
  createHistory,
  pushSnapshot,
  undoHistory,
  redoHistory,
  canUndo,
  canRedo,
} from '../history';

describe('Editor undo/redo history', () => {
  it('tracks undo and redo snapshots and clears redo on new edit', () => {
    let state = createHistory('v0');
    expect(canUndo(state)).toBe(false);
    expect(canRedo(state)).toBe(false);

    state = pushSnapshot(state, { content: 'v1', selection: { start: 2, end: 2 } });
    state = pushSnapshot(state, { content: 'v2', selection: { start: 2, end: 2 } });
    expect(canUndo(state)).toBe(true);

    state = undoHistory(state);
    expect(state.present.content).toBe('v1');
    expect(canRedo(state)).toBe(true);

    state = redoHistory(state);
    expect(state.present.content).toBe('v2');

    state = undoHistory(state);
    state = pushSnapshot(state, { content: 'v1-branch', selection: { start: 9, end: 9 } });
    expect(canRedo(state)).toBe(false);
    expect(state.present.content).toBe('v1-branch');
  });
});
