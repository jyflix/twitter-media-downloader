/**
 * The app's Pressable (docs/DESIGN.md 4.2, 4.5, 6.4, 12.7): React Native's Pressable with the press feedback of
 * section 4 and the keyboard focus ring.
 *
 * - **Pressed fill.** `background` swaps to `pressedBackground` within the frame of the touch and fades back over
 *   `dur.press` on release. Fills go through these two props, never through `style`, because the press animation
 *   owns `backgroundColor`.
 * - **Pressed opacity.** Controls without a fill (text buttons, compact icons) dim to `pressedOpacity`.
 * - **iOS scale.** 0.97 with `spring.press` on the iOS side (`platformSide()`), for controls with a pressed fill
 *   unless `scale` says otherwise. Never on Android, never with Reduce Motion (only the fill changes then).
 * - **Android ripple.** `android_ripple` drawn in the foreground, in the color for the surface the control sits on
 *   (`rippleColor`). Pass `rippleRadius` for the borderless circle of icon buttons.
 * - **Focus ring.** A 2 pt `focus.ring` outline 2 pt off the shape, following its corner radius, fading in over
 *   `dur.fast`. Shown for keyboard and switch focus only (on web, `:focus-visible`), never after a tap.
 * - `busy` ignores presses without the disabled state, for a control whose work is running.
 * - `focusable={false}` keeps the control out of the tab order on the web too. React Native Web's Pressable makes
 *   every enabled one a tab stop and ignores `focusable`, so there it becomes `tabIndex` -1.
 * - On the web a disabled control leaves the tab order (12.1 rule 10): React Native Web gives it `tabIndex` -1, and
 *   draws a disabled `button` as a native disabled `<button>`, which no tab index makes focusable.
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
  /** The opacity while pressed, for controls without a fill: 0.6 for text buttons (6.4). */
  pressedOpacity?: number;
  /** The opacity at rest: 0.38 for disabled icon buttons (6.5). Default 1. */
  opacity?: number;
  /** The iOS press scale. Default: on when there is a pressed fill. */
  scale?: boolean;
  /** The surface the control is filled with or sits on, for the Android ripple; `false` for none. Default `field`. */
  ripple?: RippleSurface | false;
  /** A borderless ripple of this radius (icon buttons: size / 2). */
  rippleRadius?: number;
  /** Default true. */
  focusRing?: boolean;
  /** Ignores presses while the control's work runs, without the disabled state. */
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
  // A control without a fill at rest fades its pressed fill from the same color at alpha 0, so the fade-out never
  // passes through gray.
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
      // Feedback within the frame of the touch (4.1): the fill swaps at once and only the release animates.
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
