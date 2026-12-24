/**
 * The math behind ProgressBar and ProgressRing (docs/DESIGN.md 4.3, 6.15). Progress moves things with transforms and
 * dash offsets, never with `width`, so no frame needs a new layout. Plain TypeScript, so worklets and unit tests share
 * it.
 */

/** `p` limited to 0–1; anything that isn't a number counts as 0. */
export function clampProgress(p: number): number {
  'worklet';
  if (!Number.isFinite(p) || p <= 0) return 0;
  return Math.min(p, 1);
}

/**
 * The percentage a label shows: rounded down, and at most 99 until the last byte, so "100%" always means done. The
 * epsilon is for binary fractions: 0.29 * 100 is 28.999…, which would round down to 28. `percentFloor` in
 * @/engine/format does the same; a worklet can't call it.
 */
export function displayPercent(p: number): number {
  'worklet';
  const value = clampProgress(p);
  return value >= 1 ? 100 : Math.min(99, Math.floor(value * 100 + 1e-9));
}

/** The bar's fill is as wide as its track, which clips it, and moves left by what's missing. */
export function barOffset(p: number, width: number): number {
  'worklet';
  return -(1 - clampProgress(p)) * width;
}

/** A bar without a value: how wide the sweeping segment is, as a share of the track. */
export const SWEEP_SEGMENT = 0.3;

/** The sweeping segment's left edge at time `t` (0–1): from just left of the track to just right of it. */
export function sweepOffset(t: number, width: number): number {
  'worklet';
  return (-SWEEP_SEGMENT + (1 + SWEEP_SEGMENT) * clampProgress(t)) * width;
}

/** The dash offset that shows `p` of the circle (the circle is dashed as one dash of its full length). */
export function ringDashOffset(p: number, circumference: number): number {
  'worklet';
  return circumference * (1 - clampProgress(p));
}
