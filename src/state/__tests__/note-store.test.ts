import { FakeDB } from '../../data/fake-db';

const mockDb = new FakeDB();

jest.mock('../db-provider', () => ({
  getDB: () => mockDb,
  initializeDB: () => mockDb.initialize(),
}));

import { useNoteStore } from '../note-store';

describe('useNoteStore autosave & cleanup flush (FR-11)', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    await mockDb.initialize();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('autosaves 1 second after typing stops and flushes on cleanup without race', async () => {
    const created = await mockDb.createNote('Draft', 'markdown', null);
    await useNoteStore.getState().loadNote(created.id);

    useNoteStore.getState().updateContent('First line');
    expect(useNoteStore.getState().isDirty).toBe(true);

    // Advance 1s to trigger debounced autosave
    jest.advanceTimersByTime(1000);
    await Promise.resolve();
    await Promise.resolve();

    const afterDebounce = await mockDb.getNote(created.id);
    expect(afterDebounce?.content).toBe('First line');

    // Edit again and immediately cleanup + reload (simulates Edit -> Back -> Reader)
    useNoteStore.getState().updateTitle('Updated Draft');
    useNoteStore.getState().updateContent('First line\nSecond line');
    await useNoteStore.getState().loadNote(created.id);

    expect(useNoteStore.getState().note?.title).toBe('Updated Draft');
    expect(useNoteStore.getState().note?.content).toBe('First line\nSecond line');
  });
});
