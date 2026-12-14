/**
 * Elevation (docs/DESIGN.md 3.5), resolved once per platform and scheme into plain styles (15.2).
 * Card use: PostCard and ErrorCard e1, Dock e2 (solid fallback only), toast e2, menus e3 (system-drawn).
 */
import type { ViewStyle } from 'react-native';

import type { ColorTokens, Scheme, Theme, ThemePlatform } from './types';

/** Light theme shadows, as `boxShadow` (iOS, web and Android API 28+). */
const SHADOW = {
  e1: '0px 1px 2px rgba(16,18,24,0.06), 0px 1px 1px rgba(16,18,24,0.04)',
  e2: '0px 4px 12px rgba(16,18,24,0.10)',
  e3: '0px 10px 30px rgba(16,18,24,0.14), 0px 2px 6px rgba(16,18,24,0.06)',
} as const;

/** Android 7–8 (API 24–27) draw no `boxShadow`, so they get the platform elevation instead. */
const BOX_SHADOW_API = 28;

/** `boxShadow` draws on iOS, the web and Android 9+ (API 28+). */
export function drawsBoxShadow(platform: ThemePlatform): boolean {
  return platform.os !== 'android' || (platform.androidApi ?? BOX_SHADOW_API) >= BOX_SHADOW_API;
}

export function resolveElevation(scheme: Scheme, colors: ColorTokens, platform: ThemePlatform): Theme['elevation'] {
  if (scheme === 'dark') {
    // Dark mode never uses shadows: depth comes from the surface step and a 1 pt highlight edge.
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
