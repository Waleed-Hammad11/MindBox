import { openDatabaseAsync } from 'expo-sqlite';
import { SQLiteDB } from '../sqlite-db';
import { deleteStoredFile } from '../file-storage';

const mockDeleteStoredFile = deleteStoredFile as jest.MockedFunction<
  typeof deleteStoredFile
>;

jest.mock('../file-storage', () => ({
  deleteStoredFile: jest.fn().mockResolvedValue(undefined),
}));

interface MockSqliteHandle {
  execAsync: jest.Mock<Promise<void>, [string]>;
  runAsync: jest.Mock<Promise<void>, [string, unknown[]?]>;
  getFirstAsync: jest.Mock<Promise<unknown>, [string, unknown[]?]>;
  getAllAsync: jest.Mock<Promise<unknown[]>, [string, unknown[]?]>;
  withExclusiveTransactionAsync: jest.Mock<
    Promise<void>,
    [() => Promise<void>]
  >;
  closeAsync: jest.Mock<Promise<void>, []>;
}

function createMockSqliteHandle(): MockSqliteHandle {
  const handle: MockSqliteHandle = {
    execAsync: jest.fn().mockResolvedValue(undefined),
    runAsync: jest.fn().mockResolvedValue(undefined),
    getFirstAsync: jest.fn().mockResolvedValue(null),
    getAllAsync: jest.fn().mockResolvedValue([]),
    withExclusiveTransactionAsync: jest.fn(async (cb: () => Promise<void>) => {
      await cb();
    }),
    closeAsync: jest.fn().mockResolvedValue(undefined),
  };
  return handle;
}

jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: jest.fn(),
}));

const mockOpenDb = openDatabaseAsync as jest.MockedFunction<
  typeof openDatabaseAsync
>;

