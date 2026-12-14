/**
 * ProgressRing (docs/DESIGN.md 6.15): two SVG circles turned −90° so progress starts at 12 o'clock, with round
 * caps. The fill's `strokeDashoffset` is driven by `useAnimatedProps`.
 *
 * | Size | Stroke | Tone | Track | Fill | Center |
 * |---|---|---|---|---|---|
 * | 20 | 2.5 | `accent` | `progress.track` | `accent.fill` | — |
 * | 32 | 3 | `accent` | `progress.track` | `accent.fill` | optional percentage |
 * | 36 | 3 | `media` | white at 0.35 | white | the percentage, white |
 * | 64 | 3 | `warning` | `status.warningContainer` | `status.warning` | `children` (the icon) |
 *
 * - A numeric `progress` tweens over `dur.tween` (or `duration`, for countdown drains), linear; it keeps running
 *   with Reduce Motion because it carries information (4.5). A shared value is used as it is.
 * - Without `progress` it is indeterminate: a 25% arc turning every 900 ms. With Reduce Motion that becomes a
 *   static `loader-circle`.
 * - `done` closes the ring and draws a check in it over 160 ms; with Reduce Motion the check shows without drawing.
 * - Decorative unless it has an `accessibilityLabel`. Its value, busy state and hiding go through the `aria-*` props,
 *   which React Native maps to the native ones and React Native Web keeps (12.1).
 */
import { type ReactNode, useEffect } from 'react';
import { type AccessibilityValue, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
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

/** The static spinner of Reduce Motion, sized to the ring. */
const STATIC_SPINNER = { 20: 20, 32: 28, 36: 28, 64: 40 } as const;

/** The check's draw (6.15). */
const CHECK_DRAW_MS = 160;

export type ProgressRingProps = {
  size: RingSize;
  /** 0–1. Omit for the indeterminate spinner. */
  progress?: number | SharedValue<number>;
  /** Default `accent`. */
  tone?: RingTone;
  /** The tween for a numeric `progress`, in ms. Default `dur.tween`. */
  duration?: number;
  /** Shows the percentage in the center (`numeric.s`): the 32 and 36 rings. Needs a numeric `progress`. */
  showPercent?: boolean;
  /** Closes the ring and draws the check. */
  done?: boolean;
  /** Center content, such as the rate-limit disc's icon. */
  children?: ReactNode;
  /** Makes the ring a `progressbar` element. */
  accessibilityLabel?: string;
  accessibilityValue?: AccessibilityValue;
  style?: StyleProp<ViewStyle>;
};

export function ProgressRing({
  size,
  progress,
  tone = 'accent',
  duration,
  showPercent = false,
  done = false,
  children,
  accessibilityLabel,
  accessibilityValue,
  style,
}: ProgressRingProps) {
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
    const tween = duration ?? theme.motion.dur.tween;
    value.set(withTiming(target, { duration: tween, easing: easing.linear, reduceMotion: ReduceMotion.Never }));
  }, [target, duration, value, theme]);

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

  const labeled = accessibilityLabel !== undefined;
  const percent = showPercent && target !== undefined && !done ? `${displayPercent(target)}%` : null;
  const center = size / 2;
  const spoken = labeled
    ? (accessibilityValue ?? (target !== undefined ? { min: 0, max: 100, now: displayPercent(target) } : undefined))
    : undefined;

  return (
    <View
      accessible={labeled}
      accessibilityRole={labeled ? 'progressbar' : undefined}
      accessibilityLabel={accessibilityLabel}
      aria-valuemin={spoken?.min}
      aria-valuemax={spoken?.max}
      aria-valuenow={spoken?.now}
      aria-valuetext={spoken?.text}
      aria-busy={labeled && indeterminate ? true : undefined}
      aria-hidden={!labeled}
      importantForAccessibility={labeled ? 'yes' : undefined}
      style={[{ width: size, height: size }, styles.center, style]}
    >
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
