/**
 * App root: gestures, the keyboard, the theme, the splash screen (held until the Save screen has laid out, so the
 * first frame is already right), app-wide services and the last-resort error screens.
 *
 * The wrap order is GestureHandlerRootView › KeyboardProvider › AppThemeProvider, which holds expo-router's
 * ThemeProvider › Stack (docs/DESIGN.md 2.2). The sheets' presentations are in src/features/shell/route-options.ts.
 */
import '@/features/transfers/transfer-announcer';

import { Stack, useGlobalSearchParams, usePathname } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Appearance, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';

import { AppErrorScreen, ScreenErrorScreen } from '@/components/app-error';
import { throwIfMockAppCrash } from '@/core/dev-aids';
import { initDownloads } from '@/core/downloads';
import { removeLegacyKeys } from '@/core/persist';
import { canHideSplash, useSaveLaidOut } from '@/features/save/screen/splash';
import { sheetBackground, sheetOptions } from '@/features/shell/route-options';
import { routePlatform } from '@/features/shell/route-platform';
import { useTheme } from '@/theme';
import { AppThemeProvider, paintRootBackground } from '@/theme/theme-root';
import { LiveAnnouncer, useMaterial } from '@/ui';

export { AppErrorScreen as ErrorBoundary };

export const unstable_settings = {
  // Save is always under a sheet, so one opened from a deep link closes onto it.
  anchor: 'index',
  // A screen that fails to draw shows a retry screen without taking the navigation down with it.
  screenErrorBoundary: ScreenErrorScreen,
};

SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: true, duration: 250 });
// The root view shows behind keyboard and modal transitions, so it gets the canvas before the first frame (11.8).
paintRootBackground(Appearance.getColorScheme() === 'dark' ? 'dark' : 'light');

/** Show the app after this long even if the Save screen hasn't laid out. */
const SPLASH_TIMEOUT_MS = 2500;

export default function RootLayout() {
  const [timedOut, setTimedOut] = useState(false);
  const saveLaidOut = useSaveLaidOut();
  const onSave = usePathname() === '/';

  useEffect(() => {
    initDownloads();
    void removeLegacyKeys();
    const timer = setTimeout(() => setTimedOut(true), SPLASH_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  // The splash stays until the Save screen's first layout, so the first frame the user sees is laid out (docs/DESIGN.md
  // 4.3); an app opened on a sheet shows at once. The cap still applies.
  const hideSplash = canHideSplash({ saveLaidOut, onSave, timedOut });
  useEffect(() => {
    if (hideSplash) SplashScreen.hide();
  }, [hideSplash]);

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

/** Save and its sheets (2.2, 11.3), then the app's live region (12.2). */
function RootStack() {
  const theme = useTheme();
  const material = useMaterial();
  const sheet = sheetBackground(material.kind, theme.colors.bg.elevated);
  const fitSheet = sheetOptions('fit', routePlatform, sheet);

  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="quality" options={fitSheet} />
        <Stack.Screen name="transfers" options={sheetOptions('transfers', routePlatform, sheet)} />
        <Stack.Screen name="share-help" options={fitSheet} />
      </Stack>
      <LiveAnnouncer />
      <MockAppCrash />
    </>
  );
}

/** `?crash=app` in mock builds (16.2): a child that throws, so the app-level crash screen shows. */
function MockAppCrash() {
  const { crash } = useGlobalSearchParams<{ crash?: string | string[] }>();
  throwIfMockAppCrash(crash);
  return null;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
