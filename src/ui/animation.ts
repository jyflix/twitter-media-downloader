/**
 * The motion tokens of `@/theme` as Reanimated easings and fades (docs/DESIGN.md 4.2), so components never spell a curve
 * themselves.
 *
 * With Reduce Motion the fades become short, plain ones. Those pass `ReduceMotion.Never`, or `ReducedMotionConfig` would
 * turn them off along with every other animation.
 */
import { Easing, FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';

import { motion } from '@/theme';

export const easing = {
  standard: Easing.bezier(...motion.ease.standard),
  enter: Easing.bezier(...motion.ease.enter),
  exit: Easing.bezier(...motion.ease.exit),
  inOut: Easing.bezier(...motion.ease.inOut),
  linear: Easing.linear,
} as const;

/** How long a fade takes that replaces a movement, with Reduce Motion on (4.5). */
export const REDUCED_FADE_MS = 150;

export function fadeIn(motionReduced: boolean, duration: number = motion.dur.fast, delay = 0) {
  if (motionReduced) return FadeIn.duration(REDUCED_FADE_MS).reduceMotion(ReduceMotion.Never);
  return FadeIn.duration(duration).delay(delay).easing(easing.enter);
}

export function fadeOut(motionReduced: boolean, duration: number = motion.dur.micro) {
  if (motionReduced) return FadeOut.duration(REDUCED_FADE_MS).reduceMotion(ReduceMotion.Never);
  return FadeOut.duration(duration).easing(easing.exit);
}
