/**
 * Sizes of the UI primitives, in points (docs/DESIGN.md 3.7 and 6), in one place so the components and their tests read
 * the same numbers.
 */
import type { TypeRole, TypeToken } from '@/theme';

/** The stroke width of an icon (3.7): 2, or 1.75 from 24 pt up, so large icons don't look heavy. */
export function iconStroke(size: number): number {
  return size >= 24 ? 1.75 : 2;
}

export type ButtonSize = 'M' | 'S';

type ButtonMetrics = {
  /** The height at the default text size. */
  height: number;
  paddingX: number;
  /** Room above and below the label: a button is max(height, line height × text scale + 2 × paddingY) tall (3.2). */
  paddingY: number;
  label: { role: TypeRole; weight: TypeToken['weight'] };
  icon: 16 | 20;
  gap: number;
  /** Width hugs the content, down to this. */
  minWidth: number;
};

/** Button sizes (6.4). S is drawn 36 tall; `hitSlopFor()` grows what a finger can hit. */
export const BUTTON: Readonly<Record<ButtonSize, ButtonMetrics>> = {
  M: { height: 48, paddingX: 18, paddingY: 14, label: { role: 'callout', weight: 600 }, icon: 20, gap: 8, minWidth: 120 },
  S: { height: 36, paddingX: 14, paddingY: 8, label: { role: 'subhead', weight: 600 }, icon: 16, gap: 6, minWidth: 88 },
};

export type IconButtonVariant = 'filled' | 'bare' | 'compact';

/** IconButton sizes (6.5). */
export const ICON_BUTTON: Readonly<Record<IconButtonVariant, { size: number; icon: 20 | 24 }>> = {
  filled: { size: 56, icon: 24 },
  bare: { size: 44, icon: 24 },
  compact: { size: 36, icon: 20 },
};

/** Disabled icon buttons and the disabled quality chip, which fade instead of taking a button's gray fill. */
export const DISABLED_OPACITY = 0.38;
/** Controls without a fill, while pressed. */
export const PRESSED_TEXT_OPACITY = 0.6;
/** How far a control with a fill shrinks while pressed, on iOS. */
export const PRESS_SCALE = 0.97;

/** One turn of the Spinner. A ring without a progress value turns a little slower (`RING_SPIN_MS`). */
export const SPIN_MS = 800;

/** The ring around the control that has keyboard or switch-control focus (12.7). */
export const FOCUS_RING = { width: 2, gap: 2 } as const;

/** NoticeRow (6.3). */
export const NOTICE = {
  radius: 24,
  minHeight: { oneLine: 44, twoLines: 56 },
  paddingLeft: 14,
  paddingRight: { dismiss: 6, other: 14 },
  iconGap: 10,
  icon: 20,
  /** The bar along the bottom that shows how much of a failed download was kept. */
  miniBar: { height: 4, inset: 14 },
} as const;

/** BrandTile (13.5): the corner radius and the mark's height, by the tile's size. */
export const BRAND_TILE = { 28: { radius: 8, mark: 14 } } as const;
