/**
 * `useMaterial()` (docs/DESIGN.md 3.6): the material this device draws the Dock and the sheet in. It switches live with
 * Reduce Transparency and Increase Contrast.
 */
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';

import { useA11y } from '@/theme/a11y';

import { platformSide } from '../platform';
import { type Material, materialFor } from './material';

let glassAvailable: boolean | undefined;

/**
 * Whether Liquid Glass can be drawn, checked once. Some betas of iOS 26 have the look but not the API, so both are
 * asked. A native module that throws counts as no glass.
 */
export function isGlassAvailable(): boolean {
  if (glassAvailable === undefined) {
    try {
      glassAvailable = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
    } catch {
      glassAvailable = false;
    }
  }
  return glassAvailable;
}

export function useMaterial(): Material {
  const reduceTransparency = useA11y((state) => state.reduceTransparency);
  const highContrast = useA11y((state) => state.highContrast);
  return materialFor({ side: platformSide(), glassAvailable: isGlassAvailable(), reduceTransparency, highContrast });
}
