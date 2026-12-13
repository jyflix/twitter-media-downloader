/**
 * Reanimated forms of the motion tokens (docs/DESIGN.md 4.2), so components never spell a curve or a spring twice.
 *
 * - `easing.*` are the token curves as Reanimated easings; `easing.linear` is for progress, shimmer and spinners.
 * - `fadeIn()` and `fadeOut()` are the entering and exiting fades of notices and cards. With Reduce Motion they
 *   become the 150 ms fades of 4.5, which pass `ReduceMotion.Never` so they still run while `ReducedMotionConfig`
 *   turns every other animation off.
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

/** The fade that replaces translations and springs under Reduce Motion (4.5). */
export const REDUCED_FADE_MS = 150;

/** An entering fade: `duration` with `ease.enter` after `delay`, or the reduced 150 ms fade. */
export function fadeIn(motionReduced: boolean, duration: number = motion.dur.fast, delay = 0) {
  if (motionReduced) return FadeIn.duration(REDUCED_FADE_MS).reduceMotion(ReduceMotion.Never);
  return FadeIn.duration(duration).delay(delay).easing(easing.enter);
}

/** An exiting fade: `duration` with `ease.exit`, or the reduced 150 ms fade. */
export function fadeOut(motionReduced: boolean, duration: number = motion.dur.micro) {
  if (motionReduced) return FadeOut.duration(REDUCED_FADE_MS).reduceMotion(ReduceMotion.Never);
  return FadeOut.duration(duration).easing(easing.exit);
}
