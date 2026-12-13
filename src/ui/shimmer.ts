/**
 * The skeleton shimmer's geometry (docs/DESIGN.md 6.23): a band 40% of the skeleton wide whose left edge moves by
 * `translateX` from −40% to 140% of the skeleton's width over one clock cycle. It is fully out of sight from 100% on,
 * which leaves a short pause between sweeps. Plain TypeScript, shared by the worklet and the unit tests.
 */

/** The band's width as a share of the skeleton's width. */
export const SHIMMER_BAND = 0.4;

/** Where the band's left edge starts and ends, as shares of the skeleton's width. */
export const SHIMMER_FROM = -0.4;
export const SHIMMER_TO = 1.4;

/** The band's left edge in skeleton coordinates at clock phase `t` (0–1). */
export function shimmerX(t: number, width: number): number {
  'worklet';
  return (SHIMMER_FROM + (SHIMMER_TO - SHIMMER_FROM) * t) * width;
}
