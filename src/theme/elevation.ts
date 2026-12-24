/**
 * Elevation (docs/DESIGN.md 3.5) as plain styles for one platform and scheme: `e1` for cards, `e2` for the solid Dock's
 * fill and edge (Android, Reduce Transparency, Increase Contrast) and, in light mode, for toasts and the brand tile, `e3`
 * for the Dock's lift in light mode.
 */
import type { ViewStyle } from 'react-native';

import type { ColorTokens, Scheme, Theme, ThemePlatform } from './types';

/** Light theme shadows, as `boxShadow` (iOS, web and Android API 28+). */
const SHADOW = {
  e1: '0px 1px 2px rgba(16,18,24,0.06), 0px 1px 1px rgba(16,18,24,0.04)',
  e2: '0px 4px 12px rgba(16,18,24,0.10)',
  e3: '0px 10px 30px rgba(16,18,24,0.14), 0px 2px 6px rgba(16,18,24,0.06)',
} as const;

/** Older Android (7 and 8) draws no `boxShadow`, so it gets the platform elevation instead. */
const BOX_SHADOW_API = 28;

/** Whether the platform draws `boxShadow`. */
export function drawsBoxShadow(platform: ThemePlatform): boolean {
  return platform.os !== 'android' || (platform.androidApi ?? BOX_SHADOW_API) >= BOX_SHADOW_API;
}

export function resolveElevation(scheme: Scheme, colors: ColorTokens, platform: ThemePlatform): Theme['elevation'] {
  if (scheme === 'dark') {
    // No shadows in dark mode: depth comes from a lighter surface and a 1 pt edge.
    const edge: ViewStyle = { borderWidth: 1, borderColor: colors.line.highlight };
    return {
      e0: {},
      e1: { backgroundColor: colors.bg.surface, ...edge },
      e2: { backgroundColor: colors.bg.elevated, ...edge },
      e3: { backgroundColor: colors.bg.elevated, ...edge },
    };
  }
  if (!drawsBoxShadow(platform)) {
    return { e0: {}, e1: { elevation: 1 }, e2: { elevation: 3 }, e3: { elevation: 6 } };
  }
  return { e0: {}, e1: { boxShadow: SHADOW.e1 }, e2: { boxShadow: SHADOW.e2 }, e3: { boxShadow: SHADOW.e3 } };
}
