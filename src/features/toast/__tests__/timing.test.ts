import { describe, expect, it } from 'vitest';

import {
  countdownFraction,
  elapsedMs,
  isRunning,
  pauseCountdown,
  RESTORED_HOLD_MS,
  remainingMs,
  resumeCountdown,
  startCountdown,
  TOAST_EXIT_MS,
  toastDurationMs,
  withDuration,
} from '../timing';

describe('toastDurationMs (6.21)', () => {
  it('gives an action 5 s, a bulk action 8 s, and a plain toast 2.5 s', () => {
    expect(toastDurationMs({ action: true, screenReader: false })).toBe(5000);
    expect(toastDurationMs({ action: true, weight: 'single', screenReader: false })).toBe(5000);
    expect(toastDurationMs({ action: true, weight: 'bulk', screenReader: false })).toBe(8000);
    expect(toastDurationMs({ action: false, weight: 'bulk', screenReader: false })).toBe(2500);
  });

  it('gives every toast 10 s while a screen reader is on', () => {
    expect(toastDurationMs({ action: true, screenReader: true })).toBe(10_000);
    expect(toastDurationMs({ action: true, weight: 'bulk', screenReader: true })).toBe(10_000);
    expect(toastDurationMs({ action: false, screenReader: true })).toBe(10_000);
  });

  it('holds "Restored" 1.2 s and exits over 160 ms (4.3)', () => {
    expect(RESTORED_HOLD_MS).toBe(1200);
    expect(TOAST_EXIT_MS).toBe(160);
  });
});

describe('the countdown', () => {
  it('runs from its start, which may be in the past', () => {
    const countdown = startCountdown(5000, 1000);
    expect(isRunning(countdown)).toBe(true);
    expect(elapsedMs(countdown, 3000)).toBe(2000);
    expect(remainingMs(countdown, 3000)).toBe(3000);
    expect(countdownFraction(countdown, 3000)).toBeCloseTo(0.6);
    expect(remainingMs(countdown, 9000)).toBe(0);
    expect(countdownFraction(countdown, 9000)).toBe(0);
  });

  it('counts nothing before its start', () => {
    const countdown = startCountdown(5000, 5000);
    expect(elapsedMs(countdown, 4000)).toBe(0);
    expect(countdownFraction(countdown, 4000)).toBe(1);
  });

  it('stops where it is while paused and resumes from there', () => {
    const paused = pauseCountdown(startCountdown(5000, 1000), 3000);
    expect(isRunning(paused)).toBe(false);
    expect(remainingMs(paused, 60_000)).toBe(3000);
    expect(countdownFraction(paused, 60_000)).toBeCloseTo(0.6);

    const resumed = resumeCountdown(paused, 60_000);
    expect(isRunning(resumed)).toBe(true);
    expect(remainingMs(resumed, 61_000)).toBe(2000);
    expect(remainingMs(pauseCountdown(resumed, 62_000), 70_000)).toBe(1000);
  });

  it('ignores a pause while paused and a resume while running', () => {
    const running = startCountdown(5000, 0);
    expect(resumeCountdown(running, 2000)).toBe(running);
    const paused = pauseCountdown(running, 1000);
    expect(pauseCountdown(paused, 4000)).toBe(paused);
  });

  it('takes a new length from the same start', () => {
    const longer = withDuration(startCountdown(5000, 1000), 7000);
    expect(remainingMs(longer, 3000)).toBe(5000);
    expect(isRunning(longer)).toBe(true);
  });

  it('reads an empty countdown as spent', () => {
    expect(countdownFraction(startCountdown(0, 0), 0)).toBe(0);
  });
});
