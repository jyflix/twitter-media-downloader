/**
 * The theme (docs/DESIGN.md 3): colors, type, sizes and motion for the current scheme and contrast. Components read it
 * with `useTheme()`; `AppThemeProvider` in ./theme-root.tsx provides it. The accessibility settings are in ./a11y.ts.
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
import { type } from './type';
import type { PaletteName, Theme, ThemePlatform } from './types';

export { FIXED, paletteFor } from './colors';
export { drawsBoxShadow } from './elevation';
export { motion } from './motion';
export { navigationColors, navigationTheme } from './navigation';
export { radius } from './radius';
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
    type,
    space,
    layout: layoutFor(windowWidth),
    radius,
    elevation: resolveElevation(scheme, colors, platform),
    motion,
  };
}

const themes = new Map<string, Theme>();

/**
 * `buildTheme()`, built once per palette, margin and platform. A resize that keeps the margin gets the same object, so it
 * re-renders nothing.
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

export const ThemeContext = createContext<Theme | null>(null);

/** The theme for the current scheme and contrast. The component re-renders when either changes. */
export function useTheme(): Theme {
  const theme = use(ThemeContext);
  if (theme === null) throw new Error('useTheme() needs <AppThemeProvider> (src/theme/theme-root.tsx) above it');
  return theme;
}
