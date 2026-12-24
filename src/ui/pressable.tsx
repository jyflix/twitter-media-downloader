/**
 * The app's Pressable (docs/DESIGN.md 4.2, 6.4, 12.7): React Native's, with press feedback and a focus ring.
 *
 * - **Fill.** `background` swaps to `pressedBackground` the moment the finger lands and fades back on release. Fills go
 *   through these two props, never through `style`: the press animation owns `backgroundColor`.
 * - **Opacity.** Controls without a fill (text buttons, compact icons) dim to `pressedOpacity`.
 * - **Scale.** On iOS, a control with a pressed fill shrinks to 0.97, unless `scale` is false or Reduce Motion is on.
 * - **Ripple.** On Android, in the color for the surface the control sits on. Pass `rippleRadius` for the round ripple of
 *   an icon button, which isn't clipped to the control.
 * - **Focus ring.** For keyboards and switch controls only, never after a tap.
 *
 * On the web, a control with `focusable={false}` leaves the tab order through `tabIndex`, because React Native Web
 * ignores `focusable`. A disabled control leaves it by itself.
 */
import { type ReactNode, type Ref, useState } from 'react';
import {
  type GestureResponderEvent,
  type HostInstance,
  Pressable as NativePressable,
  type PressableProps as NativePressableProps,
  Platform,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';

import { type Fill, type RippleSurface, resolveColor, resolveFill, rippleColor, withAlpha } from './color';
import { FOCUS_RING, PRESS_SCALE } from './metrics';
import { platformSide } from './platform';

const AnimatedPressable = Animated.createAnimatedComponent(NativePressable);

type FocusEvent = Parameters<NonNullable<NativePressableProps['onFocus']>>[0];

export type PressableProps = Omit<NativePressableProps, 'style' | 'children' | 'android_ripple'> & {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** The fill at rest. Default none. */
  background?: Fill;
  /** The fill while pressed. */
  pressedBackground?: Fill;
  /** The opacity while pressed, for controls without a fill. Default 1. */
  pressedOpacity?: number;
  /** The opacity at rest. Default 1. */
  opacity?: number;
  /** The iOS press scale. Default: on when there is a pressed fill. */
  scale?: boolean;
  /** The surface the control is filled with or sits on, for the Android ripple; `false` for none. Default `field`. */
  ripple?: RippleSurface | false;
  /** Makes the ripple a circle of this radius that isn't clipped to the control. */
  rippleRadius?: number;
  /** Default true. */
  focusRing?: boolean;
  /** Ignores presses while the control's work runs, without looking or reading as disabled. */
  busy?: boolean;
  ref?: Ref<HostInstance>;
};

/** Whether focus came from a keyboard or switch control. On web a tap also focuses; `:focus-visible` tells them apart. */
function isKeyboardFocus(event: FocusEvent): boolean {
  const target: unknown = event.nativeEvent?.target;
  if (typeof target === 'object' && target !== null && 'matches' in target && typeof target.matches === 'function') {
    return Boolean(target.matches(':focus-visible'));
  }
  return true;
}

export function Pressable({
  background,
  pressedBackground,
  pressedOpacity = 1,
  opacity = 1,
  scale,
  ripple = 'field',
  rippleRadius,
  focusRing = true,
  busy = false,
  disabled,
  style,
  children,
  onPress,
  onLongPress,
  onPressIn,
  onPressOut,
  onFocus,
  onBlur,
  ref,
  ...rest
}: PressableProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const [focused, setFocused] = useState(false);
  const pressed = useSharedValue(0);
  const scaleValue = useSharedValue(1);
  const focus = useSharedValue(0);

  const pressedColor = pressedBackground === undefined ? undefined : resolveFill(theme, pressedBackground);
  // Without a fill at rest, the pressed fill fades to its own color at alpha 0: `transparent` is black at alpha 0, and
  // the fade would pass through gray.
  const restColor =
    background !== undefined ? resolveFill(theme, background) : pressedColor !== undefined ? withAlpha(pressedColor, 0) : 'transparent';
  const toColor = pressedColor ?? restColor;
  const ringColor = resolveColor(theme, 'focus.ring');
  const ringHidden = withAlpha(ringColor, 0);
  const inert = Boolean(disabled) || busy;
  const tabIndex = rest.tabIndex ?? (Platform.OS === 'web' && rest.focusable === false ? -1 : undefined);
  const scales = (scale ?? pressedBackground !== undefined) && !inert && !motionReduced && platformSide() === 'ios';

  const animatedStyle = useAnimatedStyle(() => {
    const p = pressed.get();
    return {
      backgroundColor: toColor === restColor ? restColor : interpolateColor(p, [0, 1], [restColor, toColor]),
      opacity: opacity * (1 - p * (1 - pressedOpacity)),
      transform: [{ scale: scaleValue.get() }],
      outlineColor: interpolateColor(focus.get(), [0, 1], [ringHidden, ringColor]),
    };
  });

  const handlePressIn = (event: GestureResponderEvent) => {
    if (!inert) {
      // The fill swaps at once, so feedback comes with the touch; only the release animates.
      pressed.set(1);
      if (scales) scaleValue.set(withSpring(PRESS_SCALE, theme.motion.spring.press));
    }
    onPressIn?.(event);
  };
  const handlePressOut = (event: GestureResponderEvent) => {
    pressed.set(withTiming(0, { duration: theme.motion.dur.press }));
    scaleValue.set(withSpring(1, theme.motion.spring.press));
    onPressOut?.(event);
  };
  const handleFocus = (event: FocusEvent) => {
    if (focusRing && isKeyboardFocus(event)) {
      setFocused(true);
      focus.set(withTiming(1, { duration: theme.motion.dur.fast }));
    }
    onFocus?.(event);
  };
  const handleBlur = (event: FocusEvent) => {
    setFocused(false);
    focus.set(0);
    onBlur?.(event);
  };

  return (
    <AnimatedPressable
      ref={ref}
      disabled={disabled}
      onPress={busy ? undefined : onPress}
      onLongPress={busy ? undefined : onLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onFocus={handleFocus}
      onBlur={handleBlur}
      android_ripple={
        ripple === false || inert
          ? undefined
          : { color: rippleColor(theme, ripple), foreground: true, borderless: rippleRadius !== undefined, radius: rippleRadius }
      }
      {...rest}
      tabIndex={tabIndex}
      style={[style, focused ? styles.ring : styles.noRing, animatedStyle]}
    >
      {children}
    </AnimatedPressable>
  );
}

const styles = {
  ring: { outlineWidth: FOCUS_RING.width, outlineOffset: FOCUS_RING.gap, outlineStyle: 'solid' },
  // Also replaces the browser's own focus outline on web.
  noRing: { outlineWidth: 0 },
} as const satisfies Record<string, ViewStyle>;
