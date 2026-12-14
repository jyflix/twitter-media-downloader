/**
 * DockKeyboardView (docs/DESIGN.md 14.1, 6.1): keeps the SaveDock 8 pt above the keyboard, frame for frame, and
 * never lower than where it rests.
 *
 * - At rest it measures D, from the Dock's bottom edge to the window's bottom (`measureInWindow` on the untransformed
 *   outer view), on layout and whenever the window's height changes.
 * - With a keyboard of height K: `translateY = min(0, −K + (D − 8))`, from `useReanimatedKeyboardAnimation()`. No
 *   KeyboardStickyView (no clamp), KeyboardAvoidingView or useAnimatedKeyboard (14.1).
 * - On web the keyboard values stay 0, so the Dock stays at rest.
 *
 * 14.1's sketch, with Reanimated 4's `get()`/`set()`. The outer view is an `Animated.View` that takes the Dock's
 * `style` and `layout`: it is the view the Save screen's column moves when the Dock grows, so it carries the same
 * `LinearTransition` as the Dock, which keeps the bottom edge still while the height animates (6.1).
 *
 * `shift` mirrors the Dock's translateY, frame for frame, for what rides the keyboard with it: the toast 12 above it
 * (6.21) takes the same value instead of measuring and computing its own.
 */
import { type ComponentProps, type ReactNode, useCallback, useEffect, useRef } from 'react';
import type { HostInstance, StyleProp, ViewStyle } from 'react-native';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, {
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaFrame } from 'react-native-safe-area-context';

/** The Dock settles this far above the keyboard. */
const KEYBOARD_GAP = 8;

export type DockKeyboardViewProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  layout?: ComponentProps<typeof Animated.View>['layout'];
  /** Receives the Dock's translateY as it changes. */
  shift?: SharedValue<number>;
};

export function DockKeyboardView({ children, style, layout, shift }: DockKeyboardViewProps) {
  const { height, progress } = useReanimatedKeyboardAnimation();
  const lift = useSharedValue(0); // D − 8
  const outer = useRef<HostInstance>(null);
  const frame = useSafeAreaFrame();
  const measure = useCallback(() => {
    outer.current?.measureInWindow((_x, y, _width, h) => {
      // D: from the Dock's resting bottom edge to the bottom of the window.
      lift.set(Math.max(0, frame.height - (y + h) - KEYBOARD_GAP));
    });
  }, [frame.height, lift]);
  useEffect(measure, [measure]);
  const offset = useDerivedValue(() => Math.min(0, height.get() + progress.get() * lift.get()));
  useAnimatedReaction(
    () => offset.get(),
    (value) => {
      shift?.set(value);
    },
  );
  const lifted = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));
  return (
    <Animated.View ref={outer} collapsable={false} onLayout={measure} layout={layout} style={style}>
      <Animated.View style={lifted}>{children}</Animated.View>
    </Animated.View>
  );
}
