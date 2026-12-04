import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { createWebBlobUrl } from '../data/file-storage';
import type { FolderFile } from '../data/types';

export interface WebBlobUrlState {
  url: string | null;
  loading: boolean;
  error: string | null;
}

interface InternalBlobResult {
  key: string;
  url: string | null;
  error: string | null;
}

function revokeBlobUrl(url: string | null): void {
  if (
    url &&
    url.startsWith('blob:') &&
    typeof URL !== 'undefined' &&
    typeof URL.revokeObjectURL === 'function'
  ) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revoke failures
    }
  }
}

/**
 * Loads a Web IndexedDB/Object URL for a stored file keyed on `(localUri, mimeType)`,
 * revoking created blob URLs on URI change or unmount and surfacing errors cleanly.
 */
export function useWebBlobUrl(localUri: string, mimeType: string): WebBlobUrlState {
  const isWeb = Platform.OS === 'web';
  const requestKey = `${localUri}::${mimeType}`;
  const [result, setResult] = useState<InternalBlobResult | null>(null);

  useEffect(() => {
    if (!isWeb || !localUri) {
      return;
    }

    let active = true;
    let createdUrl: string | null = null;
    const fileDescriptor = { localUri, mimeType } as FolderFile;

    void createWebBlobUrl(fileDescriptor)
      .then((nextUrl) => {
        if (!active) {
          revokeBlobUrl(nextUrl);
          return;
        }
        if (!nextUrl) {
          setResult({
            key: requestKey,
            url: null,
            error: 'Stored file could not be loaded.',
          });
          return;
        }
        createdUrl = nextUrl;
        setResult({ key: requestKey, url: nextUrl, error: null });
      })
      .catch((err) => {
        if (!active) return;
        setResult({
          key: requestKey,
          url: null,
          error: err instanceof Error ? err.message : 'Unable to load file.',
        });
      });

    return () => {
      active = false;
      revokeBlobUrl(createdUrl);
    };
  }, [isWeb, localUri, mimeType, requestKey]);

  if (!localUri) {
    return { url: null, loading: false, error: 'File URI is missing.' };
  }

  if (!isWeb) {
    return { url: localUri, loading: false, error: null };
  }

  if (!result || result.key !== requestKey) {
    return { url: null, loading: true, error: null };
  }

  return {
    url: result.url,
    loading: false,
    error: result.error,
  };
}
