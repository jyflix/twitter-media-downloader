/**
 * Progress geometry (docs/DESIGN.md 4.3, 6.15): the math behind ProgressBar and ProgressRing. Progress only ever
 * moves things with transforms and dash offsets, never with `width`. Plain TypeScript, so worklets and unit tests
 * share it; every function is a worklet.
 */

/** `p` limited to 0–1; anything that isn't a number counts as 0. */
export function clampProgress(p: number): number {
  'worklet';
  if (!Number.isFinite(p) || p <= 0) return 0;
  return Math.min(p, 1);
}

/**
 * The percentage a label shows (4.3): `floor`, held at 99 until the last byte, so "100%" only ever means done. The
 * epsilon keeps binary fractions from flooring one low (0.29 * 100 is 28.999…), as `percentFloor` in
 * @/engine/format does; a worklet can't call that.
 */
export function displayPercent(p: number): number {
  'worklet';
  const value = clampProgress(p);
  return value >= 1 ? 100 : Math.min(99, Math.floor(value * 100 + 1e-9));
}

/** The thin bar's fill: a full-width bar inside a clipped track, moved left by what's missing (6.15). */
export function barOffset(p: number, width: number): number {
  'worklet';
  return -(1 - clampProgress(p)) * width;
}

/** The indeterminate bar: a segment this share of the track wide sweeps across (6.15). */
export const SWEEP_SEGMENT = 0.3;

/** Where the indeterminate segment's left edge is at phase `t` (0–1): from fully left of the track to fully right. */
export function sweepOffset(t: number, width: number): number {
  'worklet';
  return (-SWEEP_SEGMENT + (1 + SWEEP_SEGMENT) * clampProgress(t)) * width;
}

/** Ring sizes and stroke widths (6.15). */
export const RING_STROKE = { 20: 2.5, 32: 3, 36: 3, 64: 3 } as const;
export type RingSize = keyof typeof RING_STROKE;

export type RingGeometry = { size: number; stroke: number; radius: number; circumference: number };

/** The circle a ring draws: centered, inset by half the stroke so nothing is clipped. */
export function ringGeometry(size: RingSize): RingGeometry {
  const stroke = RING_STROKE[size];
  const radius = (size - stroke) / 2;
  return { size, stroke, radius, circumference: 2 * Math.PI * radius };
}

/** The dash offset that shows `p` of the circle (the circle is dashed as one dash of its full length). */
export function ringDashOffset(p: number, circumference: number): number {
  'worklet';
  return circumference * (1 - clampProgress(p));
}

/** The indeterminate ring: a 25% arc that turns (6.15). */
export const SPINNER_ARC = 0.25;

/** One turn of the indeterminate ring (6.15): slower than the 800 ms in-control spinner. */
export const RING_SPIN_MS = 900;

/**
 * The check a finished ring turns into (6.15): a tick inside the ring, as a path and its length, so it can be drawn
 * with a dash offset. Proportions follow lucide's `check` glyph, scaled to the inside of the ring.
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
