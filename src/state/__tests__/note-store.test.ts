import { FakeDB } from '../../data/fake-db';
import { useNoteStore } from '../note-store';

let mockDb = new FakeDB();

jest.mock('../db-provider', () => ({
  getDB: () => mockDb,
  initializeDB: () => mockDb.initialize(),
}));

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks(ticks = 6): Promise<void> {
  for (let i = 0; i < ticks; i++) {
    await Promise.resolve();
  }
}

describe('useNoteStore autosave, race guards & serialization', () => {
  beforeEach(async () => {
    jest.useFakeTimers();
    mockDb = new FakeDB();
    await mockDb.initialize();
    useNoteStore.getState().cleanup();
    await flushMicrotasks();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    useNoteStore.getState().cleanup();
    await flushMicrotasks();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('autosaves 1 second after typing stops and flushes on cleanup without race (FR-11)', async () => {
    const created = await mockDb.createNote('Draft', 'markdown', null);
    await useNoteStore.getState().loadNote(created.id);

    useNoteStore.getState().updateContent('First line');
    expect(useNoteStore.getState().isDirty).toBe(true);

    // Advance 1s to trigger debounced autosave
    jest.advanceTimersByTime(1000);
    await flushMicrotasks();

    const afterDebounce = await mockDb.getNote(created.id);
    expect(afterDebounce?.content).toBe('First line');

    // Edit again and immediately reload (simulates Edit -> Back -> Reader)
    useNoteStore.getState().updateTitle('Updated Draft');
    useNoteStore.getState().updateContent('First line\nSecond line');
    await useNoteStore.getState().loadNote(created.id);

    expect(useNoteStore.getState().note?.title).toBe('Updated Draft');
    expect(useNoteStore.getState().note?.content).toBe('First line\nSecond line');
  });

  it('does not wipe active note or cancel newer load when stale cleanup(expectedId) fires during Edit -> Back race', async () => {
    const n1 = await mockDb.createNote('Note 1', 'markdown', null, 'body 1');
    const n2 = await mockDb.createNote('Note 2', 'markdown', null, 'body 2');

    // Case 1: n1 loaded, then navigation switches to n2 and loads n2, then stale cleanup(n1.id) fires
    await useNoteStore.getState().loadNote(n1.id);
    await useNoteStore.getState().loadNote(n2.id);

    useNoteStore.getState().cleanup(n1.id);
    await flushMicrotasks();

    expect(useNoteStore.getState().note?.id).toBe(n2.id);
    expect(useNoteStore.getState().note?.content).toBe('body 2');

    // Case 2: while n2 is still loading (in-flight getNote), stale cleanup(n1.id) fires
    await useNoteStore.getState().loadNote(n1.id);
    const originalGetNote = mockDb.getNote.bind(mockDb);
    const pendingN2Get = createDeferred<typeof n2 | null>();
    jest.spyOn(mockDb, 'getNote').mockImplementation(async (id: string) => {
      if (id === n2.id) return pendingN2Get.promise;
      return originalGetNote(id);
    });

    const loadN2Promise = useNoteStore.getState().loadNote(n2.id);
    useNoteStore.getState().cleanup(n1.id);

    pendingN2Get.resolve(n2);
    await loadN2Promise;

    expect(useNoteStore.getState().note?.id).toBe(n2.id);
    expect(useNoteStore.getState().notFound).toBe(false);
  });

  it('does not wipe reloaded same note when an earlier cleanup(expectedId) flush settles late', async () => {
    const n1 = await mockDb.createNote('Note 1', 'markdown', null, 'initial');
    await useNoteStore.getState().loadNote(n1.id);
    useNoteStore.getState().updateContent('edited before unmount');

    const firstFlush = createDeferred<void>();
    const updateSpy = jest
      .spyOn(mockDb, 'updateNote')
      .mockImplementationOnce(() => firstFlush.promise);

    // Unmount triggers dirty cleanup flush for n1
    useNoteStore.getState().cleanup(n1.id);
    // Immediately re-enter / reload n1 before the first flush finishes
    const reloadPromise = useNoteStore.getState().loadNote(n1.id);

    firstFlush.resolve();
    await reloadPromise;
    await flushMicrotasks();

    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(useNoteStore.getState().note?.id).toBe(n1.id);
    expect(useNoteStore.getState().note?.content).toBe('initial');
    expect(useNoteStore.getState().isDirty).toBe(false);
  });

  it('serializes concurrent save() calls so the second awaits the first and persists latest edits', async () => {
    const note = await mockDb.createNote('Serial', 'markdown', null, 'v0');
    await useNoteStore.getState().loadNote(note.id);

    const firstSaveGate = createDeferred<void>();
    const secondSaveGate = createDeferred<void>();
    const events: string[] = [];

    const originalUpdate = mockDb.updateNote.bind(mockDb);
    let callCount = 0;
    jest
      .spyOn(mockDb, 'updateNote')
      .mockImplementation(async (id, updates) => {
        callCount += 1;
        const idx = callCount;
        events.push(`start:${idx}:${updates.content ?? ''}`);
        if (idx === 1) {
          await firstSaveGate.promise;
        } else if (idx === 2) {
          await secondSaveGate.promise;
        }
        await originalUpdate(id, updates);
        events.push(`end:${idx}:${updates.content ?? ''}`);
      });

    useNoteStore.getState().updateContent('v1');
    const save1 = useNoteStore.getState().save();

    // Update again and trigger a second save while the first is still in flight
    useNoteStore.getState().updateContent('v2');
    const save2 = useNoteStore.getState().save();
    await flushMicrotasks();

    // Second updateNote must not start until first finishes
    expect(events).toEqual(['start:1:v1']);

    firstSaveGate.resolve();
    await flushMicrotasks();
    expect(events).toEqual(['start:1:v1', 'end:1:v1', 'start:2:v2']);

    secondSaveGate.resolve();
    const [ok1, ok2] = await Promise.all([save1, save2]);

    expect(ok1).toBe(true);
    expect(ok2).toBe(true);
    expect(events).toEqual(['start:1:v1', 'end:1:v1', 'start:2:v2', 'end:2:v2']);
    expect(useNoteStore.getState().isDirty).toBe(false);
    expect((await mockDb.getNote(note.id))?.content).toBe('v2');
  });

  it('preserves dirty state and returns false when save() fails', async () => {
    const note = await mockDb.createNote('Fail Save', 'markdown', null, 'v0');
    await useNoteStore.getState().loadNote(note.id);

    useNoteStore.getState().updateContent('unsaved edit');
    const originalUpdate = mockDb.updateNote.bind(mockDb);
    const updateSpy = jest
      .spyOn(mockDb, 'updateNote')
      .mockRejectedValueOnce(new Error('Disk full'));

    const ok = await useNoteStore.getState().save();

    expect(ok).toBe(false);
    expect(useNoteStore.getState().isDirty).toBe(true);
    expect(useNoteStore.getState().loadError).toBe('Disk full');
    expect(useNoteStore.getState().note?.content).toBe('unsaved edit');

    // Retry succeeds cleanly and clears dirty + error state
    updateSpy.mockImplementationOnce(originalUpdate);
    const retryOk = await useNoteStore.getState().save();

    expect(retryOk).toBe(true);
    expect(useNoteStore.getState().isDirty).toBe(false);
    expect(useNoteStore.getState().loadError).toBeNull();
    expect((await mockDb.getNote(note.id))?.content).toBe('unsaved edit');
  });

  it('saveNoteContent updates cleanly and handles mismatch or DB failure', async () => {
    const note = await mockDb.createNote('Checklist', 'markdown', null, '- [ ] task');
    await useNoteStore.getState().loadNote(note.id);

    const mismatched = await useNoteStore
      .getState()
      .saveNoteContent('other-id', '- [x] task');
    expect(mismatched).toBe(false);

    const saved = await useNoteStore
      .getState()
      .saveNoteContent(note.id, '- [x] task');
    expect(saved).toBe(true);
    expect(useNoteStore.getState().note?.content).toBe('- [x] task');
    expect(useNoteStore.getState().isDirty).toBe(false);
    expect(useNoteStore.getState().loadError).toBeNull();
    expect((await mockDb.getNote(note.id))?.content).toBe('- [x] task');

    jest
      .spyOn(mockDb, 'updateNote')
      .mockRejectedValueOnce(new Error('Write error'));
    const failed = await useNoteStore
      .getState()
      .saveNoteContent(note.id, '- [ ] task');

    expect(failed).toBe(false);
    expect(useNoteStore.getState().isDirty).toBe(true);
    expect(useNoteStore.getState().loadError).toBe('Write error');
    expect(useNoteStore.getState().note?.content).toBe('- [ ] task');
  });
});
