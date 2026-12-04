import { useCallback, useEffect, useRef, useState } from 'react';
import { useWindowDimensions } from 'react-native';

export const AUTO_HIDE_TOP_REVEAL_Y = 16;
export const AUTO_HIDE_MIN_HIDE_Y = 36;
export const AUTO_HIDE_HIDE_DELTA = 28;
export const AUTO_HIDE_SHOW_DELTA = 14;
export const AUTO_HIDE_COOLDOWN_MS = 320;

export interface AutoHideHeaderState {
  hidden: boolean;
  anchorY: number;
  lastFlipAt: number | null;
}

export interface ComputeNextHeaderHiddenParams {
  state: AutoHideHeaderState;
  scrollY: number;
  now: number;
  active: boolean;
}

export interface UseAutoHideHeaderOptions {
  enabled?: boolean;
  hasOpenOverlay?: boolean;
}

export interface UseAutoHideHeaderResult {
  isLandscape: boolean;
  headerHidden: boolean;
  onScrollY: (scrollY: number) => void;
  resetHeader: () => void;
}

export const INITIAL_AUTO_HIDE_STATE: AutoHideHeaderState = {
  hidden: false,
  anchorY: 0,
  lastFlipAt: null,
};

/**
 * Pure state transition for scroll-driven header auto-hide with hysteresis and cooldown.
 */
export function computeNextHeaderHidden({
  state,
  scrollY,
  now,
  active,
}: ComputeNextHeaderHiddenParams): AutoHideHeaderState {
  if (!active) {
    return INITIAL_AUTO_HIDE_STATE;
  }

  const y = Math.max(0, scrollY);

  if (y <= AUTO_HIDE_TOP_REVEAL_Y) {
    if (!state.hidden && state.anchorY === y) {
      return state;
    }
    return {
      hidden: false,
      anchorY: y,
      lastFlipAt: state.hidden ? now : state.lastFlipAt,
    };
  }

  if (
    state.lastFlipAt !== null &&
    now - state.lastFlipAt < AUTO_HIDE_COOLDOWN_MS
  ) {
    return state;
  }

  if (!state.hidden) {
    if (y > AUTO_HIDE_MIN_HIDE_Y && y - state.anchorY >= AUTO_HIDE_HIDE_DELTA) {
      return {
        hidden: true,
        anchorY: y,
        lastFlipAt: now,
      };
    }

    const nextAnchorY = Math.min(state.anchorY, y);
    if (nextAnchorY === state.anchorY) {
      return state;
    }

    return {
      hidden: false,
      anchorY: nextAnchorY,
      lastFlipAt: state.lastFlipAt,
    };
  }

  if (state.anchorY - y >= AUTO_HIDE_SHOW_DELTA) {
    return {
      hidden: false,
      anchorY: y,
      lastFlipAt: now,
    };
  }

  const nextAnchorY = Math.max(state.anchorY, y);
  if (nextAnchorY === state.anchorY) {
    return state;
  }

  return {
    hidden: true,
    anchorY: nextAnchorY,
    lastFlipAt: state.lastFlipAt,
  };
}

/**
 * Automatically hides a chrome header on downward scroll in landscape mode,
 * keeping it visible in portrait mode or whenever an overlay is open.
 */
export function useAutoHideHeader({
  enabled = true,
  hasOpenOverlay = false,
}: UseAutoHideHeaderOptions = {}): UseAutoHideHeaderResult {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const active = enabled && isLandscape && !hasOpenOverlay;

  const stateRef = useRef<AutoHideHeaderState>(INITIAL_AUTO_HIDE_STATE);
  const [headerHidden, setHeaderHidden] = useState(false);
  const [prevActive, setPrevActive] = useState(active);

  if (prevActive !== active) {
    setPrevActive(active);
    if (!active && headerHidden) {
      setHeaderHidden(false);
    }
  }

  const resetHeader = useCallback(() => {
    stateRef.current = INITIAL_AUTO_HIDE_STATE;
    setHeaderHidden(false);
  }, []);

  useEffect(() => {
    if (!active) {
      stateRef.current = INITIAL_AUTO_HIDE_STATE;
    }
  }, [active]);

  const onScrollY = useCallback(
    (scrollY: number) => {
      const next = computeNextHeaderHidden({
        state: stateRef.current,
        scrollY,
        now: Date.now(),
        active,
      });
      stateRef.current = next;
      setHeaderHidden((prev) => (prev === next.hidden ? prev : next.hidden));
    },
    [active],
  );

  return {
    isLandscape,
    headerHidden: active ? headerHidden : false,
    onScrollY,
    resetHeader,
  };
}
