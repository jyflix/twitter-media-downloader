/**
 * Navigation colors (docs/DESIGN.md 3.1.6) and the React Navigation theme. Android tab colors switch with the
 * theme through `useColorScheme()`; iOS tints the tab bar with a dynamic color, so it needs no re-render.
 */
import type { Theme as NavigationTheme } from 'expo-router';

import { palettes } from './colors';
import type { NavigationColors, Scheme, Theme, ThemePlatform } from './types';

/** The iOS selected-tab tint, ink in light and volt in dark: tab-tint.ios.ts makes it one dynamic color. */
export const iosTabTint: Record<Scheme, string> = { light: palettes.light.accent.fill, dark: palettes.dark.accent.fill };

/** The two Android values that aren't palette tokens. */
const ANDROID = {
  light: { indicator: '#EEFAC1', ripple: 'rgba(11,12,15,0.10)' },
  dark: { indicator: '#38421E', ripple: 'rgba(255,255,255,0.10)' },
} as const;

/**
 * 3.1.6 for one scheme. The tint is the iOS one on iOS and Android's (`text.primary`) elsewhere, the web preview
 * included, which draws a solid tab bar like Android. The rest follows the normal palette: Increase Contrast
 * doesn't change navigation colors.
 */
export function navigationColors(scheme: Scheme, platform: ThemePlatform): NavigationColors {
  const colors = palettes[scheme];
  return {
    tint: platform.os === 'ios' ? iosTabTint[scheme] : colors.text.primary,
    icon: colors.text.secondary,
    background: colors.bg.surface,
    indicator: ANDROID[scheme].indicator,
    ripple: ANDROID[scheme].ripple,
    badge: colors.accent.text,
  };
}

/**
 * The theme for expo-router's `ThemeProvider` (2.2): `base` is expo-router's `DarkTheme` or `DefaultTheme` (for
 * its system fonts), with the canvas behind screens and the surface as the card color, so nothing flashes white
 * behind tabs or modals. Header and back-button tint is the tab tint; the Save dot's color is the badge.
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
