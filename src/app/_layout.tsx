/**
 * App root: gestures, the keyboard, the theme, the splash screen (held until saved settings and the library have
 * loaded, so the first frame is already right), app-wide services and the last-resort error screens.
 *
 * The wrap order is GestureHandlerRootView › KeyboardProvider › AppThemeProvider, which holds expo-router's
 * ThemeProvider › Stack (docs/DESIGN.md 2.2). The modals' presentations are in src/features/shell/route-options.ts.
 */
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Appearance, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { AppErrorScreen, ScreenErrorScreen } from '@/components/app-error';
import { initAppearance } from '@/core/appearance';
import { initDownloads } from '@/core/downloads';
import { useLibrary } from '@/core/library';
import { useSettings } from '@/core/settings';
import { playerOptions, sheetBackground, sheetOptions } from '@/features/shell/route-options';
import { routePlatform } from '@/features/shell/route-platform';
import { useTheme } from '@/theme';
import { AppThemeProvider, paintRootBackground } from '@/theme/theme-root';
import { LiveAnnouncer, useMaterial } from '@/ui';

export { AppErrorScreen as ErrorBoundary };

export const unstable_settings = {
  // The tabs are always under a modal, so one opened from a deep link closes onto them.
  anchor: '(tabs)',
  // A screen that fails to draw shows a retry screen without taking the navigation down with it.
  screenErrorBoundary: ScreenErrorScreen,
};

SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: true, duration: 250 });
initAppearance();
// The root view shows behind keyboard and modal transitions, so it gets the canvas before the first frame (11.8).
paintRootBackground(Appearance.getColorScheme() === 'dark' ? 'dark' : 'light');

/** Show the app after this long even if storage is slow; the defaults make a fine first frame. */
const SPLASH_TIMEOUT_MS = 2500;

function useReady(): boolean {
  const settingsLoaded = useSettings((state) => state.hydrated);
  const libraryLoaded = useLibrary((state) => state.hydrated);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), SPLASH_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  return (settingsLoaded && libraryLoaded) || timedOut;
}

export default function RootLayout() {
  const ready = useReady();

  useEffect(() => {
    initDownloads();
  }, []);

  useEffect(() => {
    if (ready) SplashScreen.hide();
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={styles.root}>
      <KeyboardProvider>
        <AppThemeProvider>
          <RootStack />
        </AppThemeProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

/** The tabs, the Player and the sheets (2.2, 11.3), then the app's live region (12.2). */
function RootStack() {
  const theme = useTheme();
  const material = useMaterial();
  const sheet = sheetBackground(material.kind, theme.colors.bg.elevated);
  const fitSheet = sheetOptions('fit', routePlatform, sheet);

  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="player/[id]" options={playerOptions(routePlatform, theme.fixed.player.bg)} />
        <Stack.Screen name="quality" options={fitSheet} />
        <Stack.Screen name="transfers" options={sheetOptions('transfers', routePlatform, sheet)} />
        <Stack.Screen name="details/[id]" options={fitSheet} />
        <Stack.Screen name="share-help" options={fitSheet} />
      </Stack>
      <LiveAnnouncer />
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
