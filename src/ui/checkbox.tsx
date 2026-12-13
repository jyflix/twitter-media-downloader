/**
 * Checkbox for list select mode (docs/DESIGN.md 6.29): a 24 pt circle in a 44 pt hit area. Selected is
 * `accent.fill` with a 14 pt `check` (stroke 3) in `accent.on`, which pops in with `spring.pop` (a plain fade with
 * Reduce Motion); unselected is a 1.5 pt `line.strong` ring.
 *
 * In a selectable row the row carries the label and the `checkbox` role, and this draws only the circle. Given
 * `onPress` and an `accessibilityLabel`, it is its own `checkbox` control.
 */
import { useEffect } from 'react';
import { type GestureResponderEvent, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';

import { REDUCED_FADE_MS } from './animation';
import { Icon } from './icon';
import { CHECKBOX } from './metrics';
import { Pressable } from './pressable';

export type CheckboxProps = {
  checked: boolean;
  onPress?: (event: GestureResponderEvent) => void;
  /** Required with `onPress`. */
  accessibilityLabel?: string;
  disabled?: boolean;
};

export function Checkbox({ checked, onPress, accessibilityLabel, disabled = false }: CheckboxProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const on = useSharedValue(checked ? 1 : 0);

  useEffect(() => {
    // The pop overshoots on the way in only; unchecking just fades.
    if (checked && !motionReduced) on.set(withSpring(1, theme.motion.spring.pop));
    else on.set(withTiming(checked ? 1 : 0, { duration: motionReduced ? REDUCED_FADE_MS : theme.motion.dur.micro }));
  }, [checked, motionReduced, on, theme]);

  const disc = useAnimatedStyle(() => ({ opacity: Math.min(1, on.get()), transform: [{ scale: on.get() }] }));

  const circle = (
    <View style={[styles.circle, { borderColor: theme.colors.line.strong }]}>
      <Animated.View style={[styles.circle, styles.disc, { backgroundColor: theme.colors.accent.fill }, disc]}>
        <Icon name="check" size={14} strokeWidth={CHECKBOX.checkStroke} color="accent.on" />
      </Animated.View>
    </View>
  );

  if (!onPress) {
    return (
      <View style={styles.hit} accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {circle}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked, disabled }}
      onPress={onPress}
      disabled={disabled}
      ripple="field"
      rippleRadius={CHECKBOX.hit / 2}
      style={[styles.hit, styles.round]}
    >
      {circle}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hit: { width: CHECKBOX.hit, height: CHECKBOX.hit, alignItems: 'center', justifyContent: 'center' },
  round: { borderRadius: CHECKBOX.hit / 2 },
  circle: { width: CHECKBOX.size, height: CHECKBOX.size, borderRadius: CHECKBOX.size / 2, borderWidth: CHECKBOX.ring },
  // Covers the ring: positioned over the outer circle's border box, not inside it.
  disc: { position: 'absolute', top: -CHECKBOX.ring, left: -CHECKBOX.ring, borderWidth: 0, alignItems: 'center', justifyContent: 'center' },
});
