/**
 * The thin ProgressBar (docs/DESIGN.md 6.15): 4 pt tall, radius 2, a `progress.track` track.
 *
 * - The fill is transform-only: a full-width bar inside the clipped track, moved left by (1 − p) × W.
 * - `progress` is a number (each change tweens over `dur.tween`, linear) or a shared value the caller drives on the
 *   UI thread. The tween runs with Reduce Motion too: progress carries information (4.5).
 * - Without `progress` it is indeterminate: a 30% segment sweeps across every 1200 ms, linear. With Reduce Motion
 *   it is a static 30% segment in the middle.
 * - `tone="frozen"` is the bytes kept by a failed transfer, in `progress.frozen` (6.3).
 * - Decorative unless it has an `accessibilityLabel`; then it is a `progressbar` with its value in percent. The value
 *   and the hiding go through the `aria-*` props, which React Native maps and React Native Web keeps (12.1).
 */
import { useEffect } from 'react';
import { type AccessibilityValue, type LayoutChangeEvent, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  isSharedValue,
  ReduceMotion,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';

import { easing } from './animation';
import { barOffset, clampProgress, displayPercent, SWEEP_SEGMENT, sweepOffset } from './progress';

export type ProgressBarProps = {
  /** 0–1. Omit for the indeterminate sweep. */
  progress?: number | SharedValue<number>;
  /** Default `accent`. */
  tone?: 'accent' | 'frozen';
  /** Makes the bar a `progressbar` element. */
  accessibilityLabel?: string;
  /** Overrides the spoken value, which is the percentage of a numeric `progress`. */
  accessibilityValue?: AccessibilityValue;
  style?: StyleProp<ViewStyle>;
};

export function ProgressBar({ progress, tone = 'accent', accessibilityLabel, accessibilityValue, style }: ProgressBarProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const external = isSharedValue<number>(progress) ? progress : undefined;
  const target = typeof progress === 'number' ? clampProgress(progress) : undefined;
  const indeterminate = progress === undefined;

  const width = useSharedValue(0);
  const value = useSharedValue(target ?? 0);
  const sweep = useSharedValue(0);

  useEffect(() => {
    if (target !== undefined) {
      value.set(withTiming(target, { duration: theme.motion.dur.tween, easing: easing.linear, reduceMotion: ReduceMotion.Never }));
    }
  }, [target, value, theme]);

  useEffect(() => {
    if (!indeterminate || motionReduced) {
      cancelAnimation(sweep);
      return;
    }
    sweep.set(0);
    sweep.set(withRepeat(withTiming(1, { duration: theme.motion.dur.shimmer, easing: easing.linear }), -1));
    return () => cancelAnimation(sweep);
  }, [indeterminate, motionReduced, sweep, theme]);

  const fillStyle = useAnimatedStyle(() => {
    const w = width.get();
    let x: number;
    if (indeterminate) x = motionReduced ? ((1 - SWEEP_SEGMENT) / 2) * w : sweepOffset(sweep.get(), w);
    else x = barOffset(external ? external.get() : value.get(), w);
    // Hidden until measured: at width 0 the full-width fill would flash in full.
    return { opacity: w > 0 ? 1 : 0, transform: [{ translateX: x }] };
  });

  const onLayout = (event: LayoutChangeEvent) => width.set(event.nativeEvent.layout.width);
  const fill = tone === 'frozen' ? theme.colors.progress.frozen : theme.colors.accent.fill;
  const labeled = accessibilityLabel !== undefined;
  const spoken = labeled
    ? (accessibilityValue ?? (target !== undefined ? { min: 0, max: 100, now: displayPercent(target) } : undefined))
    : undefined;

  return (
    <View
      onLayout={onLayout}
      accessible={labeled}
      accessibilityRole={labeled ? 'progressbar' : undefined}
      accessibilityLabel={accessibilityLabel}
      aria-valuemin={spoken?.min}
      aria-valuemax={spoken?.max}
      aria-valuenow={spoken?.now}
      aria-valuetext={spoken?.text}
      aria-hidden={!labeled}
      importantForAccessibility={labeled ? 'yes' : undefined}
      style={[styles.track, { backgroundColor: theme.colors.progress.track }, style]}
    >
      <Animated.View style={[styles.fill, indeterminate ? styles.segment : null, { backgroundColor: fill }, fillStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, bottom: 0, left: 0, width: '100%', borderRadius: 2 },
  segment: { width: `${SWEEP_SEGMENT * 100}%` },
});
