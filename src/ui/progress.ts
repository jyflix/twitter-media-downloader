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

/** The stroke width of each ring size. */
export const RING_STROKE = { 20: 2.5, 32: 3, 36: 3, 64: 3 } as const;
export type RingSize = keyof typeof RING_STROKE;

type RingGeometry = { stroke: number; radius: number; circumference: number };

/** The circle a ring draws: centered, inset by half the stroke so nothing is clipped. */
export function ringGeometry(size: RingSize): RingGeometry {
  const stroke = RING_STROKE[size];
  const radius = (size - stroke) / 2;
  return { stroke, radius, circumference: 2 * Math.PI * radius };
}

/** The dash offset that shows `p` of the circle (the circle is dashed as one dash of its full length). */
export function ringDashOffset(p: number, circumference: number): number {
  'worklet';
  return circumference * (1 - clampProgress(p));
}

/** A ring without a value: how much of the circle the turning arc covers. */
export const SPINNER_ARC = 0.25;

/** One turn of that arc. */
export const RING_SPIN_MS = 900;

/**
 * The check in a finished ring: a path and its length, so a dash offset can draw it. Its proportions follow lucide's
 * `check` icon.
 */
export function ringCheck(size: number, stroke: number): { d: string; length: number } {
  const inner = size - 2 * stroke;
  const at = (x: number, y: number) => [stroke + x * inner, stroke + y * inner] as const;
  const points = [at(0.27, 0.52), at(0.43, 0.68), at(0.74, 0.35)];
  const d = points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${round(x)} ${round(y)}`).join(' ');
  let length = 0;
  for (let i = 1; i < points.length; i++) length += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return { d, length };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
