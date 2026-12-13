/**
 * Haptics with one vocabulary for the whole app, honoring the Haptics setting. Android uses the
 * platform's own effects (they feel native there); iOS uses the Taptic Engine generators.
 */
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { getSettings } from './settings';

type Effect = 'tap' | 'select' | 'toggle' | 'detected' | 'start' | 'success' | 'warning' | 'error';

const ANDROID: Record<Effect, Haptics.AndroidHaptics> = {
  tap: Haptics.AndroidHaptics.Virtual_Key,
  select: Haptics.AndroidHaptics.Segment_Tick,
  toggle: Haptics.AndroidHaptics.Toggle_On,
  detected: Haptics.AndroidHaptics.Clock_Tick,
  start: Haptics.AndroidHaptics.Context_Click,
  success: Haptics.AndroidHaptics.Confirm,
  warning: Haptics.AndroidHaptics.Long_Press,
  error: Haptics.AndroidHaptics.Reject,
};

function play(effect: Effect): void {
  if (!getSettings().haptics || Platform.OS === 'web') return;
  const run = (): Promise<void> => {
    if (Platform.OS === 'android') return Haptics.performAndroidHapticsAsync(ANDROID[effect]);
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
  };
  run().catch(() => undefined);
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
