/**
 * Last-resort error screens. They render when a screen (or the whole app) throws while drawing, so
 * they depend on nothing but React Native: no theme, fonts or stores that could be what failed.
 */
import type { ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';

const COPY = {
  title: 'Something went wrong',
  appBody: 'X Video hit an unexpected problem. Your saved videos are safe.',
  screenBody: 'This screen hit an unexpected problem. Your saved videos are safe.',
  retry: 'Try again',
};

function ErrorScreen({ error, retry, body }: ErrorBoundaryProps & { body: string }) {
  const dark = useColorScheme() === 'dark';

  useEffect(() => {
    console.error(error);
    // If the root failed before its first frame, the splash screen is still up: reveal this screen.
    SplashScreen.hide();
  }, [error]);

  return (
    <View style={[styles.root, { backgroundColor: dark ? '#000000' : '#FFFFFF' }]} accessibilityRole="alert">
      <Text style={[styles.title, { color: dark ? '#FFFFFF' : '#000000' }]}>{COPY.title}</Text>
      <Text style={[styles.body, { color: dark ? '#A1A1A6' : '#5C5C61' }]}>{body}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={retry}
        style={({ pressed }) => [styles.button, { backgroundColor: dark ? '#FFFFFF' : '#000000', opacity: pressed ? 0.7 : 1 }]}
      >
        <Text style={[styles.buttonLabel, { color: dark ? '#000000' : '#FFFFFF' }]}>{COPY.retry}</Text>
      </Pressable>
      {__DEV__ ? (
        <Text selectable style={[styles.detail, { color: dark ? '#A1A1A6' : '#5C5C61' }]}>
          {error.message}
        </Text>
      ) : null}
    </View>
  );
}

/** Replaces the whole app when the root layout itself fails. */
export function AppErrorScreen(props: ErrorBoundaryProps) {
  return <ErrorScreen {...props} body={COPY.appBody} />;
}

/** Replaces one screen and keeps the navigation around it usable. */
export function ScreenErrorScreen(props: ErrorBoundaryProps) {
  return <ErrorScreen {...props} body={COPY.screenBody} />;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
  },
  body: {
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    maxWidth: 340,
  },
  button: {
    marginTop: 12,
    minHeight: 48,
    minWidth: 160,
    paddingHorizontal: 24,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLabel: {
    fontSize: 17,
    fontWeight: '600',
  },
  detail: {
    marginTop: 16,
    fontSize: 12,
    textAlign: 'center',
  },
});
