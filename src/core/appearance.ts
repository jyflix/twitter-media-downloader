/**
 * Applies the light/dark choice from Settings to native UI (alerts, sheets, tab bars, keyboards).
 * Screens read the effective scheme through the theme; this keeps the system chrome in step.
 */
import { Appearance, AppState, Platform } from 'react-native';

import { type AppearancePreference, useSettings } from './settings';

function apply(preference: AppearancePreference): void {
  // The web preview has no native chrome to override; the theme handles it there.
  if (Platform.OS === 'web') return;
  try {
    Appearance.setColorScheme(preference === 'system' ? 'auto' : preference);
  } catch {
    // Unsupported on this platform version: keep following the system.
  }
}

/**
 * Applies the saved choice again (once settings have loaded). On Android, expo-system-ui resets the
 * app to follow the system every time MainActivity is created, and the activity can be recreated
 * while JS keeps running (a configuration change it doesn't handle), so `initAppearance` calls this
 * whenever the app becomes active, which follows every creation. Cheap when nothing changed: the
 * native side ignores a repeated mode.
 */
export function reapplyAppearance(): void {
  const { hydrated, appearance } = useSettings.getState();
  if (hydrated) apply(appearance);
}

let started = false;

/** Starts mirroring the setting; applies it as soon as saved settings have loaded. Idempotent. */
export function initAppearance(): void {
  if (started) return;
  started = true;
  if (Platform.OS === 'web') return;
  reapplyAppearance();
  useSettings.subscribe((state, previous) => {
    if (!state.hydrated) return;
    if (!previous.hydrated || state.appearance !== previous.appearance) apply(state.appearance);
  });
  try {
    AppState.addEventListener('change', (status) => {
      if (status === 'active') reapplyAppearance();
    });
  } catch {
    // AppState unavailable: the choice is still applied when this runs at startup and whenever it changes.
  }
}
