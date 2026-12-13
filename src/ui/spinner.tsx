/**
 * The in-control spinner (docs/DESIGN.md 4.5, 6.15, 9.1): `loader-circle` turning once per 900 ms, linear. With
 * Reduce Motion it stands still, a static `loader-circle` next to the text. Spinners appear only inside the
 * control that is busy; the control carries the label and the busy state.
 */
import { useEffect } from 'react';
import type { ColorValue } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useA11y } from '@/theme/a11y';

import { easing } from './animation';
import type { ThemeColor } from './color';
import { Icon, type IconSize } from './icon';

/** One turn of a spinner or the indeterminate ring (6.15). */
export const SPIN_MS = 900;

export type SpinnerProps = {
  size?: IconSize;
  color?: ThemeColor;
  colorValue?: ColorValue;
};

export function Spinner({ size = 20, color = 'text.primary', colorValue }: SpinnerProps) {
  const motionReduced = useA11y((state) => state.motionReduced);
  const turn = useSharedValue(0);

  useEffect(() => {
    if (motionReduced) {
      cancelAnimation(turn);
      turn.set(0);
      return;
    }
    turn.set(0);
    turn.set(withRepeat(withTiming(1, { duration: SPIN_MS, easing: easing.linear }), -1));
    return () => cancelAnimation(turn);
  }, [motionReduced, turn]);

  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 360}deg` }] }));

  return (
    <Animated.View style={[{ width: size, height: size }, spin]}>
      <Icon name="loader-circle" size={size} color={color} colorValue={colorValue} />
    </Animated.View>
  );
}
