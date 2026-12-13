/**
 * `AppThemeProvider` (docs/DESIGN.md 15.1): resolves the scheme and contrast into the Theme `useTheme()` returns,
 * and keeps what lives outside React in step with it.
 *
 * - Scheme: `useColorScheme()`. The Appearance setting reaches it through `Appearance.setColorScheme`
 *   (src/core/appearance.ts), so it is the one source of truth.
 * - Contrast: the HC palette while `useA11y().highContrast` is on (3.1.3).
 * - Navigators: expo-router's `ThemeProvider` with `navigationTheme()` (2.2), so the root layout needs none of its own.
 * - Reduce Motion: `<ReducedMotionConfig>` follows `useA11y().motionReduced` live, so every animation left on
 *   `ReduceMotion.System` obeys it (4.5, 12.4). In development Reanimated warns that the setting is overwritten;
 *   that warning is expected.
 * - The root view's background is the canvas, so keyboard and modal transitions never flash white in dark mode (11.8).
 */
import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SystemUI from 'expo-system-ui';
import { type ReactNode, useEffect } from 'react';
import { AppState, Platform, useColorScheme, useWindowDimensions } from 'react-native';
import { ReducedMotionConfig, ReduceMotion } from 'react-native-reanimated';

import { initA11y, useA11y } from './a11y';
import { paletteFor, palettes } from './colors';
import { ThemeContext, themeFor } from './index';
import { navigationTheme } from './navigation';
import type { Scheme, ThemePlatform } from './types';

// Start reading the accessibility settings as the app loads, so the first frame already has the right palette.
initA11y();

/** This device, for the platform-dependent tokens (elevation, Android font weights, the tab tint). */
export const themePlatform: ThemePlatform =
  Platform.OS === 'android' ? { os: 'android', androidApi: Platform.Version } : { os: Platform.OS === 'ios' ? 'ios' : 'web' };

/**
 * Paints the root view, which shows behind keyboard and modal transitions, with the canvas color. The root layout
 * calls it at module scope with the startup scheme; `AppThemeProvider` calls it whenever the scheme or contrast
 * changes (11.8).
 */
export function paintRootBackground(scheme: Scheme, highContrast = false): void {
  SystemUI.setBackgroundColorAsync(palettes[paletteFor(scheme, highContrast)].bg.canvas).catch(() => {
    // No window to paint right now (Android, between activities): the next call paints it.
  });
}

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const scheme: Scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const highContrast = useA11y((state) => state.highContrast);
  const motionReduced = useA11y((state) => state.motionReduced);
  const { width } = useWindowDimensions();
  const theme = themeFor(paletteFor(scheme, highContrast), width, themePlatform);

  useEffect(() => {
    paintRootBackground(scheme, highContrast);
    // An Android activity recreated by a configuration change starts with its window's own background; the app
    // becomes active again afterwards, so paint it again then.
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') paintRootBackground(scheme, highContrast);
    });
    return () => subscription.remove();
  }, [scheme, highContrast]);

  return (
    <ThemeContext value={theme}>
      <ThemeProvider value={navigationTheme(theme, scheme === 'dark' ? DarkTheme : DefaultTheme)}>
        <ReducedMotionConfig mode={motionReduced ? ReduceMotion.Always : ReduceMotion.Never} />
        {children}
      </ThemeProvider>
    </ThemeContext>
  );
}
