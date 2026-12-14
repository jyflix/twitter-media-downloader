/**
 * Which tokens the Dock's pieces paint with (docs/DESIGN.md 6.1, 6.2, 3.1.3, 3.5, 4.3): the card's lift, the
 * SmartInput's outlines and the Charge's sheen. Plain TypeScript, so the rules are unit-tested; the components only
 * draw them. The moving border's colors are in ./border.ts.
 */
import type { ViewStyle } from 'react-native';

import type { Scheme } from '@/theme';
import type { ColorToken } from '@/ui';
import { withAlpha } from '@/ui/color';

/** The dark Dock's glow: Volt at 12%, blurred 28 around the card. */
export const DOCK_GLOW = { blur: 28, alpha: 0.12 } as const;

/**
 * How the Dock stands off the canvas as the screen's hero (6.1). Light: e3's shadow, deeper than the list's e1
 * cards. Dark, which casts no shadows (3.5): a soft Volt glow, the moving border's light spread around the card.
 * Where `boxShadow` doesn't draw (Android 7–8), light keeps e3's elevation and dark goes without.
 */
export function dockLift(scheme: Scheme, e3: ViewStyle, volt: string, boxShadow: boolean): ViewStyle {
  if (scheme === 'light') return e3;
  return boxShadow ? { boxShadow: `0px 0px ${DOCK_GLOW.blur}px ${withAlpha(volt, DOCK_GLOW.alpha)}` } : {};
}

export interface InputOutline {
  /** The 1.5 pt state outline: `status.warning` after an invalid submit, else `accent.fill` while focused. */
  readonly ring: Extract<ColorToken, 'status.warning' | 'accent.fill' | 'focus.ring'> | null;
  /** High Contrast's 1 pt `line.border` outline, always on (3.1.3). */
  readonly edge: 'line.border' | null;
}

export const INPUT_RING = 1.5;
export const INPUT_EDGE = 1;

/** 6.2's table: the warning outline wins; focus draws `accent.fill`, or `focus.ring` with High Contrast. */
export function inputOutline({
  focused,
  warning,
  highContrast,
}: {
  readonly focused: boolean;
  readonly warning: boolean;
  readonly highContrast: boolean;
}): InputOutline {
  let ring: InputOutline['ring'] = null;
  if (warning) ring = 'status.warning';
  else if (focused) ring = highContrast ? 'focus.ring' : 'accent.fill';
  return { ring, edge: highContrast ? 'line.border' : null };
}

export interface SheenGradient {
  readonly colors: readonly [string, string, ...string[]];
  readonly locations: readonly [number, number, ...number[]];
}

/**
 * The sheen band's horizontal gradient (4.3). On ink (light): `accent.spark` with alphas [0, 0.18, 0.8, 0.18, 0] at
 * [0, 0.36, 0.5, 0.64, 1], a bright core in a soft glow. On Volt (dark): white 0 → 40% → 0.
 */
export function sheenGradient(scheme: 'light' | 'dark', spark: string, white: string): SheenGradient {
  if (scheme === 'light') {
    return {
      colors: [withAlpha(spark, 0), withAlpha(spark, 0.18), withAlpha(spark, 0.8), withAlpha(spark, 0.18), withAlpha(spark, 0)],
      locations: [0, 0.36, 0.5, 0.64, 1],
    };
  }
  return { colors: [withAlpha(white, 0), withAlpha(white, 0.4), withAlpha(white, 0)], locations: [0, 0.5, 1] };
}
