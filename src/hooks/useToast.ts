import { useCallback, useEffect, useRef, useState } from 'react';
import type { ToastTone } from '../components/Toast';

export interface ToastState {
  message: string;
  tone: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
}

export interface ShowToastOptions {
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

/**
 * Reusable toast state hook with safe timer cleanup on unmount.
 */
export function useToast(defaultDurationMs = 3200) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismissToast = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (message: string, options: ShowToastOptions = {}) => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
      setToast({
        message,
        tone: options.tone ?? 'success',
        actionLabel: options.actionLabel,
        onAction: options.onAction,
      });
      const duration = options.durationMs ?? defaultDurationMs;
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setToast(null);
      }, duration);
    },
    [defaultDurationMs],
  );

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  return { toast, showToast, dismissToast };
}
