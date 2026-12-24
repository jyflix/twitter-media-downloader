/**
 * The type scale (docs/DESIGN.md 3.2), and the font weight each platform can draw for it (11.11). System fonts only.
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

/** From Android 9, React Native draws numeric weights. Before, everything under 700 is regular. */
const ANDROID_NUMERIC_WEIGHTS_API = 28;

/**
 * The font weight for a type token on a platform, and a family where one is needed:
 * - iOS: the token's weight, or one step more with Bold Text on.
 * - Android: Roboto has no 600 or 800, so those become 500 and 700. Before Android 9, medium text needs the family
 *   `sans-serif-medium`. Android applies its own Bold text to all text, so `boldText` changes nothing.
 * - Web: the token's weight.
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
