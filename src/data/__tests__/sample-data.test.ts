import { FakeDB } from '../fake-db';
import { loadSampleData } from '../sample-data';

describe('loadSampleData', () => {
  it('populates sample folders and diverse notes, and avoids duplicates on repeat', async () => {
    const db = new FakeDB();
    await db.initialize();

    const firstRun = await loadSampleData(db);
    expect(firstRun).toBe(true);

    const topFolders = await db.getFolders(null);
    expect(topFolders.map((f) => f.name).sort()).toEqual([
      'Personal',
      'University Notes',
    ]);

    const allFolders = await db.getAllFolders();
    expect(allFolders.length).toBe(4);

    const htmlNotes = await db.searchNotes('HTML Basics');
    expect(htmlNotes.length).toBe(1);
    expect(htmlNotes[0].format).toBe('html');

    const arabicNotes = await db.searchNotes('هياكل البيانات');
    expect(arabicNotes.length).toBeGreaterThanOrEqual(1);

    // Calling a second time should be a no-op
    const secondRun = await loadSampleData(db);
    expect(secondRun).toBe(false);
    expect((await db.getAllFolders()).length).toBe(4);
  });
});
