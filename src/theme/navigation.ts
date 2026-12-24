/** The navigation colors (docs/DESIGN.md 3.1.6) and expo-router's own theme, made from ours. */
import type { Theme as NavigationTheme } from 'expo-router';

import { palettes } from './colors';
import type { NavigationColors, Scheme, Theme, ThemePlatform } from './types';

const IOS_TINT: Record<Scheme, string> = { light: palettes.light.accent.fill, dark: palettes.dark.accent.fill };

/** The ripple on neutral surfaces. Not a palette token, because only Android draws it. */
const ANDROID_RIPPLE: Record<Scheme, string> = { light: 'rgba(11,12,15,0.10)', dark: 'rgba(255,255,255,0.10)' };

/** The navigation colors of one scheme. Increase Contrast doesn't change them. */
export function navigationColors(scheme: Scheme, platform: ThemePlatform): NavigationColors {
  const colors = palettes[scheme];
  return {
    tint: platform.os === 'ios' ? IOS_TINT[scheme] : colors.text.primary,
    ripple: ANDROID_RIPPLE[scheme],
    badge: colors.accent.text,
  };
}

/**
 * The theme for expo-router's `ThemeProvider`. `base` is its `DarkTheme` or `DefaultTheme`, for the system fonts. The
 * background is ours, so nothing flashes white behind the sheet.
 */
export function navigationTheme(theme: Theme, base: NavigationTheme): NavigationTheme {
  return {
    ...base,
    dark: theme.scheme === 'dark',
    colors: {
      primary: theme.nav.tint,
      background: theme.colors.bg.canvas,
      card: theme.colors.bg.surface,
      text: theme.colors.text.primary,
      border: theme.colors.line.separator,
      notification: theme.nav.badge,
    },
  };
}
