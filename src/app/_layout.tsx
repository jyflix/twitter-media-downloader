/**
 * The app's root: the providers, the splash screen, the services that run for the whole app, and the two crash screens.
 * What the quality sheet looks like as a route is in src/features/shell/route-options.ts.
 */
// Speaks up when a save ends that is no longer on the screen.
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
import { giveUpHistory, startHistory, useHistory } from '@/core/history';
import { removeLegacyKeys } from '@/core/persist';
import { canHideSplash, useLaidOut } from '@/features/save/screen/splash';
import { HiddenPages } from '@/features/shell/components/hidden-pages';
import { sheetBackground, sheetOptions } from '@/features/shell/route-options';
import { routePlatform } from '@/features/shell/route-platform';
import { giveUpTour, startTour, useTour } from '@/features/tour/store';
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
paintRootBackground(Appearance.getColorScheme() === 'dark' ? 'dark' : 'light');
// As the app loads, so that it's known as early as possible which screen comes first and what it lists.
void startTour();
startHistory();

/** Show the app after this long, whatever it still waits for. */
const SPLASH_TIMEOUT_MS = 2500;

export default function RootLayout() {
  const [timedOut, setTimedOut] = useState(false);
  const laidOut = useLaidOut();
  const tour = useTour((state) => state.phase);
  const history = useHistory((state) => state.loaded);
  const onSave = usePathname() === '/';

  useEffect(() => {
    initDownloads();
    void removeLegacyKeys();
    const timer = setTimeout(() => {
      giveUpTour();
      giveUpHistory();
      setTimedOut(true);
    }, SPLASH_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, []);

  // The splash stays until the first screen has laid out, the Save screen or the tour, so nothing jumps into place in
  // the first frame, but never longer than SPLASH_TIMEOUT_MS. An app that opens on the sheet shows at once.
  const hideSplash = canHideSplash({ laidOut, tour, history, onSave, timedOut });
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

/** The app's two routes, between the web pages the engine loads out of sight and the live region for screen readers. */
function RootStack() {
  const theme = useTheme();
  const material = useMaterial();
  const sheet = sheetBackground(material.kind, theme.colors.bg.elevated);

  return (
    <>
      {/* An iPhone Duo can move the status bar into a rail at the side. It stays at the top, as on other phones. */}
      <StatusBar style="auto" verticalBarBehaviorIOS="disabled" />
      <HiddenPages />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="quality" options={sheetOptions(routePlatform, sheet)} />
      </Stack>
      <LiveAnnouncer />
      <MockAppCrash />
    </>
  );
}

/** Throws on `?crash=app` in builds with the mock engine, to show the app's crash screen. */
function MockAppCrash() {
  const { crash } = useGlobalSearchParams<{ crash?: string | string[] }>();
  throwIfMockAppCrash(crash);
  return null;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
