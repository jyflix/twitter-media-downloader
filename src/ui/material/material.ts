/**
 * The material rule of docs/DESIGN.md 3.6, as a pure function so it is unit-tested; `useMaterial()` feeds it the
 * device's state.
 *
 * - Android never blurs: solid surfaces (glass rule 4).
 * - Reduce Transparency or Increase Contrast: solid, plus a 1 pt `line.border` outline.
 * - Otherwise Liquid Glass where the gate passes, and `BlurView` where it doesn't (iOS 16.4–18 and the web
 *   preview of the iOS design).
 */
import type { ViewStyle } from 'react-native';

import type { PlatformSide } from '../platform';

export type MaterialKind = 'glass' | 'blur' | 'solid';

export type Material = {
  kind: MaterialKind;
  /** A 1 pt `line.border` outline around solid surfaces (Reduce Transparency, Increase Contrast). */
  outline: boolean;
};

export type MaterialInput = {
  side: PlatformSide;
  /** `isLiquidGlassAvailable() && isGlassEffectAPIAvailable()` */
  glassAvailable: boolean;
  reduceTransparency: boolean;
  highContrast: boolean;
};

/**
 * The web preview's dark Dock blur (11.14). expo-blur's web BlurView paints `systemChromeMaterialDark` as 75% black,
 * which turns the dark Dock almost black on the canvas; the preview draws `bg.elevated` at this alpha over the same
 * backdrop blur instead. On the canvas that is #17191D, iOS's dark chrome as the dark mockup shows it (#17191F), with
 * `bg.field` a clear step above it (3.1.2).
 */
export const WEB_DARK_CHROME_ALPHA = 0.72;

/**
 * A solid surface's fill and shadow, and its 1 pt edge (dark mode's highlight, or `outline`) as a style of its own.
 * The edge is drawn on a layer behind the content, as the blur's is: a border on the surface itself takes its width
 * from the content, and the Dock lays its rows out for the same inner width in every material (6.1).
 */
export function solidLayers(elevation: ViewStyle, outline?: string): { readonly card: ViewStyle; readonly edge?: ViewStyle } {
  const { borderWidth, borderColor, ...card } = elevation;
  if (outline !== undefined) return { card, edge: { borderWidth: 1, borderColor: outline } };
  return borderWidth ? { card, edge: { borderWidth, borderColor } } : { card };
}

export function materialFor({ side, glassAvailable, reduceTransparency, highContrast }: MaterialInput): Material {
  const outline = reduceTransparency || highContrast;
  if (side === 'android' || outline) return { kind: 'solid', outline };
  return { kind: glassAvailable ? 'glass' : 'blur', outline: false };
}
