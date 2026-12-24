/**
 * The tour's third picture: Save gets the tap and fills up from left to right, as the Charge does (docs/DESIGN.md 6.15).
 * It ends as that does, too: the full button shrinks to a disc with a check, which here ends the row of the saved video.
 */
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { t, tp } from '@/copy';
import { CHECK, checkPath } from '@/features/save/dock/geometry';
import { useTheme } from '@/theme';
import { Icon, type ThemeColor } from '@/ui';

import { between, DONE, during, SAVE, SAVE_BUTTON, SAVED_ROW } from '../scene';
import { Bar, curve, Post, pressed, type SceneProps, Tap, useCard, Video, Words } from './scene-parts';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const CHECK_PATH = checkPath();

/** How far the fill goes back: not all the way, so that it always ends round, as the Charge's does. */
const EMPTY = SAVE_BUTTON.width - SAVE_BUTTON.height;
/** Where the disc is in the row. */
const DISC = { left: SAVED_ROW.width - DONE.right - DONE.size, inset: (SAVED_ROW.height - DONE.size) / 2 };

/** How far the fill is moved to the left at `now`: back to its start, then forward with the download. */
function emptied(now: number): number {
  'worklet';
  return EMPTY * (now < SAVE.fill[0] ? curve.standard(during(now, SAVE.empty)) : 1 - during(now, SAVE.fill));
}

/** How much of the way from the button to the row is done at `now`. */
function shrunk(now: number): number {
  'worklet';
  return curve.standard(during(now, SAVE.shrink));
}

export function SaveScene({ clock }: SceneProps) {
  const theme = useTheme();
  const { volt, ink } = theme.fixed.brand;
  const { track } = theme.colors.progress;
  const { fill: paper, lift, edge } = useCard('e3');

  // The button grows into the row while the fill still covers most of it.
  const shape = useAnimatedStyle(() => {
    const now = clock.get();
    const p = shrunk(now);
    return {
      left: between(SAVE_BUTTON.left, SAVED_ROW.left, p),
      top: between(SAVE_BUTTON.top, SAVED_ROW.top, p),
      width: between(SAVE_BUTTON.width, SAVED_ROW.width, p),
      height: between(SAVE_BUTTON.height, SAVED_ROW.height, p),
      borderRadius: between(SAVE_BUTTON.height / 2, SAVED_ROW.radius, p),
      backgroundColor: now < SAVE.shrink[0] ? track : paper,
      transform: [{ scale: pressed(now, SAVE.tapSave) }],
    };
  });
  const before = useAnimatedStyle(() => ({ opacity: clock.get() < SAVE.shrink[0] ? 1 : 0 }));
  const after = useAnimatedStyle(() => ({ opacity: clock.get() < SAVE.shrink[0] ? 0 : 1 }));
  const fill = useAnimatedStyle(() => {
    const now = clock.get();
    const p = shrunk(now);
    return {
      left: between(0, DISC.left, p),
      right: between(0, DONE.right, p),
      top: between(0, DISC.inset, p),
      bottom: between(0, DISC.inset, p),
      borderRadius: between(SAVE_BUTTON.height, DONE.size, p) / 2,
      transform: [{ translateX: -emptied(now) }],
    };
  });
  // The label on the fill stays in its place, right over the one under it, so the letters change color at the fill's edge.
  const still = useAnimatedStyle(() => {
    const now = clock.get();
    return {
      opacity: 1 - during(now, [SAVE.shrink[0], SAVE.shrink[0] + 100]),
      transform: [{ translateX: emptied(now) - between(0, DISC.left, shrunk(now)) }],
    };
  });
  const check = useAnimatedProps(() => {
    const p = during(clock.get(), SAVE.check);
    // Before anything of it is drawn, its round end could show as a dot.
    return { strokeOpacity: p > 0 ? 1 : 0, strokeDashoffset: CHECK_PATH.length * (1 - curve.enter(p)) };
  });

  return (
    <>
      <Post />
      <Animated.View style={[styles.shape, lift, shape]}>
        <Animated.View style={[styles.label, before]}>
          <SaveLabel color="text.primary" />
        </Animated.View>
        <Animated.View style={[styles.row, after]}>
          {edge ? <View style={[StyleSheet.absoluteFill, styles.edge, edge]} /> : null}
          <Video width={96} height={96} thumbnail />
          <View style={styles.lines}>
            <Bar width={150} height={14} />
            <Bar width={96} height={10} />
            <Words>{t('success.saved')}</Words>
          </View>
        </Animated.View>
        <Animated.View style={[styles.fill, { backgroundColor: theme.colors.accent.fill }, fill]}>
          <Animated.View style={[styles.label, still]}>
            <SaveLabel color="accent.on" />
          </Animated.View>
          <Svg width={36} height={36} viewBox={`0 0 ${CHECK.size} ${CHECK.size}`}>
            <AnimatedPath
              d={CHECK_PATH.d}
              fill="none"
              stroke={theme.scheme === 'light' ? volt : ink}
              strokeWidth={CHECK.stroke}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={[CHECK_PATH.length, CHECK_PATH.length]}
              animatedProps={check}
            />
          </Svg>
        </Animated.View>
        {/* Beside the words, and clipped to the button like Android's ripple. */}
        <Tap clock={clock} at={SAVE.tapSave} x={0.82 * SAVE_BUTTON.width} y={SAVE_BUTTON.height / 2} />
      </Animated.View>
    </>
  );
}

function SaveLabel({ color }: { color: ThemeColor }) {
  return (
    <>
      <Icon name="arrow-down-to-line" size={28} strokeWidth={2} color={color} />
      <Words role="headline" weight={700} color={color}>
        {tp('dock.primary.saveVideo', 1)}
      </Words>
    </>
  );
}

const styles = StyleSheet.create({
  shape: { position: 'absolute', overflow: 'hidden' },
  label: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: SAVE_BUTTON.width,
    height: SAVE_BUTTON.height,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  fill: { position: 'absolute', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  row: { ...StyleSheet.absoluteFill, flexDirection: 'row', alignItems: 'center', gap: 18, padding: 18 },
  edge: { borderRadius: SAVED_ROW.radius },
  lines: { gap: 9 },
});
