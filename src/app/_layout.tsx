/**
 * App root: gestures, the splash screen (held until saved settings and the library have loaded, so
 * the first frame is already right), app-wide services and the last-resort error screens.
 */
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AppErrorScreen, ScreenErrorScreen } from '@/components/app-error';
import { initAppearance } from '@/core/appearance';
import { initDownloads } from '@/core/downloads';
import { useLibrary } from '@/core/library';
import { useSettings } from '@/core/settings';
import { AppThemeProvider } from '@/theme/theme-root';

export { AppErrorScreen as ErrorBoundary };

export const unstable_settings = {
  // A screen that fails to draw shows a retry screen without taking the navigation down with it.
  screenErrorBoundary: ScreenErrorScreen,
};

SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: true, duration: 250 });
initAppearance();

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
      <AppThemeProvider>
        <StatusBar style="auto" />
        <Stack screenOptions={{ headerShown: false }} />
      </AppThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
