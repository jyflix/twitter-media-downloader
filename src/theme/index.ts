/**
 * The theme (docs/DESIGN.md 3, 15.2). `useTheme()` returns the Theme for the resolved scheme and contrast, which
 * `AppThemeProvider` (`@/theme/theme-root`) provides. Accessibility settings (Reduce Motion, Increase Contrast,
 * Bold Text, screen reader…) come from `useA11y` in `@/theme/a11y`.
 *
 * Nothing here imports React Native at run time, so plain modules and unit tests can use it.
 */
import { createContext, use } from 'react';

import { FIXED, palettes } from './colors';
import { resolveElevation } from './elevation';
import { motion } from './motion';
import { navigationColors } from './navigation';
import { radius } from './radius';
import { layoutFor, marginFor, space } from './space';
import * as typeScale from './type';
import type { PaletteName, Theme, ThemePlatform } from './types';

export { FIXED, paletteFor } from './colors';
export { drawsBoxShadow, resolveElevation } from './elevation';
export { motion } from './motion';
export { navigationColors, navigationTheme } from './navigation';
export { radius } from './radius';
export { layoutFor, marginFor, space } from './space';
export * from './type';
export type * from './types';

/** The Theme for a palette, window width and platform. */
export function buildTheme(palette: PaletteName, windowWidth: number, platform: ThemePlatform): Theme {
  const scheme = palette === 'dark' || palette === 'darkHC' ? 'dark' : 'light';
  const colors = palettes[palette];
  return {
    scheme,
    palette,
    colors,
    nav: navigationColors(scheme, platform),
    fixed: FIXED,
    type: typeScale.type,
    space,
    layout: layoutFor(windowWidth),
    radius,
    elevation: resolveElevation(scheme, colors, platform),
    motion,
  };
}

const themes = new Map<string, Theme>();

/**
 * `buildTheme`, built once per palette, margin and platform: the object only changes when a token does, so a
 * resize that keeps the margin re-renders nothing.
 */
export function themeFor(palette: PaletteName, windowWidth: number, platform: ThemePlatform): Theme {
  const key = `${palette}:${marginFor(windowWidth)}:${platform.os}:${platform.androidApi ?? ''}`;
  let theme = themes.get(key);
  if (!theme) {
    theme = buildTheme(palette, windowWidth, platform);
    themes.set(key, theme);
  }
  return theme;
}

/** Provided by `AppThemeProvider`; read it through `useTheme()`. */
export const ThemeContext = createContext<Theme | null>(null);

/**
 * The Theme for the resolved scheme and contrast (15.2). Components read tokens only through it, never by importing
 * palettes, so the scheme and Increase Contrast switch live.
 */
export function useTheme(): Theme {
  const theme = use(ThemeContext);
  if (theme === null) throw new Error('useTheme() needs <AppThemeProvider> (src/theme/theme-root.tsx) above it');
  return theme;
}
