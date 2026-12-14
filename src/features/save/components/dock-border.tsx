/**
 * DockBorder (docs/DESIGN.md 6.1, "Look and moving border"): the Dock card's rim, drawn over its edge. A calm
 * hairline always; while the Dock offers Paste link or Save, a light laps the card's rounded outline every 3.6 s;
 * with Reduce Motion, a still accent outline instead (`borderMode()`, ../dock/border.ts).
 *
 * - **Hairline and still outline.** Each is its own view's border, and each view carries the Dock's reflow, so they
 *   follow the card's height frame for frame when a notice comes or goes.
 * - **Light.** An Svg over the card: BEAM's stacked dashes on the outline path, inset by half the stroke. Each dash's
 *   `strokeDashoffset` is an animated prop, driven on the UI thread by a frame clock that runs only while the light
 *   shows. It fades in when it starts and out when it stops, and picks up where it stopped. When the card's size
 *   changes, the light steps out at once and comes back on the new outline once the reflow has settled.
 * - **Stops** during a download and every Dock moment, while the primary is Find post or loading, when a sheet
 *   covers the Save screen and while the app is in the background.
 * - Decorative: hidden from screen readers, and touches pass through.
 */
import { useIsFocused } from 'expo-router';
import { type ComponentProps, useEffect, useRef, useState } from 'react';
import { AppState, type LayoutChangeEvent, StyleSheet } from 'react-native';
import Animated, {
  ReduceMotion,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { easing } from '@/ui';

import {
  advanceLap,
  BEAM,
  type BeamDash,
  BORDER,
  type BorderLook,
  borderLook,
  borderMode,
  dashArray,
  dashOffset,
  outline,
  outlinePath,
} from '../dock/border';
import type { DockPrimary } from '../dock-model';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Reduce Motion's outline cross-fades in and out (4.5). */
const STILL_FADE = 150;

type Size = { readonly width: number; readonly height: number };

export type DockBorderProps = {
  /** The Dock model's primary: the light runs while it is Paste link (or the iOS Paste control) or Save. */
  primary: DockPrimary;
  /** A Dock moment draws its own primary for now: the done morph, or a cancel's or a transfer error's hold (4.3). */
  moment: boolean;
  /** The Dock's reflow, so the outlines follow the card's height. Undefined with Reduce Motion. */
  layout?: ComponentProps<typeof Animated.View>['layout'];
};

export function DockBorder({ primary, moment, layout }: DockBorderProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const highContrast = useA11y((state) => state.highContrast);
  const inFront = useInFront();
  const mode = borderMode({ primary, moment, motionReduced, inFront });
  const look = borderLook(theme.scheme, theme.colors, theme.fixed, highContrast);
  const radius = theme.radius.dock;

  // The outline the light runs on: the card's size, taken at once on the first layout and, after a change, once the
  // reflow has settled, while the light is out of sight.
  const [drawn, setDrawn] = useState<Size>();
  const [settling, setSettling] = useState(false);
  const measured = useRef<Size>(undefined);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(settle.current), []);
  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    const last = measured.current;
    if (last && Math.abs(last.width - width) < 0.5 && Math.abs(last.height - height) < 0.5) return;
    const next = { width, height };
    measured.current = next;
    clearTimeout(settle.current);
    if (!last || !layout) {
      setDrawn(next);
      setSettling(false);
      return;
    }
    setSettling(true);
    settle.current = setTimeout(() => {
      setDrawn(measured.current);
      setSettling(false);
    }, BORDER.settleMs);
  };

  // The light: shown while running on a settled outline; its clock runs only then.
  const shown = mode === 'running' && drawn !== undefined && !settling;
  const alpha = useSharedValue(0);
  useEffect(() => {
    const duration = shown ? BORDER.fadeIn : settling ? BORDER.stepOut : BORDER.fadeOut;
    alpha.set(withTiming(shown ? 1 : 0, { duration, easing: easing.standard }));
  }, [shown, settling, alpha]);
  const head = useSharedValue(0);
  const clock = useFrameCallback((frame) => {
    'worklet';
    head.set(advanceLap(head.get(), frame.timeSincePreviousFrame, BORDER.lapMs));
  }, false);
  useEffect(() => {
    clock.setActive(shown);
    return () => clock.setActive(false);
  }, [shown, clock]);
  const lightStyle = useAnimatedStyle(() => ({ opacity: alpha.get() }));

  // Reduce Motion's still outline.
  const still = mode === 'still';
  const stillAlpha = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    stillAlpha.set(withTiming(still ? 1 : 0, { duration: STILL_FADE, reduceMotion: ReduceMotion.Never }));
  }, [still, stillAlpha]);
  const stillStyle = useAnimatedStyle(() => ({ opacity: stillAlpha.get() }));

  const shape = { borderRadius: radius };
  return (
    <>
      {look.hairline ? (
        <Animated.View
          layout={layout}
          {...DECORATIVE}
          style={[StyleSheet.absoluteFill, shape, { borderWidth: BORDER.hairline, borderColor: look.hairline }]}
        />
      ) : null}
      <Animated.View
        layout={layout}
        {...DECORATIVE}
        style={[StyleSheet.absoluteFill, shape, { borderWidth: BORDER.still, borderColor: look.still }, stillStyle]}
      />
      <Animated.View onLayout={onLayout} {...DECORATIVE} style={[StyleSheet.absoluteFill, lightStyle]}>
        {drawn && !motionReduced ? <Light size={drawn} radius={radius} head={head} look={look} /> : null}
      </Animated.View>
    </>
  );
}

/** Decorative layers: no touches, nothing for screen readers (`aria-hidden` for the web). */
const DECORATIVE = {
  pointerEvents: 'none',
  accessible: false,
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
  'aria-hidden': true,
} as const;

/** The beam on the outline of a card this size. */
function Light({ size, radius, head, look }: { size: Size; radius: number; head: SharedValue<number>; look: BorderLook }) {
  const shape = outline(size.width, size.height, radius, BORDER.stroke);
  const d = outlinePath(shape);
  return (
    <Svg width={size.width} height={size.height} {...DECORATIVE}>
      {BEAM.map((dash, index) => (
        <BeamPath key={dash.tail} dash={dash} d={d} perimeter={shape.perimeter} head={head} color={look.beam[index]} />
      ))}
    </Svg>
  );
}

/** One dash of the beam: its offset follows the head on the UI thread. */
function BeamPath({
  dash,
  d,
  perimeter,
  head,
  color,
}: {
  dash: BeamDash;
  d: string;
  perimeter: number;
  head: SharedValue<number>;
  color: string;
}) {
  const animatedProps = useAnimatedProps(() => ({ strokeDashoffset: dashOffset(dash, head.get(), perimeter) }));
  return (
    <AnimatedPath
      d={d}
      fill="none"
      stroke={color}
      strokeOpacity={dash.opacity}
      strokeWidth={BORDER.stroke}
      // Round only on the opaque core: translucent caps would overlap and brighten where the path closes.
      strokeLinecap={dash.core ? 'round' : 'butt'}
      strokeDasharray={dashArray(dash, perimeter)}
      animatedProps={animatedProps}
    />
  );
}

/** Anything but the background or the iOS app switcher and Control Center counts as in front. */
function isActive(status: string | null | undefined): boolean {
  return status !== 'background' && status !== 'inactive';
}

/** The app is in the foreground and the Save screen in front, with no sheet over it. */
function useInFront(): boolean {
  const focused = useIsFocused();
  const [active, setActive] = useState(() => isActive(AppState.currentState));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (status) => setActive(isActive(status)));
    return () => subscription.remove();
  }, []);
  return focused && active;
}
