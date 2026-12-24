/**
 * Spacing (docs/DESIGN.md 3.3): the scale that gaps and paddings are chosen from, and the layout of a window. Only a
 * component's own dimensions may leave the scale.
 */
import type { Theme } from './types';

export const space = { 0: 0, 2: 2, 4: 4, 6: 6, 8: 8, 12: 12, 16: 16, 20: 20, 24: 24, 32: 32, 40: 40, 48: 48, 64: 64 } as const;

/** The margin at the sides of the screen. */
export function marginFor(windowWidth: number): Theme['layout']['margin'] {
  return windowWidth < 400 ? 16 : 20;
}

export function layoutFor(windowWidth: number): Theme['layout'] {
  return { margin: marginFor(windowWidth), dockInset: 12, cardGap: 12, sectionGap: 24, maxContent: 560 };
}
