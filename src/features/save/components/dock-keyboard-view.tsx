/**
 * DockKeyboardView (docs/DESIGN.md 14.1): keeps the SaveDock 8 pt above the keyboard, frame for frame, and never lower
 * than where it rests. On the web the keyboard's values stay 0, so the Dock stays at rest.
 *
 * - At rest it measures the space under the Dock on the outer view, which is never transformed; the inner view moves by
 *   the keyboard's height less that space. KeyboardStickyView can't do this: it has no such limit.
 * - The outer view takes the Dock's `style` and `layout`: it is what the screen's column moves when the Dock grows, so it
 *   needs the same layout animation for the bottom edge to stay still.
 * - It also reaches up to where the keyboard lifts the Dock (`liftReach()`). Without that, a tap on the lifted Dock
 *   goes to the canvas behind it, which closes the keyboard.
 */
import { type ComponentProps, type ReactNode, useCallback, useEffect, useRef } from 'react';
import { type HostInstance, Platform, type StyleProp, type ViewStyle } from 'react-native';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, {
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaFrame } from 'react-native-safe-area-context';

import { liftReach } from '../dock/geometry';

/** The Dock settles this far above the keyboard. */
const KEYBOARD_GAP = 8;
const REACH = liftReach(Platform.OS);

export type DockKeyboardViewProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  layout?: ComponentProps<typeof Animated.View>['layout'];
  /** Receives the Dock's translateY, frame for frame, for what rides the keyboard with it: the toast above the Dock. */
  shift?: SharedValue<number>;
};

export function DockKeyboardView({ children, style, layout, shift }: DockKeyboardViewProps) {
  const { height, progress } = useReanimatedKeyboardAnimation();
  // The space between the resting Dock and the window's bottom edge, less the gap to keep above the keyboard.
  const lift = useSharedValue(0);
  const outer = useRef<HostInstance>(null);
  const frame = useSafeAreaFrame();
  const measure = useCallback(() => {
    outer.current?.measureInWindow((_x, y, _width, h) => {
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
    <Animated.View
      ref={outer}
      collapsable={false}
      // What isn't for the Dock goes on to the canvas.
      pointerEvents="box-none"
      hitSlop={REACH.hitSlop}
      onLayout={measure}
      layout={layout}
      style={[style, REACH.style]}
    >
      <Animated.View style={lifted}>{children}</Animated.View>
    </Animated.View>
  );
}
