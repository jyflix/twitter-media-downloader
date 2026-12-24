/**
 * The toast and Undo bar (docs/DESIGN.md 6.21, 4.3): `bg.inverse` (never glass), radius 20, at least 52 tall,
 * padding 16 / 14, e2. An optional 20 pt icon, the message (`callout` 500, up to 2 lines) and one action (`callout` 600
 * in `accent.onInverse`, at least 44 × 44). While it has an action, a 2 pt line drains right to left with the
 * countdown; it keeps moving with Reduce Motion, because it carries information (4.5).
 *
 * - Enter: translateY 24 → 0 (`spring.snappy`) and opacity over 160. Exit: opacity to 0 and translateY 0 → 12 over
 *   160 (`ease.exit`), or 120 when another toast replaces it (4.3). Reduce Motion: the 150 ms fade for both.
 * - Undo cross-fades the content (120) to "Restored".
 * - A swipe down or sideways dismisses it and commits. Press-and-hold anywhere on it, or keyboard focus on its
 *   action, pauses the countdown.
 */
import { useEffect } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  type EntryExitAnimationFunction,
  FadeInUp,
  FadeOutDown,
  LayoutAnimationConfig,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { motion, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { EnteringView, easing, fadeIn, fadeOut, Icon, Pressable, Text } from '@/ui';

import { spoken } from '../spoken';
import { dismissToast, holdToast, runToastAction, type ToastView, undoToast } from '../store';
import { countdownFraction, isRunning, remainingMs, TOAST_EXIT_MS, TOAST_REPLACED_EXIT_MS } from '../timing';

/** A swipe that dismisses: this far, or this fast (pt/s). Downward counts from half the distance. */
const SWIPE = { distance: 64, velocity: 700 } as const;
/** The bar fades as it's dragged sideways, to half at this distance. */
const DRAG_FADE = 240;
/** The Undo cross-fade (4.3). */
const CROSS_FADE_MS = motion.dur.micro;

const enter: EntryExitAnimationFunction = () => {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ translateY: 24 }] },
    animations: {
      opacity: withTiming(1, { duration: motion.dur.fast }),
      transform: [{ translateY: withSpring(0, motion.spring.snappy) }],
    },
  };
};

function exitOver(duration: number): EntryExitAnimationFunction {
  return () => {
    'worklet';
    return {
      initialValues: { opacity: 1, transform: [{ translateY: 0 }] },
      animations: {
        opacity: withTiming(0, { duration, easing: easing.exit }),
        transform: [{ translateY: withTiming(12, { duration, easing: easing.exit }) }],
      },
    };
  };
}

// Reanimated on web runs only its presets, and takes a view whose preset has initial values out of the flow when it
// ends: the web preview rises and sinks by the presets' 25 pt, without the spring.
const WEB = Platform.OS === 'web';
const ENTER = WEB ? FadeInUp.duration(motion.dur.fast).easing(easing.enter) : enter;
const EXIT = WEB ? FadeOutDown.duration(TOAST_EXIT_MS).easing(easing.exit) : exitOver(TOAST_EXIT_MS);
const EXIT_REPLACED = WEB ? FadeOutDown.duration(TOAST_REPLACED_EXIT_MS).easing(easing.exit) : exitOver(TOAST_REPLACED_EXIT_MS);

export type UndoBarProps = {
  toast: ToastView;
  /** Another toast replaces this one: it exits in 120 ms (4.3), and takes no touch or screen-reader focus as it goes. */
  replaced?: boolean;
  style?: ViewStyle;
};

