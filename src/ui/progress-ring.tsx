/**
 * The ring around the rate limit's disc (docs/DESIGN.md 6.15, 8.2): two SVG circles, the track and the fill, turned so
 * that `progress` starts at the top. Whoever moves `progress` animates it. Screen readers skip the ring: the card says how
 * long the wait is.
 */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedProps } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { useTheme } from '@/theme';

import { ringDashOffset } from './progress';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const SIZE = 64;
const STROKE = 3;
/** Inset by half the stroke, so nothing is clipped. */
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export type ProgressRingProps = {
  /** 0–1. */
  progress: SharedValue<number>;
  /** What to show in the center: the card's icon. */
  children?: ReactNode;
};

export function ProgressRing({ progress, children }: ProgressRingProps) {
  const { status } = useTheme().colors;
  const fillProps = useAnimatedProps(() => ({ strokeDashoffset: ringDashOffset(progress.get(), CIRCUMFERENCE) }));

  return (
    <View aria-hidden style={styles.box}>
      <View style={[StyleSheet.absoluteFill, styles.fromTop]}>
        <Svg width={SIZE} height={SIZE}>
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} stroke={status.warningContainer} strokeWidth={STROKE} fill="none" />
          <AnimatedCircle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            stroke={status.warning}
            strokeWidth={STROKE}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={[CIRCUMFERENCE, CIRCUMFERENCE]}
            animatedProps={fillProps}
          />
        </Svg>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  fromTop: { transform: [{ rotate: '-90deg' }] },
});
