/**
 * The toast's clock (docs/DESIGN.md 6.21): how long a toast stays, and a countdown that can pause and go on from where it
 * stopped. Pure functions of the time passed in.
 */
import { motion } from '@/theme/motion';

/** `bulk` is for what concerns several items, such as Clear. It stays longer. */
export type ToastWeight = 'single' | 'bulk';

/** How long "Restored" shows after Undo. */
export const RESTORED_HOLD_MS = 1200;

export const TOAST_EXIT_MS = motion.dur.fast;

/** A toast that another replaces exits faster, so the new one isn't kept waiting. */
export const TOAST_REPLACED_EXIT_MS = motion.dur.micro;

/** How long a toast stays, before Android's "Time to take action" setting stretches it (the store asks for that). */
export function toastDurationMs(options: {
  readonly action: boolean;
  readonly weight?: ToastWeight;
  readonly screenReader: boolean;
}): number {
  const { toast } = motion.dur;
  if (options.screenReader) return toast.screenReader;
  if (!options.action) return toast.plain;
  return options.weight === 'bulk' ? toast.bulk : toast.single;
}

/** A countdown that can pause. `since` is when it last started running; undefined while paused. */
export interface Countdown {
  readonly durationMs: number;
  /** Time run before `since`. */
  readonly spentMs: number;
  readonly since?: number;
}

/** A countdown running from `at`, which may be in the past (a window the caller opened earlier). */
export function startCountdown(durationMs: number, at: number): Countdown {
  return { durationMs, spentMs: 0, since: at };
}

export function isRunning(countdown: Countdown): boolean {
  return countdown.since !== undefined;
}

export function elapsedMs(countdown: Countdown, now: number): number {
  return countdown.spentMs + (countdown.since === undefined ? 0 : Math.max(0, now - countdown.since));
}

export function remainingMs(countdown: Countdown, now: number): number {
  return Math.max(0, countdown.durationMs - elapsedMs(countdown, now));
}

/** The share of the time that is left, from 1 to 0. */
export function countdownFraction(countdown: Countdown, now: number): number {
  return countdown.durationMs > 0 ? remainingMs(countdown, now) / countdown.durationMs : 0;
}

export function pauseCountdown(countdown: Countdown, now: number): Countdown {
  if (countdown.since === undefined) return countdown;
  return { durationMs: countdown.durationMs, spentMs: elapsedMs(countdown, now) };
}

export function resumeCountdown(countdown: Countdown, now: number): Countdown {
  if (countdown.since !== undefined) return countdown;
  return { ...countdown, since: now };
}

/** The same countdown with a new length, measured from the same start. */
export function withDuration(countdown: Countdown, durationMs: number): Countdown {
  return { ...countdown, durationMs };
}
