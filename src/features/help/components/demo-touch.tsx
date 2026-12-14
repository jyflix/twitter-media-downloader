/**
 * The finger in the illustration (docs/DESIGN.md 6.28.1): a soft circle that grows in on what it presses, holds,
 * then widens and fades as it lifts, like a touch ripple. It sits above both scenes. A white translucent disc with a
 * thin ink edge shows on every surface it lands on, light or dark: the white card, X Video's ink tile and either
 * theme's primary button.
 */
import { StyleSheet } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { useTheme } from '@/theme';
import { withAlpha } from '@/ui';

import { touchAt } from '../loop';

export type DemoTouchProps = { clock: SharedValue<number> };

const SIZE = 32;

export function DemoTouch({ clock }: DemoTouchProps) {
  const theme = useTheme();
  const look = useAnimatedStyle(() => {
    const touch = touchAt(clock.get());
    return {
      opacity: touch.opacity,
      transform: [{ translateX: touch.x - SIZE / 2 }, { translateY: touch.y - SIZE / 2 }, { scale: touch.scale }],
    };
  });

  return (
    <Animated.View
      style={[
        styles.touch,
        { backgroundColor: withAlpha(theme.fixed.player.text, 0.5), borderColor: withAlpha(theme.fixed.brand.ink, 0.35) },
        look,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  touch: { position: 'absolute', left: 0, top: 0, width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 1.5 },
});