export function UndoBar({ toast, replaced = false, style }: UndoBarProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const { id, countdown, action } = toast;
  const line = useSharedValue(1);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);

  // The line follows the store's countdown: it drains while it runs and stops where it is while held.
  useEffect(() => {
    const now = Date.now();
    cancelAnimation(line);
    line.set(countdownFraction(countdown, now));
    if (isRunning(countdown)) {
      line.set(withTiming(0, { duration: remainingMs(countdown, now), easing: easing.linear, reduceMotion: ReduceMotion.Never }));
    }
  }, [countdown, line]);

  const pan = usePanGesture({
    activeOffsetX: [-12, 12],
    activeOffsetY: 12,
    // Upward drags aren't a dismissal; they let the screen behind have the touch.
    failOffsetY: -12,
    onBegin: () => {
      'worklet';
      scheduleOnRN(holdToast, id, 'press', true);
    },
    onUpdate: (event) => {
      'worklet';
      dragX.set(event.translationX);
      dragY.set(Math.max(0, event.translationY));
    },
    onDeactivate: (event) => {
      'worklet';
      const sideways = Math.abs(event.translationX) > SWIPE.distance || Math.abs(event.velocityX) > SWIPE.velocity;
      const down = event.translationY > SWIPE.distance / 2 || event.velocityY > SWIPE.velocity;
      if (!event.canceled && (sideways || down)) {
        // The bar exits from where the finger left it.
        scheduleOnRN(dismissToast, id);
        return;
      }
      dragX.set(withSpring(0, motion.spring.snappy));
      dragY.set(withSpring(0, motion.spring.snappy));
    },
    onFinalize: () => {
      'worklet';
      scheduleOnRN(holdToast, id, 'press', false);
    },
  });

  const dragged = useAnimatedStyle(() => ({
    opacity: 1 - Math.min(0.5, Math.abs(dragX.get()) / (2 * DRAG_FADE)),
    transform: [{ translateX: dragX.get() }, { translateY: dragY.get() }],
  }));
  const drain = useAnimatedStyle(() => ({ transform: [{ scaleX: line.get() }] }));

  const colors = theme.colors;
  return (
    <EnteringView
      entering={motionReduced ? fadeIn(true) : ENTER}
      exiting={motionReduced ? fadeOut(true) : replaced ? EXIT_REPLACED : EXIT}
      pointerEvents={replaced ? 'none' : 'auto'}
      aria-hidden={replaced || undefined}
      style={[styles.slot, style]}
    >
      <GestureDetector gesture={pan}>
        <Animated.View
          style={[
            styles.bar,
            { borderRadius: theme.radius.lg },
            theme.scheme === 'light' ? theme.elevation.e2 : null,
            { backgroundColor: colors.bg.inverse },
            dragged,
          ]}
        >
          <LayoutAnimationConfig skipEntering skipExiting>
            <EnteringView
              key={toast.restored ? 'restored' : 'shown'}
              entering={fadeIn(motionReduced, CROSS_FADE_MS)}
              exiting={fadeOut(motionReduced, CROSS_FADE_MS)}
              style={styles.row}
            >
              {toast.icon ? <Icon name={toast.icon} size={20} color="text.onInverse" /> : null}
              <Text
                role="callout"
                weight={500}
                color="text.onInverse"
                numberOfLines={2}
                accessibilityLabel={spoken(toast.message)}
                style={styles.message}
              >
                {toast.message}
              </Text>
              {action ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={action.accessibilityLabel}
                  onPress={() => (action.undo ? undoToast(id) : runToastAction(id))}
                  onFocus={() => holdToast(id, 'focus', true)}
                  onBlur={() => holdToast(id, 'focus', false)}
                  pressedOpacity={0.6}
                  ripple={false}
                  style={styles.action}
                >
                  <Text role="callout" weight={600} color="accent.onInverse">
                    {action.label}
                  </Text>
                </Pressable>
              ) : null}
            </EnteringView>
          </LayoutAnimationConfig>
          {action ? (
            <View style={styles.track} aria-hidden>
              <Animated.View style={[styles.line, { backgroundColor: colors.accent.onInverse }, drain]} />
            </View>
          ) : null}
        </Animated.View>
      </GestureDetector>
    </EnteringView>
  );
}

const styles = StyleSheet.create({
  slot: { width: '100%' },
  bar: { minHeight: 52, paddingHorizontal: 16, paddingVertical: 14, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  message: { flex: 1 },
  // At least 44 × 44 around the label (6.21), reaching into the bar's padding so the bar stays 52 tall.
  action: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 12,
    marginVertical: -12,
    marginRight: -12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: { position: 'absolute', left: 16, right: 16, bottom: 6, height: 2 },
  line: { flex: 1, borderRadius: 1, transformOrigin: 'left' },
});
