/**
 * The SaveDock's timings (docs/DESIGN.md 4.3, 4.5): the Charge's sheen clock and the offsets of each Dock moment,
 * in one place so the components and the tests read the same numbers. Plain TypeScript; the sheen clock is a
 * worklet, advanced once a frame on the UI thread.
 */
import { motion } from '@/theme';

import type { DockTransition } from './transitions';

// --- The sheen (4.3, Phase A) --------------------------------------------------------------------

export const SHEEN = {
  /** The first pass starts 400 ms after the Charge appears (T0 + 400); passes are 400 ms apart. */
  pause: motion.dur.sheenPause,
  min: motion.dur.sheenMin,
  max: motion.dur.sheenMax,
  /** Each MB/s takes 300 ms off a pass. */
  perMBps: 300,
  /** The fade when the fill freezes (cancel, transfer error, offline). */
  fadeOut: 120,
} as const;

/** One pass: `clamp(2400 − 300 × MBps, 900, 2400)` ms. No speed yet (or a stall) passes slowest. */
export function sheenPassMs(bytesPerSecond: number | undefined): number {
  'worklet';
  if (bytesPerSecond === undefined || !Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return SHEEN.max;
  const mbps = bytesPerSecond / 1_000_000;
  return Math.min(SHEEN.max, Math.max(SHEEN.min, SHEEN.max - SHEEN.perMBps * mbps));
}

/** Where the sheen is: `t` 0–1 within a pass (linear time; the Charge eases it), −1 between passes. */
export interface SheenClock {
  readonly t: number;
  /** When the current pass started, and how long it runs: the speed is read once, at its start. */
  readonly start: number;
  readonly duration: number;
  /** When the next pass may start; NaN while none is due (stopped, or not started). */
  readonly next: number;
}

export const SHEEN_STOPPED: SheenClock = { t: -1, start: 0, duration: 0, next: Number.NaN };

/**
 * The clock one frame later, at `now` (ms). While `go`, a pass starts `SHEEN.pause` after the clock is started or
 * the last pass ends, taking `passMs`, read at its start. Without `go` (a stall), the pass under way still finishes
 * and no other starts; when bytes resume, the next cycle starts after the pause.
 */
export function advanceSheen(clock: SheenClock, now: number, go: boolean, passMs: number): SheenClock {
  'worklet';
  if (clock.t >= 0) {
    const t = clock.duration > 0 ? (now - clock.start) / clock.duration : 1;
    if (t < 1) return { t, start: clock.start, duration: clock.duration, next: clock.next };
    return { t: -1, start: clock.start, duration: clock.duration, next: go ? now + SHEEN.pause : Number.NaN };
  }
  if (!go) return Number.isNaN(clock.next) ? clock : { t: -1, start: clock.start, duration: clock.duration, next: Number.NaN };
  if (Number.isNaN(clock.next)) return { t: -1, start: clock.start, duration: clock.duration, next: now + SHEEN.pause };
  if (now < clock.next) return clock;
  return { t: 0, start: now, duration: passMs, next: Number.NaN };
}

// --- The Dock moments (4.3) ----------------------------------------------------------------------

/** Phase A, T0 = Save pressed. */
export const START = {
  /** The Save label fades out. */
  labelOut: 90,
  /** The capsule turns from `accent.fill` to `progress.track` (`ease.standard`). */
  track: motion.dur.base,
  /** The 56 pt seed fades in at the left. */
  seed: motion.dur.micro,
  /** "0%" and "Starting…" fade in at T0 + 90. */
  labelsAt: 90,
  labelsIn: motion.dur.micro,
  /** The QualityChip scales to 0.6 and fades; the × comes in 60 ms later (`spring.snappy`). */
  chipOut: 90,
  cancelAt: 60,
} as const;

/** The Charge's labels swap with a cross-fade ("Starting…" → "0.4 of 24.0 MB"). */
export const LABEL_SWAP = motion.dur.micro;

/** Phase B, S = last byte. */
export const SAVING = { labelsOut: 90, centerIn: motion.dur.micro, centerAt: 60 } as const;

/** Stall: the fill dims to 0.7 and comes back when bytes resume. */
export const STALL = { opacity: 0.7, dim: motion.dur.base, back: 200 } as const;

/** Offline mid-download: the fill freezes and returns to `accent.fill` on reconnect. */
export const OFFLINE = { freeze: motion.dur.base, back: motion.dur.base } as const;

/** Phase C, D = max(save finished, S + 300). */
export const DONE = {
  /** Labels and sheen fade out; the capsule collapses to the 56 pt disc (`spring.snappy`). */
  fadeOut: 80,
  /** The Cancel × scales to 0.6 and fades (`ease.exit`). */
  cancelOut: motion.dur.micro,
  checkAt: 140,
  checkDraw: motion.dur.base,
  /** The success haptic (the save flow plays it), the disc's pop and the ring. */
  popAt: 180,
  ring: 420,
  noticeAt: 200,
  /** The check fades out and the disc expands to the done primary's width. */
  expandAt: 520,
  checkOut: motion.dur.micro,
  labelAt: 600,
  labelIn: motion.dur.micro,
  playAt: 620,
  shareAt: 660,
  settled: 860,
  /** Reduce Motion: one cross-fade from the Charge to the done layout (4.5). */
  reduced: 200,
} as const;

/** Cancel, C = × tapped: the fill freezes, then the frozen Charge cross-fades into the ready layout. */
export const CANCEL = { freeze: motion.dur.fast, hold: 220, crossFade: motion.dur.fast } as const;

/** Transfer error, F = failure received: the fill freezes, then cross-fades into the error's primary. */
export const FAIL = { freeze: motion.dur.base, hold: 700, crossFade: motion.dur.fast } as const;

/** Resolving → ready, R: the primary's label cross-fades; the QualityChip comes in at R + 40. */
export const READY = { labelOut: motion.dur.micro, labelIn: motion.dur.fast, chipAt: 40 } as const;

/** How long a moment keeps the action row on its own timeline before the new model's layout takes over. */
export function holdMs(transition: DockTransition, motionReduced: boolean): number {
  switch (transition) {
    case 'cancel':
      return CANCEL.hold;
    case 'fail':
      return FAIL.hold;
    case 'done':
      return motionReduced ? 0 : DONE.settled;
    default:
      return 0;
  }
}

/** When a side button comes in after a moment starts (4.3): the × at T0 + 60, the chip at R + 40, Play and Share. */
export function sideEnterDelay(transition: DockTransition, kind: string): number {
  if (transition === 'start' && kind === 'cancel') return START.cancelAt;
  if (transition === 'ready' && kind === 'quality') return READY.chipAt;
  if (transition === 'done' && kind === 'play') return DONE.playAt;
  if (transition === 'done' && kind === 'share') return DONE.shareAt;
  return 0;
}

/**
 * How long a side button takes to leave: the chip at T0 (90), the × at D (120, `ease.exit`), others 120. A leaving
 * button keeps the props of the row it leaves, so this goes by its kind, not by the moment that removes it.
 */
export function sideExitMs(kind: string): number {
  return kind === 'quality' ? START.chipOut : DONE.cancelOut;
}
