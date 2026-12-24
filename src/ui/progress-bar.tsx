/**
 * The thin progress bar (docs/DESIGN.md 6.15).
 *
 * - Each change of `progress` glides to the new value. It does so with Reduce Motion too, because progress is
 *   information.
 * - Without `progress`, a short segment sweeps across. With Reduce Motion it stands still in the middle.
 * - `tone="frozen"` is what a failed download kept.
 * - Screen readers skip the bar: the text beside it says the same.
 */
import { useEffect } from 'react';
import { type LayoutChangeEvent, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';

import { easing } from './animation';
import { barOffset, clampProgress, SWEEP_SEGMENT, sweepOffset } from './progress';

export type ProgressBarProps = {
  /** 0–1. Omit for the indeterminate sweep. */
  progress?: number;
  /** Default `accent`. */
  tone?: 'accent' | 'frozen';
  style?: StyleProp<ViewStyle>;
};

export function ProgressBar({ progress, tone = 'accent', style }: ProgressBarProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const target = progress === undefined ? undefined : clampProgress(progress);
  const indeterminate = target === undefined;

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
    else x = barOffset(value.get(), w);
    // Hidden until measured: at width 0 the full-width fill would flash in full.
    return { opacity: w > 0 ? 1 : 0, transform: [{ translateX: x }] };
  });

  const onLayout = (event: LayoutChangeEvent) => width.set(event.nativeEvent.layout.width);
  const fill = tone === 'frozen' ? theme.colors.progress.frozen : theme.colors.accent.fill;

  return (
    <View onLayout={onLayout} aria-hidden style={[styles.track, { backgroundColor: theme.colors.progress.track }, style]}>
      <Animated.View style={[styles.fill, indeterminate ? styles.segment : null, { backgroundColor: fill }, fillStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, bottom: 0, left: 0, width: '100%', borderRadius: 2 },
  segment: { width: `${SWEEP_SEGMENT * 100}%` },
});
