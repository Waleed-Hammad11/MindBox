const DB_NAME = 'mindbox_web_files_v1';
const STORE_NAME = 'blobs';
export const WEB_IDB_PREFIX = 'mindbox-idb://';

const memoryFallback = new Map<string, Blob>();

function openBlobDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function isWebIdbUri(uri: string): boolean {
  return uri.startsWith(WEB_IDB_PREFIX);
}

export function extractWebIdbKey(uri: string): string {
  return uri.slice(WEB_IDB_PREFIX.length);
}

export async function saveWebFileBlob(key: string, blob: Blob): Promise<string> {
  const uri = `${WEB_IDB_PREFIX}${key}`;
  const db = await openBlobDb();
  if (!db) {
    memoryFallback.set(key, blob);
    return uri;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, key);
      tx.oncomplete = () => {
        db.close();
        resolve(uri);
      };
      tx.onerror = () => {
        db.close();
        memoryFallback.set(key, blob);
        resolve(uri);
      };
    } catch {
      db.close();
      memoryFallback.set(key, blob);
      resolve(uri);
    }
  });
}

export async function getWebFileBlob(uriOrKey: string): Promise<Blob | null> {
  const key = isWebIdbUri(uriOrKey) ? extractWebIdbKey(uriOrKey) : uriOrKey;
  const db = await openBlobDb();
  if (!db) {
    return memoryFallback.get(key) ?? null;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        db.close();
        const result = req.result as Blob | undefined;
        resolve(result ?? memoryFallback.get(key) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(memoryFallback.get(key) ?? null);
      };
    } catch {
      db.close();
      resolve(memoryFallback.get(key) ?? null);
    }
  });
}

export async function deleteWebFileBlob(uriOrKey: string): Promise<void> {
  const key = isWebIdbUri(uriOrKey) ? extractWebIdbKey(uriOrKey) : uriOrKey;
  memoryFallback.delete(key);
  const db = await openBlobDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}
