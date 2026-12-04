import { MindBoxDB } from '../data/db-interface';
import { FakeDB } from '../data/fake-db';

let dbInstance: MindBoxDB | null = null;
let initPromise: Promise<void> | null = null;

/**
 * Returns the singleton MindBoxDB instance (in-memory FakeDB on Web).
 */
export function getDB(): MindBoxDB {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call initializeDB() first.');
  }
  return dbInstance;
}

const WEB_DB_STORAGE_KEY = 'mindbox_web_db_v1';

/**
 * Creates and initializes the localStorage-backed FakeDB singleton for Web.
 */
export async function initializeDB(): Promise<void> {
  if (dbInstance) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const db = new FakeDB({ storageKey: WEB_DB_STORAGE_KEY });
    await db.initialize();
    dbInstance = db;
  })().catch((err) => {
    initPromise = null;
    throw err;
  });

  return initPromise;
}
