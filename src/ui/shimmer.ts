/**
 * Where the shimmer of a loading skeleton is (docs/DESIGN.md 6.23): a light band sweeps across from left to right. It
 * ends well past the right edge, which leaves a short pause between sweeps. Plain TypeScript, shared by the worklet and
 * the unit tests.
 */

/** The band's width as a share of the skeleton's width. */
export const SHIMMER_BAND = 0.4;

/** Where the band's left edge starts and ends, as shares of the skeleton's width. */
export const SHIMMER_FROM = -0.4;
export const SHIMMER_TO = 1.4;

/** The band's left edge, from the skeleton's left edge, at time `t` (0–1). */
export function shimmerX(t: number, width: number): number {
  'worklet';
  return (SHIMMER_FROM + (SHIMMER_TO - SHIMMER_FROM) * t) * width;
}
