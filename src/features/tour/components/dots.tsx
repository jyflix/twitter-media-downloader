/**
 * Where the tour is (docs/DESIGN.md 7.10): a dot for each step, and a longer one that moves along them with the finger.
 * The dots after it make room for it. Hidden from screen readers, which have it from the step itself.
 */
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle, useDerivedValue } from 'react-native-reanimated';

import { useTheme } from '@/theme';

import type { TourStep } from '../steps';

const DOT = 8;
/** From one dot to the next. */
const PITCH = 16;
/** The longer one. */
const ACTIVE = 20;

export type DotsProps = {
  steps: readonly TourStep[];
  /** Where the steps are: 0.5 is halfway from the first to the second. */
  position: SharedValue<number>;
  /** Nothing may slide (Reduce Motion): the long one changes its place at once. */
  jumps: boolean;
};

export function Dots({ steps, position, jumps }: DotsProps) {
  const theme = useTheme();
  const at = useDerivedValue(() => (jumps ? Math.round(position.get()) : position.get()));
  const active = useAnimatedStyle(() => ({ transform: [{ translateX: at.get() * PITCH }] }));
  return (
    <View aria-hidden style={[styles.dots, { width: (steps.length - 1) * PITCH + ACTIVE }]}>
      {steps.map((step, index) => (
        <Dot key={step.scene} index={index} at={at} />
      ))}
      <Animated.View style={[styles.dot, styles.active, { backgroundColor: theme.colors.accent.fill }, active]} />
    </View>
  );
}

function Dot({ index, at }: { index: number; at: SharedValue<number> }) {
  const theme = useTheme();
  const place = useAnimatedStyle(() => {
    const aside = Math.min(1, Math.max(0, index - at.get()));
    return { transform: [{ translateX: index * PITCH + aside * (ACTIVE - DOT) }] };
  });
  return <Animated.View style={[styles.dot, { backgroundColor: theme.colors.line.strong }, place]} />;
}

const styles = StyleSheet.create({
  dots: { height: DOT, direction: 'ltr' },
  dot: { position: 'absolute', left: 0, top: 0, width: DOT, height: DOT, borderRadius: DOT / 2 },
  active: { width: ACTIVE },
});
