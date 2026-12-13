/**
 * The Drop mark's geometry (docs/DESIGN.md 13.1), copied verbatim from assets/brand/drop.svg, which a unit test
 * compares it with. Plain TypeScript, so the test can read it without React Native.
 */

/** The mark's own box on the 1024 icon canvas: x 342–682, y 300–728. */
export const DROP_VIEW_BOX = '342 300 340 428';
export const DROP_WIDTH = 340;
export const DROP_HEIGHT = 428;

/** The rounded, downward equilateral triangle. It is the underlay and the liquid's clip. */
export const DROP_PATH =
  'M394.07 300H629.93A52 52 0 0 1 674.97 378L557.03 582.27A52 52 0 0 1 466.97 582.27L349.03 378A52 52 0 0 1 394.07 300Z';

/** The liquid: a wave at mean level y 392, clipped to the Drop. */
export const LIQUID_PATH = 'M252 392Q304 376 356 392T460 392T564 392T668 392T772 392V620H252Z';

/** The tray under the Drop. */
export const TRAY = { x: 342, y: 664, width: 340, height: 64, rx: 32 } as const;

/** Underlay opacity per variant (13.1): volt 0.28, mono 0.32; solid draws the whole Drop opaque. */
export const UNDERLAY_OPACITY = { volt: 0.28, mono: 0.32, solid: 1 } as const;

export type DropVariant = keyof typeof UNDERLAY_OPACITY;

/**
 * A clip-path id from React's `useId()`: its colons removed (13.1), and anything else an SVG `url(#…)` reference
 * could trip on, so two marks on one screen never share a clip.
 */
export function dropClipId(reactId: string): string {
  return `drop-${reactId.replace(/[^A-Za-z0-9_-]/g, '')}`;
}