describe('SQLiteDB reliability, migrations, transactions, and cycle safety', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('throws if queried before initialize()', async () => {
    const db = new SQLiteDB();
    await expect(db.getFolders(null)).rejects.toThrow(
      'Database not initialized',
    );
  });

  it('configures WAL, busy_timeout, foreign_keys, and schema version on initialize()', async () => {
    const handle = createMockSqliteHandle();
    handle.getFirstAsync.mockResolvedValueOnce({ user_version: 0 });
    mockOpenDb.mockResolvedValueOnce(handle as never);

    const db = new SQLiteDB();
    await db.initialize();
    // Second call is an idempotent no-op
    await db.initialize();

    expect(mockOpenDb).toHaveBeenCalledTimes(1);
    expect(handle.execAsync).toHaveBeenCalledWith('PRAGMA busy_timeout = 5000;');
    expect(handle.execAsync).toHaveBeenCalledWith('PRAGMA journal_mode = WAL;');
    expect(handle.execAsync).toHaveBeenCalledWith('PRAGMA foreign_keys = ON;');
    expect(handle.withExclusiveTransactionAsync).toHaveBeenCalledTimes(1);
    expect(handle.execAsync).toHaveBeenCalledWith('PRAGMA user_version = 1;');
  });

  it('closes database handle and allows retry if initialize() fails mid-migration', async () => {
    const failingHandle = createMockSqliteHandle();
    failingHandle.getFirstAsync.mockResolvedValueOnce({ user_version: 0 });
    failingHandle.withExclusiveTransactionAsync.mockRejectedValueOnce(
      new Error('disk full'),
    );

    const healthyHandle = createMockSqliteHandle();
    healthyHandle.getFirstAsync.mockResolvedValueOnce({ user_version: 1 });

    mockOpenDb
      .mockResolvedValueOnce(failingHandle as never)
      .mockResolvedValueOnce(healthyHandle as never);

    const db = new SQLiteDB();
    await expect(db.initialize()).rejects.toThrow('disk full');
    expect(failingHandle.closeAsync).toHaveBeenCalledTimes(1);
    await expect(db.getFolders(null)).rejects.toThrow(
      'Database not initialized',
    );

    await db.initialize();
    await expect(db.getFolders(null)).resolves.toEqual([]);
  });

  it('prevents moving a folder into itself or a descendant, and stops cycle in getFolderPath', async () => {
    const handle = createMockSqliteHandle();
    handle.getFirstAsync.mockResolvedValueOnce({ user_version: 1 });
    mockOpenDb.mockResolvedValueOnce(handle as never);

    const db = new SQLiteDB();
    await db.initialize();

    await expect(db.moveFolder('f1', 'f1')).rejects.toThrow(
      'Cannot move a folder into itself.',
    );

    // Moving f1 into descendant f3
    handle.getFirstAsync
      .mockResolvedValueOnce({
        id: 'f1',
        parent_id: null,
        name: 'Root',
        created_at: 1,
        updated_at: 1,
      })
      .mockResolvedValueOnce({ id: 'f3' });
    handle.getAllAsync.mockResolvedValueOnce([{ id: 'f2' }, { id: 'f3' }]);

    await expect(db.moveFolder('f1', 'f3')).rejects.toThrow(
      'Cannot move a folder into one of its subfolders.',
    );
    expect(handle.runAsync).not.toHaveBeenCalled();

    // Missing target parent folder on createNote
    handle.getFirstAsync.mockResolvedValueOnce(null);
    await expect(
      db.createNote('Title', 'markdown', 'missing-folder'),
    ).rejects.toThrow('Target folder does not exist.');

    // Cyclic getFolderPath guard: a -> b -> a
    handle.getFirstAsync
      .mockResolvedValueOnce({
        id: 'a',
        parent_id: 'b',
        name: 'A',
        created_at: 1,
        updated_at: 1,
      })
      .mockResolvedValueOnce({
        id: 'b',
        parent_id: 'a',
        name: 'B',
        created_at: 1,
        updated_at: 1,
      });

    const path = await db.getFolderPath('a');
    expect(path.map((f) => f.id)).toEqual(['b', 'a']);
  });

  it('deletes recursive folder trees inside an exclusive transaction and cleans stored files afterwards', async () => {
    const handle = createMockSqliteHandle();
    handle.getFirstAsync.mockResolvedValueOnce({ user_version: 1 });
    mockOpenDb.mockResolvedValueOnce(handle as never);

    const db = new SQLiteDB();
    await db.initialize();

    handle.getAllAsync
      .mockResolvedValueOnce([{ id: 'f-parent' }, { id: 'f-child' }])
      .mockResolvedValueOnce([
        { local_uri: 'file:///docs/deck.pptx', file_kind: 'powerpoint' },
        { local_uri: 'file:///docs/slides.pdf', file_kind: 'pdf' },
      ]);

    await db.deleteFolder('f-parent');

    expect(handle.withExclusiveTransactionAsync).toHaveBeenCalledTimes(2);
    expect(handle.runAsync).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM files WHERE folder_id IN (?, ?)'),
      ['f-parent', 'f-child'],
    );
    expect(handle.runAsync).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM highlights WHERE note_id IN'),
      ['f-parent', 'f-child'],
    );
    expect(handle.runAsync).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM notes WHERE folder_id IN (?, ?)'),
      ['f-parent', 'f-child'],
    );
    expect(handle.runAsync).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM folders WHERE id IN (?, ?)'),
      ['f-parent', 'f-child'],
    );

    expect(mockDeleteStoredFile).toHaveBeenCalledTimes(2);
    expect(mockDeleteStoredFile).toHaveBeenCalledWith(
      'file:///docs/deck.pptx',
      'powerpoint',
    );
    expect(mockDeleteStoredFile).toHaveBeenCalledWith(
      'file:///docs/slides.pdf',
      'pdf',
    );
  });

  it('executes bounded SUBSTR searchNotes and batches folder child counts', async () => {
    const handle = createMockSqliteHandle();
    handle.getFirstAsync.mockResolvedValueOnce({ user_version: 1 });
    mockOpenDb.mockResolvedValueOnce(handle as never);

    const db = new SQLiteDB();
    await db.initialize();

    handle.getAllAsync.mockResolvedValueOnce([
      {
        id: 'n1',
        folder_id: null,
        title: '100% Exam_Prep\\Notes',
        format: 'markdown',
        content: '...snippet...',
        created_at: 10,
        updated_at: 20,
      },
    ]);

    const notes = await db.searchNotes('100%_\\test');
    expect(notes).toHaveLength(1);
    expect(notes[0].content).toBe('...snippet...');
    const [sql, params] = handle.getAllAsync.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('SUBSTR(content');
    expect(sql).toContain('LIMIT 100');
    expect(params).toEqual([
      '100%_\\test',
      '100%_\\test',
      '%100\\%\\_\\\\test%',
      '%100\\%\\_\\\\test%',
    ]);

    expect(await db.getBatchFolderChildCounts([])).toEqual({});

    handle.getAllAsync
      .mockResolvedValueOnce([{ key_id: 'f1', cnt: 2 }])
      .mockResolvedValueOnce([
        { key_id: 'f1', cnt: 3 },
        { key_id: 'f2', cnt: 1 },
      ])
      .mockResolvedValueOnce([{ key_id: 'f2', cnt: 4 }]);

    const counts = await db.getBatchFolderChildCounts(['f1', 'f2']);
    expect(counts).toEqual({
      f1: { folders: 2, notes: 3, files: 0 },
      f2: { folders: 0, notes: 1, files: 4 },
    });
  });
});
