import { FakeDB } from '../fake-db';

describe('FakeDB (MindBoxDB contract)', () => {
  let db: FakeDB;

  beforeEach(async () => {
    db = new FakeDB();
    await db.initialize();
  });

  it('creates, renames, and retrieves folders sorted by updatedAt DESC', async () => {
    const f1 = await db.createFolder('First', null);
    // Ensure distinct timestamps
    await new Promise((r) => setTimeout(r, 5));
    const f2 = await db.createFolder('Second', null);

    let folders = await db.getFolders(null);
    expect(folders.map((f) => f.id)).toEqual([f2.id, f1.id]);

    await new Promise((r) => setTimeout(r, 5));
    await db.renameFolder(f1.id, 'First Renamed');

    folders = await db.getFolders(null);
    expect(folders[0].id).toBe(f1.id);
    expect(folders[0].name).toBe('First Renamed');
  });

  it('builds breadcrumb path and subfolder IDs for nested folders', async () => {
    const root = await db.createFolder('Root', null);
    const child = await db.createFolder('Child', root.id);
    const grandChild = await db.createFolder('GrandChild', child.id);

    const path = await db.getFolderPath(grandChild.id);
    expect(path.map((f) => f.name)).toEqual(['Root', 'Child', 'GrandChild']);

    const subIds = await db.getSubfolderIds(root.id);
    expect(subIds.sort()).toEqual([child.id, grandChild.id].sort());
  });

  it('cascades deletes across subfolders, notes, and highlights', async () => {
    const root = await db.createFolder('Root', null);
    const child = await db.createFolder('Child', root.id);
    const note = await db.createNote('Note 1', 'markdown', child.id);
    await db.createHighlight({
      noteId: note.id,
      color: 'yellow',
      comment: 'check this',
      exact: 'hello',
      prefix: '',
      suffix: ' world',
    });

    await db.deleteFolder(root.id);

    expect(await db.getFolder(root.id)).toBeNull();
    expect(await db.getFolder(child.id)).toBeNull();
    expect(await db.getNote(note.id)).toBeNull();
    expect(await db.getHighlights(note.id)).toEqual([]);
  });

  it('supports case-insensitive search for English and Arabic', async () => {
    const n1 = await db.createNote('Algorithms', 'markdown', null);
    await db.updateNote(n1.id, { content: 'Binary Search Tree tutorial' });

    const n2 = await db.createNote('مقدمة', 'markdown', null);
    await db.updateNote(n2.id, { content: 'القوائم المتصلة في هياكل البيانات' });

    const engMatches = await db.searchNotes('binary search');
    expect(engMatches.map((n) => n.id)).toEqual([n1.id]);

    const arMatches = await db.searchNotes('المتصلة');
    expect(arMatches.map((n) => n.id)).toEqual([n2.id]);
  });

  it('moves folders and notes between parents', async () => {
    const f1 = await db.createFolder('Folder A', null);
    const f2 = await db.createFolder('Folder B', null);
    const note = await db.createNote('My Note', 'html', f1.id);

    await db.moveFolder(f1.id, f2.id);
    await db.updateNote(note.id, { folderId: null });

    const movedFolder = await db.getFolder(f1.id);
    const movedNote = await db.getNote(note.id);
    expect(movedFolder?.parentId).toBe(f2.id);
    expect(movedNote?.folderId).toBeNull();
  });

  it('persists settings key-value pairs', async () => {
    await db.setSetting('theme', 'light');
    await db.setSetting('font_size', '120');
    await db.setSetting('direction', 'rtl');

    expect(await db.getSetting('theme')).toBe('light');
    expect(await db.getSetting('font_size')).toBe('120');
    expect(await db.getSetting('direction')).toBe('rtl');
  });

  it('creates, searches, counts, moves, and cascade-deletes study files', async () => {
    const studyFolder = await db.createFolder('Physics', null);
    const pdf = await db.createFile({
      folderId: studyFolder.id,
      name: 'Mechanics Chapter 1',
      fileKind: 'pdf',
      extension: '.pdf',
      mimeType: 'application/pdf',
      localUri: 'file:///docs/mech1.pdf',
      sizeBytes: 2048,
    });
    const ppt = await db.createFile({
      folderId: studyFolder.id,
      name: 'Optics Slides',
      fileKind: 'powerpoint',
      extension: '.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      localUri: 'file:///docs/optics.pptx',
      sizeBytes: 4096,
    });

    const counts = await db.getFolderChildCounts(studyFolder.id);
    expect(counts).toEqual({ folders: 0, notes: 0, files: 2 });

    const matches = await db.searchFiles('optics');
    expect(matches.map((f) => f.id)).toEqual([ppt.id]);

    await db.updateFile(pdf.id, { name: 'Mechanics Renamed', folderId: null });
    expect((await db.getFiles(null)).map((f) => f.id)).toEqual([pdf.id]);
    expect((await db.getFile(pdf.id))?.name).toBe('Mechanics Renamed');

    await db.deleteFolder(studyFolder.id);
    expect(await db.getFile(ppt.id)).toBeNull();
    expect(await db.getFile(pdf.id)).not.toBeNull();
  });

  it('creates notes with initialContent in one step and returns lightweight folder summaries', async () => {
    const folder = await db.createFolder('HTML Notes', null);
    const created = await db.createNote(
      'Big Page',
      'html',
      folder.id,
      '<h1>Huge</h1><p>Body</p>',
    );
    expect(created.content).toBe('<h1>Huge</h1><p>Body</p>');

    const summaries = await db.getNoteSummaries(folder.id);
    expect(summaries).toHaveLength(1);
    expect(summaries[0].title).toBe('Big Page');
    expect(summaries[0].content).toBe('');

    const full = await db.getNote(created.id);
    expect(full?.content).toBe('<h1>Huge</h1><p>Body</p>');
  });
});
