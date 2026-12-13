/**
 * Haptics with one vocabulary for the whole app, honoring the Haptics setting. Android uses the
 * platform's own effects (they feel native there); iOS uses the Taptic Engine generators.
 */
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { getSettings } from './settings';

type Effect = 'tap' | 'select' | 'toggle' | 'detected' | 'start' | 'success' | 'warning' | 'error';

/** Android 11: CONFIRM and REJECT. */
const API_30 = 30;
/** Android 14: SEGMENT_TICK and TOGGLE_ON. */
const API_34 = 34;

/**
 * Android's effect for each haptic on a given API level. expo-haptics rejects an effect the running
 * version doesn't have (`HapticType.addedInSdk`), so older versions get the closest effect they do
 * have (the app supports Android 7, API 24), or the success and error vibration patterns.
 */
function playAndroid(effect: Effect, api: number): Promise<void> {
  const { AndroidHaptics } = Haptics;
  switch (effect) {
    case 'tap':
      return Haptics.performAndroidHapticsAsync(AndroidHaptics.Virtual_Key);
    case 'select':
      return Haptics.performAndroidHapticsAsync(api >= API_34 ? AndroidHaptics.Segment_Tick : AndroidHaptics.Clock_Tick);
    case 'toggle':
      return Haptics.performAndroidHapticsAsync(api >= API_34 ? AndroidHaptics.Toggle_On : AndroidHaptics.Virtual_Key);
    case 'detected':
      return Haptics.performAndroidHapticsAsync(AndroidHaptics.Clock_Tick);
    case 'start':
      return Haptics.performAndroidHapticsAsync(AndroidHaptics.Context_Click);
    case 'success':
      return api >= API_30
        ? Haptics.performAndroidHapticsAsync(AndroidHaptics.Confirm)
        : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    case 'warning':
      return Haptics.performAndroidHapticsAsync(AndroidHaptics.Long_Press);
    case 'error':
      return api >= API_30
        ? Haptics.performAndroidHapticsAsync(AndroidHaptics.Reject)
        : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  }
}

function playIos(effect: Effect): Promise<void> {
  switch (effect) {
    case 'tap':
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    case 'select':
    case 'toggle':
      return Haptics.selectionAsync();
    case 'detected':
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft);
    case 'start':
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    case 'success':
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    case 'warning':
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    case 'error':
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  }
}

function play(effect: Effect): void {
  if (!getSettings().haptics || Platform.OS === 'web') return;
  const played = Platform.OS === 'android' ? playAndroid(effect, Platform.Version) : playIos(effect);
  played.catch(() => undefined);
}

export const haptics = {
  /** Light confirmation for ordinary presses. */
  tap: () => play('tap'),
  /** Moving between options (segmented controls, quality rows, carousel pages). */
  select: () => play('select'),
  toggle: () => play('toggle'),
  /** A valid X link was recognized. */
  detected: () => play('detected'),
  /** A download started. */
  start: () => play('start'),
  success: () => play('success'),
  warning: () => play('warning'),
  error: () => play('error'),
};
