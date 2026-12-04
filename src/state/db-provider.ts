import { MindBoxDB } from '../data/db-interface';
import { SQLiteDB } from '../data/sqlite-db';

let dbInstance: MindBoxDB | null = null;
let initPromise: Promise<void> | null = null;

/**
 * Returns the singleton MindBoxDB instance.
 * Throws if `initializeDB()` has not been called yet.
 */
export function getDB(): MindBoxDB {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call initializeDB() first.');
  }
  return dbInstance;
}

/**
 * Creates and initializes the SQLiteDB singleton.
 * Call this once during app startup before any store actions.
 */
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
