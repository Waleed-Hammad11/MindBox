import {
  deleteWebFileBlob,
  extractWebIdbKey,
  getWebFileBlob,
  isWebIdbUri,
  saveWebFileBlob,
  WEB_IDB_PREFIX,
} from '../web-file-storage';

interface MockOpenReq {
  result: unknown;
  onupgradeneeded: (() => void) | null;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
  onblocked: (() => void) | null;
}

describe('web-file-storage IndexedDB and fallback behavior', () => {
  const originalIndexedDB = (globalThis as { indexedDB?: unknown }).indexedDB;

  afterEach(() => {
    if (originalIndexedDB === undefined) {
      delete (globalThis as { indexedDB?: unknown }).indexedDB;
    } else {
      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        writable: true,
        value: originalIndexedDB,
      });
    }
    jest.restoreAllMocks();
  });

  it('uses memory fallback when indexedDB is unavailable and cleans up on delete', async () => {
    delete (globalThis as { indexedDB?: unknown }).indexedDB;

    const blob = { size: 12, type: 'application/pdf' } as Blob;
    const uri = await saveWebFileBlob('doc-1.pdf', blob);

    expect(uri).toBe(`${WEB_IDB_PREFIX}doc-1.pdf`);
    expect(isWebIdbUri(uri)).toBe(true);
    expect(extractWebIdbKey(uri)).toBe('doc-1.pdf');

    expect(await getWebFileBlob(uri)).toBe(blob);

    await deleteWebFileBlob(uri);
    expect(await getWebFileBlob(uri)).toBeNull();
  });

  it('rejects cleanly without losing errors when indexedDB open is blocked', async () => {
    const req: MockOpenReq = {
      result: null,
      onupgradeneeded: null,
      onsuccess: null,
      onerror: null,
      onblocked: null,
    };
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      writable: true,
      value: {
        open: () => {
          queueMicrotask(() => req.onblocked?.());
          return req;
        },
      },
    });

    const blob = { size: 5, type: 'text/plain' } as Blob;
    await expect(saveWebFileBlob('blocked.txt', blob)).rejects.toThrow(
      'Unable to open browser file storage.',
    );
  });

  it('rejects and closes DB on transaction abort and resolves on complete', async () => {
    const closeSpy = jest.fn();
    let mode: 'abort' | 'complete' = 'abort';
    const storeMap = new Map<string, Blob>();

    const mockDb = {
      objectStoreNames: { contains: () => true },
      createObjectStore: jest.fn(),
      close: closeSpy,
      onversionchange: null as (() => void) | null,
      transaction: (_store: string, _txMode: string) => {
        const tx = {
          error: null as Error | null,
          oncomplete: null as (() => void) | null,
          onerror: null as (() => void) | null,
          onabort: null as (() => void) | null,
          objectStore: () => ({
            put: (value: Blob, key: string) => {
              const req = { error: null as Error | null, onerror: null as (() => void) | null };
              queueMicrotask(() => {
                if (mode === 'abort') {
                  tx.onabort?.();
                } else {
                  storeMap.set(key, value);
                  tx.oncomplete?.();
                }
              });
              return req;
            },
            get: (key: string) => {
              const req = {
                result: storeMap.get(key),
                onsuccess: null as (() => void) | null,
                onerror: null as (() => void) | null,
              };
              queueMicrotask(() => req.onsuccess?.());
              return req;
            },
            delete: (key: string) => {
              const req = { error: null as Error | null, onerror: null as (() => void) | null };
              queueMicrotask(() => {
                storeMap.delete(key);
                tx.oncomplete?.();
              });
              return req;
            },
          }),
        };
        return tx;
      },
    };

    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      writable: true,
      value: {
        open: () => {
          const req: MockOpenReq = {
            result: mockDb,
            onupgradeneeded: null,
            onsuccess: null,
            onerror: null,
            onblocked: null,
          };
          queueMicrotask(() => req.onsuccess?.());
          return req;
        },
      },
    });

    const blob = { size: 42, type: 'application/octet-stream' } as Blob;
    await expect(saveWebFileBlob('abort-key', blob)).rejects.toThrow(
      'transaction was aborted',
    );
    expect(closeSpy).toHaveBeenCalledTimes(1);

    mode = 'complete';
    const uri = await saveWebFileBlob('saved-key', blob);
    expect(uri).toBe('mindbox-idb://saved-key');
    expect(await getWebFileBlob(uri)).toBe(blob);

    await deleteWebFileBlob(uri);
    expect(await getWebFileBlob(uri)).toBeNull();
  });
});
