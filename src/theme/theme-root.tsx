/**
 * `AppThemeProvider`: picks the theme by the system's appearance and contrast, and keeps what lives outside our own
 * components in step with it: expo-router's theme, the color behind the app, and Reanimated.
 *
 * `<ReducedMotionConfig>` makes every animation left on `ReduceMotion.System` follow `useA11y` live. In development
 * Reanimated warns that the setting is overwritten; that warning is expected.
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

// Start reading the accessibility settings as the app loads, so the answers are there as early as possible.
initA11y();

/** This device, for the tokens that depend on it. */
export const themePlatform: ThemePlatform =
  Platform.OS === 'android' ? { os: 'android', androidApi: Platform.Version } : { os: Platform.OS === 'ios' ? 'ios' : 'web' };

/**
 * Paints the root view, which shows behind keyboard and modal transitions, so they don't flash white in dark mode. The
 * root layout calls it before the first frame; `AppThemeProvider` calls it whenever the scheme or contrast changes.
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
