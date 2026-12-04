import { FakeDB } from '../../data/fake-db';
import type { FolderCounts } from '../folder-store';
import { useFolderStore } from '../folder-store';

type MockableDB = FakeDB & {
  getBatchFolderChildCounts?: (
    ids: string[],
  ) => Promise<Record<string, FolderCounts>>;
};

let mockDb: MockableDB = new FakeDB();

jest.mock('../db-provider', () => ({
  getDB: () => mockDb,
  initializeDB: () => mockDb.initialize(),
}));

jest.mock('../../data/file-storage', () => ({
  deleteStoredFile: jest.fn().mockResolvedValue(undefined),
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

function resetFolderStoreState(): void {
  useFolderStore.setState({
    folders: [],
    notes: [],
    files: [],
    folderCounts: {},
    currentFolderId: null,
    breadcrumb: [],
    loading: false,
    error: null,
  });
}

describe('useFolderStore', () => {
  beforeEach(async () => {
    mockDb = new FakeDB();
    await mockDb.initialize();
    resetFolderStoreState();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('guards against out-of-order loadFolder resolutions using loadSeq', async () => {
    const folderA = await mockDb.createFolder('Folder A', null);
    const folderB = await mockDb.createFolder('Folder B', null);
    await mockDb.createNote('Note in A', 'markdown', folderA.id);
    await mockDb.createNote('Note in B', 'markdown', folderB.id);

    const gateA = createDeferred<Awaited<ReturnType<FakeDB['getFolders']>>>();
    const originalGetFolders = mockDb.getFolders.bind(mockDb);
    jest.spyOn(mockDb, 'getFolders').mockImplementation(async (parentId) => {
      if (parentId === folderA.id) {
        return gateA.promise;
      }
      return originalGetFolders(parentId);
    });

    const loadA = useFolderStore.getState().loadFolder(folderA.id);
    const loadB = useFolderStore.getState().loadFolder(folderB.id);

    // B finishes first
    await loadB;
    expect(useFolderStore.getState().currentFolderId).toBe(folderB.id);
    expect(useFolderStore.getState().notes.map((n) => n.title)).toEqual([
      'Note in B',
    ]);
    expect(useFolderStore.getState().loading).toBe(false);

    // Now stale A resolves — must NOT overwrite B's state
    gateA.resolve(await originalGetFolders(folderA.id));
    await loadA;

    expect(useFolderStore.getState().currentFolderId).toBe(folderB.id);
    expect(useFolderStore.getState().notes.map((n) => n.title)).toEqual([
      'Note in B',
    ]);
    expect(useFolderStore.getState().breadcrumb.map((f) => f.id)).toEqual([
      folderB.id,
    ]);
    expect(useFolderStore.getState().loading).toBe(false);
  });

  it('ignores stale loadFolder rejections after a newer load starts', async () => {
    const folderB = await mockDb.createFolder('Folder B', null);
    const gateA = createDeferred<Awaited<ReturnType<FakeDB['getFolders']>>>();
    const originalGetFolders = mockDb.getFolders.bind(mockDb);

    jest.spyOn(mockDb, 'getFolders').mockImplementation(async (parentId) => {
      if (parentId === 'stale-folder') {
        return gateA.promise;
      }
      return originalGetFolders(parentId);
    });

    const loadA = useFolderStore.getState().loadFolder('stale-folder');
    const loadB = useFolderStore.getState().loadFolder(folderB.id);
    await loadB;

    gateA.reject(new Error('Stale failure'));
    await loadA;

    expect(useFolderStore.getState().currentFolderId).toBe(folderB.id);
    expect(useFolderStore.getState().error).toBeNull();
    expect(useFolderStore.getState().loading).toBe(false);
  });

  it('exposes error state when DB load fails', async () => {
    jest
      .spyOn(mockDb, 'getFolders')
      .mockRejectedValueOnce(new Error('SQLite read failed'));

    await useFolderStore.getState().loadFolder(null);

    expect(useFolderStore.getState().loading).toBe(false);
    expect(useFolderStore.getState().error).toBe('SQLite read failed');

    jest.spyOn(mockDb, 'getFolders').mockRejectedValueOnce('unknown');
    await useFolderStore.getState().loadFolder(null);

    expect(useFolderStore.getState().error).toBe('Unable to load folder.');
  });

  it('rejects circular self and descendant moveItem calls and surfaces error cleanly', async () => {
    const root = await mockDb.createFolder('Root', null);
    const child = await mockDb.createFolder('Child', root.id);
    const grandchild = await mockDb.createFolder('Grandchild', child.id);
    const moveSpy = jest.spyOn(mockDb, 'moveFolder');

    await expect(
      useFolderStore.getState().moveItem('folder', root.id, root.id),
    ).rejects.toThrow('Cannot move a folder into itself.');
    expect(useFolderStore.getState().error).toBe(
      'Cannot move a folder into itself.',
    );

    await expect(
      useFolderStore.getState().moveItem('folder', root.id, grandchild.id),
    ).rejects.toThrow('Cannot move a folder into one of its subfolders.');
    expect(useFolderStore.getState().error).toBe(
      'Cannot move a folder into one of its subfolders.',
    );
    expect(moveSpy).not.toHaveBeenCalled();

    // Valid move succeeds and clears previous error
    await useFolderStore.getState().moveItem('folder', grandchild.id, null);
    expect(useFolderStore.getState().error).toBeNull();
    expect((await mockDb.getFolder(grandchild.id))?.parentId).toBeNull();
  });

  it('supports folder, note, and file CRUD actions plus moveItem and refresh', async () => {
    const targetFolder = await mockDb.createFolder('Target', null);
    await useFolderStore.getState().loadFolder(null);

    const createdFolder = await useFolderStore.getState().createFolder('Projects');
    expect(
      useFolderStore.getState().folders.some((f) => f.id === createdFolder.id),
    ).toBe(true);

    await useFolderStore.getState().renameFolder(createdFolder.id, 'Archive');
    expect(
      useFolderStore.getState().folders.find((f) => f.id === createdFolder.id)
        ?.name,
    ).toBe('Archive');

    const createdNote = await useFolderStore
      .getState()
      .createNote('Spec', 'markdown');
    expect(
      useFolderStore.getState().notes.some((n) => n.id === createdNote.id),
    ).toBe(true);

    await useFolderStore.getState().renameNote(createdNote.id, 'Spec v2');
    expect(
      useFolderStore.getState().notes.find((n) => n.id === createdNote.id)
        ?.title,
    ).toBe('Spec v2');

    const createdFile = await mockDb.createFile({
      folderId: null,
      name: 'report.pdf',
      extension: '.pdf',
      mimeType: 'application/pdf',
      fileKind: 'pdf',
      sizeBytes: 128,
      localUri: 'file:///report.pdf',
    });
    await useFolderStore.getState().refresh();
    expect(
      useFolderStore.getState().files.some((f) => f.id === createdFile.id),
    ).toBe(true);

    await useFolderStore.getState().renameFile(createdFile.id, 'final.pdf');
    expect(
      useFolderStore.getState().files.find((f) => f.id === createdFile.id)
        ?.name,
    ).toBe('final.pdf');

    await useFolderStore
      .getState()
      .moveItem('note', createdNote.id, targetFolder.id);
    await useFolderStore
      .getState()
      .moveItem('file', createdFile.id, targetFolder.id);
    expect((await mockDb.getNote(createdNote.id))?.folderId).toBe(
      targetFolder.id,
    );
    expect((await mockDb.getFile(createdFile.id))?.folderId).toBe(
      targetFolder.id,
    );

    await useFolderStore.getState().loadFolder(targetFolder.id);
    await useFolderStore.getState().deleteNote(createdNote.id);
    await useFolderStore.getState().deleteFile(createdFile.id);
    expect(useFolderStore.getState().notes).toHaveLength(0);
    expect(useFolderStore.getState().files).toHaveLength(0);

    await useFolderStore.getState().loadFolder(null);
    await useFolderStore.getState().deleteFolder(createdFolder.id);
    expect(
      useFolderStore.getState().folders.some((f) => f.id === createdFolder.id),
    ).toBe(false);
  });

  it('uses getBatchFolderChildCounts when available and falls back to per-folder counts otherwise', async () => {
    const f1 = await mockDb.createFolder('F1', null);
    const f2 = await mockDb.createFolder('F2', null);
    await mockDb.createNote('N1', 'markdown', f1.id);

    // Fallback path (FakeDB has no getBatchFolderChildCounts)
    const perFolderSpy = jest.spyOn(mockDb, 'getFolderChildCounts');
    await useFolderStore.getState().loadFolder(null);

    expect(perFolderSpy).toHaveBeenCalledTimes(2);
    expect(useFolderStore.getState().folderCounts[f1.id]).toEqual({
      folders: 0,
      notes: 1,
      files: 0,
    });
    expect(useFolderStore.getState().folderCounts[f2.id]).toEqual({
      folders: 0,
      notes: 0,
      files: 0,
    });

    // Batch path when DB implements getBatchFolderChildCounts
    perFolderSpy.mockClear();
    const batchSpy = jest.fn().mockResolvedValue({
      [f1.id]: { folders: 1, notes: 2, files: 3 },
      [f2.id]: { folders: 0, notes: 4, files: 1 },
    });
    mockDb.getBatchFolderChildCounts = batchSpy;

    await useFolderStore.getState().loadFolder(null);

    expect(batchSpy).toHaveBeenCalledTimes(1);
    expect(batchSpy).toHaveBeenCalledWith(expect.arrayContaining([f1.id, f2.id]));
    expect(perFolderSpy).not.toHaveBeenCalled();
    expect(useFolderStore.getState().folderCounts).toEqual({
      [f1.id]: { folders: 1, notes: 2, files: 3 },
      [f2.id]: { folders: 0, notes: 4, files: 1 },
    });
  });
});
