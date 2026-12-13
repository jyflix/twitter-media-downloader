/** Spacing scale and layout tokens (docs/DESIGN.md 3.3). Nothing uses values off the scale except component dimensions (6). */
import type { Theme } from './types';

export const space = { 0: 0, 2: 2, 4: 4, 6: 6, 8: 8, 12: 12, 16: 16, 20: 20, 24: 24, 32: 32, 40: 40, 48: 48, 64: 64 } as const;

/** Screen side margins: 16 on windows under 400 pt wide, 20 from 400. */
export function marginFor(windowWidth: number): Theme['layout']['margin'] {
  return windowWidth < 400 ? 16 : 20;
}

/** `layout` for a window this wide. */
export function layoutFor(windowWidth: number): Theme['layout'] {
  return { margin: marginFor(windowWidth), dockInset: 12, cardGap: 12, sectionGap: 24, maxContent: 560 };
}
