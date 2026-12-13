/**
 * Component dimensions from docs/DESIGN.md section 6 and 3.7, in one place so the primitives and their tests read
 * the same numbers. Plain TypeScript.
 */
import type { TypeRole, TypeToken } from '@/theme';

/** Icon stroke (3.7): 2, or 1.75 at 24 pt and above (the 28 pt icons in error discs included). */
export function iconStroke(size: number): number {
  return size >= 24 ? 1.75 : 2;
}

export type ButtonSize = 'L' | 'M' | 'S';

type ButtonMetrics = {
  /** The height at font scale 1; containers grow with the text (3.2). */
  height: number;
  paddingX: number;
  /**
   * Half of what the label adds to its line height: a button is max(height, lineHeight × scale + 2 × paddingY), so
   * the 56 pt L button becomes max(56, lineHeight × scale + 28) (3.2).
   */
  paddingY: number;
  label: { role: TypeRole; weight: TypeToken['weight'] };
  icon: 16 | 20;
  gap: number;
  /** Width hugs the content, down to this. */
  minWidth: number;
};

/** Button sizes (6.4). S is 36 tall with a 44 pt hit area. */
export const BUTTON: Readonly<Record<ButtonSize, ButtonMetrics>> = {
  L: { height: 56, paddingX: 20, paddingY: 14, label: { role: 'headline', weight: 600 }, icon: 20, gap: 8, minWidth: 0 },
  M: { height: 48, paddingX: 18, paddingY: 14, label: { role: 'callout', weight: 600 }, icon: 20, gap: 8, minWidth: 120 },
  S: { height: 36, paddingX: 14, paddingY: 8, label: { role: 'subhead', weight: 600 }, icon: 16, gap: 6, minWidth: 88 },
};

export type IconButtonVariant = 'filled' | 'bare' | 'compact' | 'material';

/**
 * IconButton sizes (6.5): the Dock's 56 pt side buttons, the 44 pt bare header buttons, the 36 pt notice dismiss
 * and the 44 pt player chrome buttons on glass or a disc.
 */
export const ICON_BUTTON: Readonly<Record<IconButtonVariant, { size: number; icon: 20 | 22 | 24 }>> = {
  filled: { size: 56, icon: 24 },
  bare: { size: 44, icon: 24 },
  compact: { size: 36, icon: 20 },
  material: { size: 44, icon: 22 },
};

/** Disabled icon buttons and bare icons (6, 6.5). */
export const DISABLED_OPACITY = 0.38;
/** Text buttons while pressed (6.4). */
export const PRESSED_TEXT_OPACITY = 0.6;
/** iOS press scale (4.2). */
export const PRESS_SCALE = 0.97;

/** One turn of the in-control spinner: the shared Loading state, 800 ms per turn (6). */
export const SPIN_MS = 800;

/** The keyboard and switch-control focus ring (6, 12.7): 2 pt, 2 pt off the shape. */
export const FOCUS_RING = { width: 2, gap: 2 } as const;

/** Checkbox (6.29). */
export const CHECKBOX = { size: 24, hit: 44, check: 14, checkStroke: 3, ring: 1.5 } as const;

/** NoticeRow (6.3). */
export const NOTICE = {
  radius: 24,
  minHeight: { oneLine: 44, twoLines: 56 },
  paddingLeft: 14,
  paddingRight: { dismiss: 6, other: 14 },
  iconGap: 10,
  icon: 20,
  /** The bytes-kept bar of transfer errors: 4 pt, inset 14 along the inner bottom edge. */
  miniBar: { height: 4, inset: 14 },
} as const;

/** BrandTile (13.5): corner radius and mark height per size. */
export const BRAND_TILE = { 28: { radius: 8, mark: 14 }, 64: { radius: 14, mark: 32 } } as const;
