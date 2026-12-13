/**
 * Type scale (docs/DESIGN.md 3.2) and the platform weight map (11.11). System fonts only: SF Pro on iOS, Roboto
 * (or the OEM's system font) on Android. A font family is named only for the mono role and for Android's medium
 * weight below API 28.
 */
import type { TextStyle } from 'react-native';

import type { ThemePlatform, TypeRole, TypeToken } from './types';

export const type = {
  display: { size: 34, lineHeight: 40, weight: 800, tracking: -0.6, ramp: 'largeTitle', maxScale: 2 },
  title1: { size: 28, lineHeight: 34, weight: 700, tracking: -0.4, ramp: 'title1', maxScale: 2 },
  title2: { size: 22, lineHeight: 28, weight: 700, tracking: -0.2, ramp: 'title2', maxScale: 2 },
  title3: { size: 20, lineHeight: 25, weight: 600, tracking: -0.2, ramp: 'title3', maxScale: 2 },
  headline: { size: 17, lineHeight: 22, weight: 600, tracking: -0.2, ramp: 'headline', maxScale: 2 },
  body: { size: 16, lineHeight: 22, weight: 400, tracking: 0, ramp: 'body', maxScale: null },
  name: { size: 16, lineHeight: 21, weight: 600, tracking: 0, ramp: 'body', maxScale: 2 },
  postText: { size: 15, lineHeight: 21, weight: 400, tracking: 0, ramp: 'callout', maxScale: null },
  callout: { size: 15, lineHeight: 20, weight: 500, tracking: 0, ramp: 'callout', maxScale: 2 },
  subhead: { size: 14, lineHeight: 19, weight: 400, tracking: 0, ramp: 'subheadline', maxScale: 2 },
  footnote: { size: 13, lineHeight: 18, weight: 400, tracking: 0, ramp: 'footnote', maxScale: 2 },
  caption: { size: 12, lineHeight: 16, weight: 500, tracking: 0, ramp: 'caption1', maxScale: 2 },
  micro: { size: 11, lineHeight: 13, weight: 700, tracking: 0.4, ramp: 'caption2', maxScale: 1.4, uppercase: true },
  'numeric.l': { size: 17, lineHeight: 22, weight: 700, tracking: 0, ramp: 'headline', maxScale: 2, tabular: true },
  'numeric.m': { size: 13, lineHeight: 18, weight: 600, tracking: 0, ramp: 'footnote', maxScale: 2, tabular: true },
  'numeric.s': { size: 11, lineHeight: 13, weight: 700, tracking: 0, ramp: 'caption2', maxScale: 1.4, tabular: true },
  mono: { size: 12, lineHeight: 17, weight: 400, tracking: 0, ramp: 'caption1', maxScale: 2, family: 'mono' },
} as const satisfies Record<TypeRole, TypeToken>;

/** The weight and family a Text renders a token with. */
export type FontFace = { fontWeight: NonNullable<TextStyle['fontWeight']>; fontFamily?: string };

/** Android 9: React Native renders any numeric weight from here; below it, everything under 700 is regular. */
const ANDROID_NUMERIC_WEIGHTS_API = 28;

/**
 * The font weight (and family, where one is needed) for a type token on a platform (11.11):
 * - iOS keeps the token weight. With Bold Text on (`useA11y().boldText`), every weight rises one step (3.2).
 * - Android API 28+: Roboto has no 600 or 800, so 600 → 500 and 800 → 700. Android 12+ applies its own Bold text
 *   to all text, so `boldText` changes nothing there.
 * - Android API 24–27: 400 → normal; 500 and 600 → the system `sans-serif-medium` family at normal weight; 700
 *   and 800 → bold.
 * - Web keeps the token weight.
 * The mono role uses Menlo on iOS and `monospace` elsewhere.
 */
export function fontFace(token: Pick<TypeToken, 'weight' | 'family'>, platform: ThemePlatform, boldText = false): FontFace {
  const mono = token.family === 'mono' ? (platform.os === 'ios' ? 'Menlo' : 'monospace') : undefined;
  const face = (fontWeight: FontFace['fontWeight'], family = mono): FontFace =>
    family === undefined ? { fontWeight } : { fontWeight, fontFamily: family };

  if (platform.os !== 'android') {
    const weight = platform.os === 'ios' && boldText ? Math.min(token.weight + 100, 900) : token.weight;
    return face(`${weight}` as FontFace['fontWeight']);
  }
  const weight = token.weight === 600 ? 500 : token.weight === 800 ? 700 : token.weight;
  if ((platform.androidApi ?? ANDROID_NUMERIC_WEIGHTS_API) >= ANDROID_NUMERIC_WEIGHTS_API) return face(`${weight}`);
  if (weight >= 700) return face('bold');
  return weight === 500 ? face('normal', mono ?? 'sans-serif-medium') : face('normal');
}
