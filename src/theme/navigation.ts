/**
 * Navigation colors (docs/DESIGN.md 3.1.6) and the React Navigation theme. They switch with the theme through
 * `useColorScheme()`.
 */
import type { Theme as NavigationTheme } from 'expo-router';

import { palettes } from './colors';
import type { NavigationColors, Scheme, Theme, ThemePlatform } from './types';

/** iOS's tint: ink in light and volt in dark. */
const IOS_TINT: Record<Scheme, string> = { light: palettes.light.accent.fill, dark: palettes.dark.accent.fill };

/** Android's ripple, which isn't a palette token. */
const ANDROID_RIPPLE: Record<Scheme, string> = { light: 'rgba(11,12,15,0.10)', dark: 'rgba(255,255,255,0.10)' };

/**
 * 3.1.6 for one scheme. The tint is the iOS one on iOS and Android's (`text.primary`) elsewhere, the web preview
 * included. Increase Contrast doesn't change navigation colors.
 */
export function navigationColors(scheme: Scheme, platform: ThemePlatform): NavigationColors {
  const colors = palettes[scheme];
  return {
    tint: platform.os === 'ios' ? IOS_TINT[scheme] : colors.text.primary,
    ripple: ANDROID_RIPPLE[scheme],
    badge: colors.accent.text,
  };
}

/**
 * The theme for expo-router's `ThemeProvider` (2.2): `base` is expo-router's `DarkTheme` or `DefaultTheme` (for
 * its system fonts), with the canvas behind screens and the surface as the card color, so nothing flashes white
 * behind the sheets.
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
