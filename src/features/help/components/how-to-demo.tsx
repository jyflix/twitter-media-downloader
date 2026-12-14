/**
 * The live illustration at the top of the How to save from X sheet (docs/DESIGN.md 6.28.1): a small stylized
 * screen on `bg.canvas` that plays the guide's first two ways on one clock (../loop.ts), X's post and share menu
 * first, then X Video above it. It is decorative, since the steps below are the content: screen readers skip it
 * (`aria-hidden`), it takes no touches, and its few words don't grow with the text size.
 *
 * Layers, bottom to top: X's post, the scrim, X's share menu, X Video's scene (opaque, so X's scene resets
 * underneath it), and the touch. Each layer centers the 296 × 164 frame, scaled down when the sheet is narrower.
 */
import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { useTheme } from '@/theme';

import { trackAt } from '../loop';
import { FRAME } from '../scene';
import { DemoApp } from './demo-app';
import { DemoPost } from './demo-post';
import { DemoShareSheet } from './demo-share-sheet';
import { DemoTouch } from './demo-touch';

export type HowToDemoProps = { clock: SharedValue<number> };

/** The least room left on each side of the frame before it scales down. */
const SIDE_ROOM = 8;

export function HowToDemo({ clock }: HowToDemoProps) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const fit = width > 0 ? Math.min(1, (width - 2 * SIDE_ROOM) / FRAME.width) : 1;
  const frame = [styles.frame, fit < 1 ? { transform: [{ scale: fit }] } : null];

  const scrim = useAnimatedStyle(() => ({ opacity: trackAt('scrim', clock.get()) }));
  const app = useAnimatedStyle(() => ({ opacity: trackAt('app', clock.get()) }));

  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);

  return (
    <View
      aria-hidden
      pointerEvents="none"
      onLayout={onLayout}
      style={[
        styles.stage,
        { height: Math.round(FRAME.height * fit), backgroundColor: theme.colors.bg.canvas, borderRadius: theme.radius.lg },
      ]}
    >
      <View style={styles.layer}>
        <View style={frame}>
          <DemoPost clock={clock} />
        </View>
      </View>
      <Animated.View style={[styles.cover, { backgroundColor: theme.colors.overlay.scrim }, scrim]} />
      <View style={styles.layer}>
        <View style={frame}>
          <DemoShareSheet clock={clock} />
        </View>
      </View>
      <Animated.View style={[styles.layer, { backgroundColor: theme.colors.bg.canvas }, app]}>
        <View style={frame}>
          <DemoApp clock={clock} />
        </View>
      </Animated.View>
      <View style={styles.layer}>
        <View style={frame}>
          <DemoTouch clock={clock} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { width: '100%', overflow: 'hidden', borderCurve: 'continuous' },
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  cover: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  frame: { width: FRAME.width, height: FRAME.height },
});
