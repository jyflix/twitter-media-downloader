/**
 * The progress ring (docs/DESIGN.md 6.15): two SVG circles, the track and the fill, turned so that progress starts at
 * the top.
 *
 * | Tone | Where | Center |
 * |---|---|---|
 * | `accent` | Beside a list row | — |
 * | `media` | On a photo or video, in white | The percentage |
 * | `warning` | The rate limit's card | Its icon, as `children` |
 *
 * - Each change of a numeric `progress` glides to the new value. It does so with Reduce Motion too, because progress is
 *   information. A shared value is drawn as it is.
 * - Without `progress`, a short arc turns. With Reduce Motion it is a still `loader-circle` icon.
 * - `done` closes the ring and draws a check in it.
 * - Screen readers skip the ring: what it belongs to says the progress.
 */
import { type ReactNode, useEffect } from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  isSharedValue,
  ReduceMotion,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';

import { easing } from './animation';
import { type Fill, resolveFill } from './color';
import { Icon } from './icon';
import {
  clampProgress,
  displayPercent,
  RING_SPIN_MS,
  type RingSize,
  ringCheck,
  ringDashOffset,
  ringGeometry,
  SPINNER_ARC,
} from './progress';
import { Text } from './text';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);

export type RingTone = 'accent' | 'media' | 'warning';

const TONES: Readonly<Record<RingTone, { track: Fill; fill: Fill }>> = {
  accent: { track: 'progress.track', fill: 'accent.fill' },
  media: { track: { color: 'fixed.player.text', alpha: 0.35 }, fill: 'fixed.player.text' },
  warning: { track: 'status.warningContainer', fill: 'status.warning' },
};

/** The size of the still spinner Reduce Motion gets, by ring size. */
const STATIC_SPINNER = { 20: 20, 32: 28, 36: 28, 64: 40 } as const;

/** How long the check takes to draw. */
const CHECK_DRAW_MS = 160;

export type ProgressRingProps = {
  size: RingSize;
  /** 0–1. Omit for the turning arc. */
  progress?: number | SharedValue<number>;
  /** Default `accent`. */
  tone?: RingTone;
  /** Shows the percentage in the center. Needs a numeric `progress`. */
  showPercent?: boolean;
  /** Closes the ring and draws the check. */
  done?: boolean;
  /** What to show in the center, such as an icon. */
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function ProgressRing({ size, progress, tone = 'accent', showPercent = false, done = false, children, style }: ProgressRingProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const { stroke, radius, circumference } = ringGeometry(size);
  const check = ringCheck(size, stroke);
  const colors = { track: resolveFill(theme, TONES[tone].track), fill: resolveFill(theme, TONES[tone].fill) };
  const external = isSharedValue<number>(progress) ? progress : undefined;
  const target = done ? 1 : typeof progress === 'number' ? clampProgress(progress) : undefined;
  const indeterminate = progress === undefined && !done;

  const value = useSharedValue(target ?? 0);
  const turn = useSharedValue(0);
  const drawn = useSharedValue(done ? 1 : 0);

  useEffect(() => {
    if (target === undefined) return;
    value.set(withTiming(target, { duration: theme.motion.dur.tween, easing: easing.linear, reduceMotion: ReduceMotion.Never }));
  }, [target, value, theme]);

  useEffect(() => {
    if (!indeterminate || motionReduced) {
      cancelAnimation(turn);
      turn.set(0);
      return;
    }
    turn.set(withRepeat(withTiming(1, { duration: RING_SPIN_MS, easing: easing.linear }), -1));
    return () => cancelAnimation(turn);
  }, [indeterminate, motionReduced, turn]);

  useEffect(() => {
    if (!done) drawn.set(0);
    else if (motionReduced) drawn.set(1);
    else drawn.set(withTiming(1, { duration: CHECK_DRAW_MS, easing: easing.standard }));
  }, [done, motionReduced, drawn]);

  const checkLength = check.length;
  const fillProps = useAnimatedProps(() => {
    if (indeterminate) return { strokeDashoffset: 0 };
    // A ring driven from outside closes at once when done; a numeric one tweens to 1 like any other value.
    const p = external ? (done ? 1 : external.get()) : value.get();
    return { strokeDashoffset: ringDashOffset(p, circumference) };
  });
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${-90 + turn.get() * 360}deg` }] }));
  const checkProps = useAnimatedProps(() => ({ strokeDashoffset: checkLength * (1 - drawn.get()) }));

  const percent = showPercent && target !== undefined && !done ? `${displayPercent(target)}%` : null;
  const center = size / 2;

  return (
    <View aria-hidden style={[{ width: size, height: size }, styles.center, style]}>
      {indeterminate && motionReduced ? (
        <Icon name="loader-circle" size={STATIC_SPINNER[size]} colorValue={colors.fill} />
      ) : (
        <Animated.View style={[StyleSheet.absoluteFill, spin]}>
          <Svg width={size} height={size}>
            <Circle cx={center} cy={center} r={radius} stroke={colors.track} strokeWidth={stroke} fill="none" />
            <AnimatedCircle
              cx={center}
              cy={center}
              r={radius}
              stroke={colors.fill}
              strokeWidth={stroke}
              strokeLinecap="round"
              fill="none"
              strokeDasharray={indeterminate ? [circumference * SPINNER_ARC, circumference] : [circumference, circumference]}
              animatedProps={fillProps}
            />
          </Svg>
        </Animated.View>
      )}
      {done ? (
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          <AnimatedPath
            d={check.d}
            stroke={colors.fill}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            strokeDasharray={[checkLength, checkLength]}
            animatedProps={checkProps}
          />
        </Svg>
      ) : null}
      {percent !== null ? (
        <Text role="numeric.s" color={tone === 'media' ? 'fixed.player.text' : 'text.primary'}>
          {percent}
        </Text>
      ) : null}
      {done ? null : children}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
});
