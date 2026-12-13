/**
 * Applies the light/dark choice from Settings to native UI (alerts, sheets, tab bars, keyboards).
 * Screens read the effective scheme through the theme; this keeps the system chrome in step.
 */
import { Appearance, Platform } from 'react-native';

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

let started = false;

/** Starts mirroring the setting; applies it as soon as saved settings have loaded. Idempotent. */
export function initAppearance(): void {
  if (started) return;
  started = true;
  const current = useSettings.getState();
  if (current.hydrated) apply(current.appearance);
  useSettings.subscribe((state, previous) => {
    if (!state.hydrated) return;
    if (!previous.hydrated || state.appearance !== previous.appearance) apply(state.appearance);
  });
}
