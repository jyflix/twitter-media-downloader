/**
 * The TransferPill (docs/DESIGN.md 6.20): transfers that aren't on screen. Height 40, radius 20, padding 12. Light:
 * `bg.surface` with e2; dark: `bg.elevated` with a `line.highlight` border. At most 560 − 32 wide, centered, in the
 * flow at the top of the Save canvas, the Library list and Settings (15.3).
 *
 * - `where="save"` leaves out the batch the Dock shows. Library and Settings show every transfer; where the iOS 26
 *   accessory carries the pill (2.3), they draw nothing.
 * - Enters with a fade (160) and scale 0.96 → 1 (`spring.snappy`), leaves with a fade (160); the content below
 *   reflows in its parent.
 * - The tap opens /transfers, resumes (Paused) or saves (ready), per `pillContent()`. It never announces (12.2): the
 *   transfer announcer speaks for it.
 */
import { useRef } from 'react';
import { type HostInstance, Platform, StyleSheet } from 'react-native';
import Animated, { type EntryExitAnimationFunction, withSpring, withTiming } from 'react-native-reanimated';

import { motion, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { fadeIn, fadeOut, hitSlopFor, Pressable, platformSide } from '@/ui';

import { runPillTap } from '../actions';
import { pillContent } from '../pill';
import { usePill } from '../pill-store';
import { TRANSFER_ACCESSORY_AVAILABLE } from '../use-transfer-accessory';
import { PillFace } from './pill-face';

const HEIGHT = 40;

const enter: EntryExitAnimationFunction = () => {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.96 }] },
    animations: {
      opacity: withTiming(1, { duration: motion.dur.fast }),
      transform: [{ scale: withSpring(1, motion.spring.snappy) }],
    },
  };
};

// Reanimated on web runs only its presets, and takes a view whose preset has initial values out of the flow when it
// ends: the web preview fades in without the scale.
const ENTER = Platform.OS === 'web' ? fadeIn(false) : enter;

export type TransferPillProps = {
  /** The screen it sits on. */
  where: 'save' | 'library' | 'settings';
};

export function TransferPill({ where }: TransferPillProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const summary = usePill((state) => (where === 'save' ? state.save : state.elsewhere).summary);
  const ref = useRef<HostInstance>(null);
  if (!summary || (where !== 'save' && TRANSFER_ACCESSORY_AVAILABLE)) return null;

  const content = pillContent(summary, platformSide());
  return (
    <Animated.View
      entering={motionReduced ? fadeIn(true) : ENTER}
      exiting={fadeOut(motionReduced, motion.dur.fast)}
      style={[styles.slot, { maxWidth: theme.layout.maxContent - 32 }]}
    >
      <Pressable
        ref={ref}
        onPress={() => runPillTap(content, ref)}
        accessibilityRole="button"
        accessibilityLabel={content.accessibilityLabel}
        accessibilityHint={content.accessibilityHint}
        hitSlop={hitSlopFor(HEIGHT * 2, HEIGHT)}
        background={theme.scheme === 'dark' ? 'bg.elevated' : 'bg.surface'}
        pressedBackground="bg.pressed"
        style={[styles.pill, theme.elevation.e2, { borderRadius: theme.radius.lg }]}
      >
        <PillFace content={content} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  slot: { alignSelf: 'center' },
  pill: { minHeight: HEIGHT, paddingHorizontal: 12, justifyContent: 'center' },
});
