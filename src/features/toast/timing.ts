/**
 * The toast's clock (docs/DESIGN.md 6.21, 4.3): how long a toast stays, and the countdown that press-and-hold or
 * keyboard focus pauses and that resumes from where it stopped. Plain TypeScript, shared by the store and the tests.
 */
import { motion } from '@/theme/motion';

/** `single`: one item (5 s). `bulk`: bulk actions, batch cancels, Clear library files and Clear history (8 s). */
export type ToastWeight = 'single' | 'bulk';

/** "Restored" holds this long after Undo, with no line, then exits (4.3). */
export const RESTORED_HOLD_MS = 1200;

/** Every exit: opacity to 0 and translateY 0 → 12 (`ease.exit`). */
export const TOAST_EXIT_MS = motion.dur.fast;

/** A toast another one replaces exits faster, so the new one isn't kept waiting (4.3). */
export const TOAST_REPLACED_EXIT_MS = motion.dur.micro;

/**
 * 6.21: 5000 ms for a single action, 8000 for a bulk one, 10000 while a screen reader is on, 2500 without an action
 * (no line). Android's "Time to take action" stretches the result later (the store asks the system).
 */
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

/** What's left, 1 → 0: the line's `scaleX`. */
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

/** The same countdown with a new length: Android's recommended timeout, measured from the same start. */
export function withDuration(countdown: Countdown, durationMs: number): Countdown {
  return { ...countdown, durationMs };
}
