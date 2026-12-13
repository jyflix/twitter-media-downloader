/**
 * Motion tokens (docs/DESIGN.md 4.2).
 *
 * - Easings are cubic-bezier control points: `Easing.bezier(...motion.ease.standard)` from Reanimated. Linear is
 *   Reanimated's `Easing.linear`.
 * - Springs always carry all three values, because Reanimated 4's defaults (mass 4, damping 120, stiffness 900)
 *   are not these: `withSpring(to, { ...motion.spring.snappy })`. Every damping ratio is 0.68 or higher (1.3),
 *   so nothing wobbles.
 * - Layout reflow: `LinearTransition.springify().stiffness(380).damping(38).mass(1)`, which is `spring.smooth`.
 */
import type { MotionTokens } from './types';

export const motion = {
  dur: {
    press: 90,
    micro: 120,
    fast: 160,
    base: 220,
    slow: 320,
    tween: 130,
    shimmer: 1200,
    sheenMin: 900,
    sheenMax: 2400,
    sheenPause: 400,
    doneBudget: 900,
    backOnline: 1500,
    stall: 2000,
    toast: { single: 5000, bulk: 8000, screenReader: 10000, plain: 2500 },
  },
  ease: {
    standard: [0.2, 0, 0, 1],
    enter: [0.05, 0.7, 0.1, 1],
    exit: [0.3, 0, 0.8, 0.15],
    inOut: [0.45, 0, 0.55, 1],
  },
  spring: {
    press: { stiffness: 700, damping: 38, mass: 1 },
    snappy: { stiffness: 600, damping: 44, mass: 1 },
    smooth: { stiffness: 380, damping: 38, mass: 1 },
    pop: { stiffness: 420, damping: 28, mass: 1 },
    gentle: { stiffness: 240, damping: 30, mass: 1 },
  },
} as const satisfies MotionTokens;
