/**
 * Right-edge vertical Edge-Zoom + `[+ / −]` stepper (Skill Block 2).
 *
 * 14 discrete haptic detents mapped across the MapLibre zoom band
 * `z = 15.5 .. 19.0`. The drag strip lives only on the right edge (never the
 * left) to protect the iOS back-swipe, with a `>= 55 ms` debounce between
 * detent ticks.
 */

export const EDGE_ZOOM = Object.freeze({
  detents: 14,
  minZoom: 15.5,
  maxZoom: 19.0,
  /** Minimum gap between haptic ticks, in milliseconds. */
  debounceMs: 55,
  /** Invisible drag strip width in points, pinned to the right edge. */
  stripWidthPt: 32,
  edge: "right" as const,
});

/** Detent indices run 0..13 (14 total). */
export const MAX_DETENT_INDEX = EDGE_ZOOM.detents - 1;

export function clampDetent(index: number): number {
  if (!Number.isFinite(index)) return 0;
  return Math.min(MAX_DETENT_INDEX, Math.max(0, Math.round(index)));
}

/** Maps a detent index (0..13) to its MapLibre zoom level. */
export function detentToZoom(index: number): number {
  const detent = clampDetent(index);
  const span = EDGE_ZOOM.maxZoom - EDGE_ZOOM.minZoom;
  const step = span / MAX_DETENT_INDEX;
  return Math.round((EDGE_ZOOM.minZoom + detent * step) * 1000) / 1000;
}

/** Maps a vertical drag fraction (0 top .. 1 bottom) to the nearest detent. */
export function dragFractionToDetent(fraction: number): number {
  const clamped = Math.min(1, Math.max(0, fraction));
  return clampDetent(clamped * MAX_DETENT_INDEX);
}

export interface EdgeZoomState {
  readonly detent: number;
  readonly zoom: number;
  readonly lastTickMs: number;
}

export function createEdgeZoomState(startDetent = 0): EdgeZoomState {
  const detent = clampDetent(startDetent);
  return { detent, zoom: detentToZoom(detent), lastTickMs: 0 };
}

/**
 * Advances the zoom to `targetDetent` if the debounce window has elapsed.
 * Returns the (possibly unchanged) state plus whether a haptic tick fired.
 */
export function stepEdgeZoom(
  state: EdgeZoomState,
  targetDetent: number,
  nowMs: number,
): { state: EdgeZoomState; ticked: boolean } {
  const detent = clampDetent(targetDetent);
  if (detent === state.detent) return { state, ticked: false };
  if (nowMs - state.lastTickMs < EDGE_ZOOM.debounceMs) return { state, ticked: false };
  return {
    state: { detent, zoom: detentToZoom(detent), lastTickMs: nowMs },
    ticked: true,
  };
}

/** `[+]` / `[−]` stepper buttons move exactly one detent and respect the debounce. */
export function nudgeEdgeZoom(
  state: EdgeZoomState,
  direction: 1 | -1,
  nowMs: number,
): { state: EdgeZoomState; ticked: boolean } {
  return stepEdgeZoom(state, state.detent + direction, nowMs);
}
