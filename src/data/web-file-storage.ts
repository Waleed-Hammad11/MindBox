const DB_NAME = 'mindbox_web_files_v1';
const STORE_NAME = 'blobs';
export const WEB_IDB_PREFIX = 'mindbox-idb://';

const memoryFallback = new Map<string, Blob>();

function openBlobDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      resolve(db);
    };
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => db.close();
        finish(db);
      };
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
    } catch {
      finish(null);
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
  if (typeof indexedDB === 'undefined') {
    memoryFallback.set(key, blob);
    return uri;
  }

  const db = await openBlobDb();
  if (!db) {
    throw new Error('Unable to open browser file storage.');
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const closeDb = () => {
      try {
        db.close();
      } catch {
        // Ignore close failure
      }
    };
    const succeed = () => {
      if (settled) return;
      settled = true;
      closeDb();
      resolve(uri);
    };
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      closeDb();
      reject(
        err instanceof Error
          ? err
          : new Error('Unable to save file to browser storage.'),
      );
    };

    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(blob, key);
      tx.oncomplete = succeed;
      tx.onerror = () => fail(tx.error);
      tx.onabort = () =>
        fail(tx.error ?? new Error('Browser file storage transaction was aborted.'));
      req.onerror = () => fail(req.error);
    } catch (err) {
      fail(err);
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
    let settled = false;
    const finish = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      try {
        db.close();
      } catch {
        // Ignore close failure
      }
      resolve(blob);
    };
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const result = req.result as Blob | undefined;
        finish(result ?? memoryFallback.get(key) ?? null);
      };
      req.onerror = () => finish(memoryFallback.get(key) ?? null);
      tx.onerror = () => finish(memoryFallback.get(key) ?? null);
      tx.onabort = () => finish(memoryFallback.get(key) ?? null);
    } catch {
      finish(memoryFallback.get(key) ?? null);
    }
  });
}

export async function deleteWebFileBlob(uriOrKey: string): Promise<void> {
  const key = isWebIdbUri(uriOrKey) ? extractWebIdbKey(uriOrKey) : uriOrKey;
  memoryFallback.delete(key);
  const db = await openBlobDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      try {
        db.close();
      } catch {
        // Ignore close failure
      }
      resolve();
    };
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = finish;
      tx.onerror = finish;
      tx.onabort = finish;
      req.onerror = finish;
    } catch {
      finish();
    }
  });
}
