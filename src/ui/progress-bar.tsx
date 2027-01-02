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
import Animated, {
  cancelAnimation,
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
  const target = progress === undefined ? undefined : clampProgress(progress);
  const width = useSharedValue(0);
  const value = useSharedValue(target ?? 0);

  useEffect(() => {
    if (target !== undefined) {
      value.set(withTiming(target, { duration: theme.motion.dur.tween, easing: easing.linear, reduceMotion: ReduceMotion.Never }));
    }
  }, [target, value, theme]);

  const onLayout = (event: LayoutChangeEvent) => width.set(event.nativeEvent.layout.width);
  const color = tone === 'frozen' ? theme.colors.progress.frozen : theme.colors.accent.fill;

  // Two parts, not one that changes its width: the new width can show a frame before the new position does, and for
  // that frame the bar would look almost full.
  return (
    <View onLayout={onLayout} aria-hidden style={[styles.track, { backgroundColor: theme.colors.progress.track }, style]}>
      {target === undefined ? <Segment width={width} color={color} /> : <Fill width={width} value={value} color={color} />}
    </View>
  );
}

type PartProps = {
  /** The track's width; 0 until it's measured, and nothing shows until then: at 0 the fill would flash in full. */
  width: SharedValue<number>;
  color: string;
};

/** As wide as the track, and moved left by what's missing. */
function Fill({ width, value, color }: PartProps & { value: SharedValue<number> }) {
  const placed = useAnimatedStyle(() => {
    const w = width.get();
    return { opacity: w > 0 ? 1 : 0, transform: [{ translateX: barOffset(value.get(), w) }] };
  });
  return <Animated.View style={[styles.fill, { backgroundColor: color }, placed]} />;
}

/** The short segment that sweeps across while the size isn't known. */
function Segment({ width, color }: PartProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const sweep = useSharedValue(0);

  useEffect(() => {
    if (motionReduced) return;
    sweep.set(0);
    sweep.set(withRepeat(withTiming(1, { duration: theme.motion.dur.shimmer, easing: easing.linear }), -1));
    return () => cancelAnimation(sweep);
  }, [motionReduced, sweep, theme]);

  const placed = useAnimatedStyle(() => {
    const w = width.get();
    const x = motionReduced ? ((1 - SWEEP_SEGMENT) / 2) * w : sweepOffset(sweep.get(), w);
    return { opacity: w > 0 ? 1 : 0, transform: [{ translateX: x }] };
  });
  return <Animated.View style={[styles.fill, styles.segment, { backgroundColor: color }, placed]} />;
}

const styles = StyleSheet.create({
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { position: 'absolute', top: 0, bottom: 0, left: 0, width: '100%', borderRadius: 2 },
  segment: { width: `${SWEEP_SEGMENT * 100}%` },
});
