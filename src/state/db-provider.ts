import { MindBoxDB } from '../data/db-interface';
import { SQLiteDB } from '../data/sqlite-db';

let dbInstance: MindBoxDB | null = null;
let initPromise: Promise<void> | null = null;

// throws if initializeDB() hasn't run yet
export function getDB(): MindBoxDB {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call initializeDB() first.');
  }
  return dbInstance;
}

export async function initializeDB(): Promise<void> {
  if (dbInstance) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const db = new SQLiteDB();
    await db.initialize();
    dbInstance = db;
  })().catch((err) => {
    initPromise = null;
    throw err;
  });

  return initPromise;
}
