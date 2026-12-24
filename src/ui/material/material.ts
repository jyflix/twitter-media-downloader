/**
 * Which material the Dock is drawn in (docs/DESIGN.md 3.6), as a pure function so it can be unit-tested. `useMaterial()`
 * feeds it the device's state. The sheet only asks whether it is glass; otherwise it's a solid `bg.elevated`
 * (src/features/shell/route-options.ts).
 *
 * - Android: solid, never blurred.
 * - Reduce Transparency or Increase Contrast: solid, with a 1 pt outline.
 * - Otherwise Liquid Glass where iOS has it (26 and later), and a blur where it doesn't. The web preview of the iOS
 *   design gets the blur.
 */
import type { ViewStyle } from 'react-native';

import type { PlatformSide } from '../platform';

export type MaterialKind = 'glass' | 'blur' | 'solid';

export type Material = {
  kind: MaterialKind;
  /** A 1 pt `line.border` outline around a solid surface. */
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
 * The alpha of `bg.elevated` in the web preview's dark Dock blur (11.14). expo-blur's own web BlurView paints the dark
 * chrome as 75% black, which makes the Dock almost black; this comes close to what iOS draws.
 */
export const WEB_DARK_CHROME_ALPHA = 0.72;

/**
 * A solid surface's fill and shadow, and its 1 pt edge (dark mode's highlight, or `outline`) as a style of its own. The
 * edge goes on a layer behind the content, because a border on the surface itself would make the content narrower than
 * in the other materials.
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
