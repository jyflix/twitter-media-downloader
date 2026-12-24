/**
 * A turning `loader-circle` (docs/DESIGN.md 6), only for use inside the control that is busy, which carries the label
 * and the busy state. With Reduce Motion it stands still.
 */
import { useEffect } from 'react';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useA11y } from '@/theme/a11y';

import { easing } from './animation';
import type { ThemeColor } from './color';
import { Icon, type IconSize } from './icon';
import { SPIN_MS } from './metrics';

export type SpinnerProps = {
  size?: IconSize;
  color?: ThemeColor;
};

export function Spinner({ size = 20, color = 'text.primary' }: SpinnerProps) {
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
      <Icon name="loader-circle" size={size} color={color} />
    </Animated.View>
  );
}
