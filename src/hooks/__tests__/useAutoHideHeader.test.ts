import { Dimensions } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import {
  AUTO_HIDE_COOLDOWN_MS,
  INITIAL_AUTO_HIDE_STATE,
  computeNextHeaderHidden,
  type AutoHideHeaderState,
  useAutoHideHeader,
} from '../useAutoHideHeader';

describe('computeNextHeaderHidden & useAutoHideHeader', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps header visible and resets anchor when inactive (portrait lock)', async () => {
    const hiddenState = { hidden: true, anchorY: 180, lastFlipAt: 1000 };
    expect(
      computeNextHeaderHidden({
        state: hiddenState,
        scrollY: 240,
        now: 1500,
        active: false,
      }),
    ).toEqual(INITIAL_AUTO_HIDE_STATE);

    jest.spyOn(Dimensions, 'get').mockReturnValue({
      width: 390,
      height: 844,
      scale: 2,
      fontScale: 1,
    });

    const { result } = await renderHook(() => useAutoHideHeader());
    expect(result.current.isLandscape).toBe(false);
    expect(result.current.headerHidden).toBe(false);

    await act(async () => {
      result.current.onScrollY(200);
    });
    expect(result.current.headerHidden).toBe(false);
  });

  it('hides header on downward scroll past thresholds and tracks minimum visible anchor', () => {
    let state = INITIAL_AUTO_HIDE_STATE;

    // Below 36px threshold: stays visible, anchor stays 0
    state = computeNextHeaderHidden({
      state,
      scrollY: 30,
      now: 100,
      active: true,
    });
    expect(state.hidden).toBe(false);

    // Top snap at 16px updates anchor to 16; scrolling to 38px (delta 22 < 28) stays visible
    state = computeNextHeaderHidden({
      state,
      scrollY: 16,
      now: 150,
      active: true,
    });
    expect(state).toEqual({ hidden: false, anchorY: 16, lastFlipAt: null });

    state = computeNextHeaderHidden({
      state,
      scrollY: 38,
      now: 200,
      active: true,
    });
    expect(state.hidden).toBe(false);

    // When visible with a higher anchor (e.g. after reveal at 30px), scrolling slightly up to 22px lowers anchor
    let revealedState: AutoHideHeaderState = {
      hidden: false,
      anchorY: 30,
      lastFlipAt: null,
    };
    revealedState = computeNextHeaderHidden({
      state: revealedState,
      scrollY: 22,
      now: 250,
      active: true,
    });
    expect(revealedState.hidden).toBe(false);
    expect(revealedState.anchorY).toBe(22);

    // 22 + 27 = 49 (< 28 delta): still visible
    revealedState = computeNextHeaderHidden({
      state: revealedState,
      scrollY: 49,
      now: 300,
      active: true,
    });
    expect(revealedState.hidden).toBe(false);

    // 22 + 28 = 50 (> 36 and >= 28 delta): hides header and anchors at 50
    revealedState = computeNextHeaderHidden({
      state: revealedState,
      scrollY: 50,
      now: 350,
      active: true,
    });
    expect(revealedState).toEqual({ hidden: true, anchorY: 50, lastFlipAt: 350 });
  });

  it('reveals header immediately on top snap (scrollY <= 16) even during cooldown', () => {
    const hiddenState = { hidden: true, anchorY: 80, lastFlipAt: 1000 };

    const next = computeNextHeaderHidden({
      state: hiddenState,
      scrollY: 12,
      now: 1100, // within 320ms cooldown
      active: true,
    });

    expect(next).toEqual({ hidden: false, anchorY: 12, lastFlipAt: 1100 });
  });

  it('enforces cooldown hysteresis to prevent bounce oscillation from layout jitter', () => {
    let state = computeNextHeaderHidden({
      state: INITIAL_AUTO_HIDE_STATE,
      scrollY: 64,
      now: 1000,
      active: true,
    });
    expect(state).toEqual({ hidden: true, anchorY: 64, lastFlipAt: 1000 });

    // Micro upward jitter from header collapse layout shift within 320ms cooldown is ignored
    state = computeNextHeaderHidden({
      state,
      scrollY: 42,
      now: 1000 + AUTO_HIDE_COOLDOWN_MS - 1,
      active: true,
    });
    expect(state.hidden).toBe(true);
    expect(state.anchorY).toBe(64);

    // After cooldown expires, >= 14px upward scroll reveals header
    state = computeNextHeaderHidden({
      state,
      scrollY: 50,
      now: 1000 + AUTO_HIDE_COOLDOWN_MS,
      active: true,
    });
    expect(state).toEqual({
      hidden: false,
      anchorY: 50,
      lastFlipAt: 1000 + AUTO_HIDE_COOLDOWN_MS,
    });

    // Immediate downward jitter within cooldown after reveal does not re-hide
    const postRevealFlip = state.lastFlipAt!;
    state = computeNextHeaderHidden({
      state,
      scrollY: 90,
      now: postRevealFlip + 100,
      active: true,
    });
    expect(state.hidden).toBe(false);
  });

  it('advances hidden anchor on downward scroll and reveals after 14px upward scroll', () => {
    let state: AutoHideHeaderState = { hidden: true, anchorY: 60, lastFlipAt: 500 };

    // Continuing downward scroll updates anchorY to max(anchorY, scrollY)
    state = computeNextHeaderHidden({
      state,
      scrollY: 200,
      now: 1000,
      active: true,
    });
    expect(state).toEqual({ hidden: true, anchorY: 200, lastFlipAt: 500 });

    // 13px upward scroll (< 14) keeps header hidden
    state = computeNextHeaderHidden({
      state,
      scrollY: 187,
      now: 1100,
      active: true,
    });
    expect(state.hidden).toBe(true);
    expect(state.anchorY).toBe(200);

    // 14px upward scroll (>= 14) reveals header
    state = computeNextHeaderHidden({
      state,
      scrollY: 186,
      now: 1200,
      active: true,
    });
    expect(state).toEqual({ hidden: false, anchorY: 186, lastFlipAt: 1200 });
  });

  it('forces header visible and resets state when an overlay opens in landscape', async () => {
    jest.spyOn(Dimensions, 'get').mockReturnValue({
      width: 844,
      height: 390,
      scale: 2,
      fontScale: 1,
    });

    const dateNowSpy = jest.spyOn(Date, 'now').mockReturnValue(1000);

    const { result, rerender } = await renderHook(
      ({ hasOpenOverlay }: { hasOpenOverlay: boolean }) =>
        useAutoHideHeader({ hasOpenOverlay }),
      { initialProps: { hasOpenOverlay: false } },
    );

    expect(result.current.isLandscape).toBe(true);
    expect(result.current.headerHidden).toBe(false);

    await act(async () => {
      result.current.onScrollY(72);
    });
    expect(result.current.headerHidden).toBe(true);

    // Opening overlay immediately forces header visible and resets
    await rerender({ hasOpenOverlay: true });
    expect(result.current.headerHidden).toBe(false);

    // Scrolling while overlay is open keeps header visible
    dateNowSpy.mockReturnValue(2000);
    await act(async () => {
      result.current.onScrollY(150);
    });
    expect(result.current.headerHidden).toBe(false);

    // Closing overlay keeps header visible until next downward scroll
    await rerender({ hasOpenOverlay: false });
    expect(result.current.headerHidden).toBe(false);

    dateNowSpy.mockReturnValue(3000);
    await act(async () => {
      result.current.onScrollY(80);
    });
    expect(result.current.headerHidden).toBe(true);

    // Explicit resetHeader reveals header
    await act(async () => {
      result.current.resetHeader();
    });
    expect(result.current.headerHidden).toBe(false);
  });
});
