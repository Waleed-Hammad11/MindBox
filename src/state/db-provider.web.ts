import { MindBoxDB } from '../data/db-interface';
import { FakeDB } from '../data/fake-db';

let dbInstance: MindBoxDB | null = null;

/**
 * Returns the singleton MindBoxDB instance (in-memory FakeDB on Web).
 */
export function getDB(): MindBoxDB {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call initializeDB() first.');
  }
  return dbInstance;
}

/**
 * Creates and initializes the in-memory FakeDB singleton for Web preview.
 */
export async function initializeDB(): Promise<void> {
  if (dbInstance) return;
  const db = new FakeDB();
  await db.initialize();
  dbInstance = db;
}
