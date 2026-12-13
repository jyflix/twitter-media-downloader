/**
 * `useMaterial()` (docs/DESIGN.md 3.6, 11.14): which material glass surfaces draw with on this device. Glass
 * renders only when all four of the gate's conditions hold: Liquid Glass is available, its API exists at run time
 * (some iOS 26 betas lack it), Reduce Transparency is off and Increase Contrast is off. The availability checks run
 * once; the two settings come from the `useA11y` store, which follows `reduceTransparencyChanged`, so the material
 * switches live. The web preview never has glass: it gets the blur or solid fallback.
 */
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';

import { useA11y } from '@/theme/a11y';

import { platformSide } from '../platform';
import { type Material, materialFor } from './material';

let glassAvailable: boolean | undefined;

/** Liquid Glass and its API, checked once. A native module that throws counts as no glass. */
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
