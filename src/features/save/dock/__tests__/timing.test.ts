/** The sheen clock and the Dock moments' offsets (docs/DESIGN.md 4.3). */
import { describe, expect, it } from 'vitest';

import { motion } from '@/theme';

import {
  advanceSheen,
  CANCEL,
  DONE,
  FAIL,
  holdMs,
  READY,
  SHEEN,
  SHEEN_STOPPED,
  type SheenClock,
  STALL,
  START,
  sheenPassMs,
  sideEnterDelay,
  sideExitMs,
} from '../timing';

describe('sheenPassMs', () => {
  it('is clamp(2400 − 300 × MBps, 900, 2400)', () => {
    expect(sheenPassMs(undefined)).toBe(2400);
    expect(sheenPassMs(0)).toBe(2400);
    expect(sheenPassMs(1_000_000)).toBe(2100);
    expect(sheenPassMs(2_100_000)).toBe(1770);
    expect(sheenPassMs(5_000_000)).toBe(900);
    expect(sheenPassMs(50_000_000)).toBe(900);
    expect(sheenPassMs(Number.NaN)).toBe(2400);
  });

  it('matches the motion tokens', () => {
    expect(SHEEN.min).toBe(motion.dur.sheenMin);
    expect(SHEEN.max).toBe(motion.dur.sheenMax);
    expect(SHEEN.pause).toBe(motion.dur.sheenPause);
  });
});

/** Runs the clock from `from` to `to` in 16 ms frames, with `go` and `passMs` per frame. */
function run(clock: SheenClock, from: number, to: number, go: (now: number) => boolean, passMs: (now: number) => number) {
  let state = clock;
  const starts: { at: number; duration: number }[] = [];
  for (let now = from; now <= to; now += 16) {
    const next = advanceSheen(state, now, go(now), passMs(now));
    if (next.t === 0 && state.t < 0) starts.push({ at: now, duration: next.duration });
    state = next;
  }
  return { state, starts };
}

describe('advanceSheen', () => {
  it('starts the first pass 400 ms after it is started, then passes with 400 ms pauses', () => {
    const { starts } = run(
      SHEEN_STOPPED,
      0,
      6000,
      () => true,
      () => 1000,
    );
    const [first, second] = starts;
    expect(first?.at).toBeGreaterThanOrEqual(400);
    expect(first?.at).toBeLessThan(400 + 16);
    const firstAt = first?.at ?? 0;
    expect(second?.at).toBeGreaterThanOrEqual(firstAt + 1000 + 400);
    expect(second?.at).toBeLessThan(firstAt + 1000 + 400 + 48);
  });

  it('reads the speed once, at the start of each pass', () => {
    const { starts } = run(
      SHEEN_STOPPED,
      0,
      8000,
      () => true,
      (now) => (now < 1000 ? 2400 : 900),
    );
    expect(starts[0]?.duration).toBe(2400);
    expect(starts[1]?.duration).toBe(900);
  });

  it('moves t linearly through a pass', () => {
    const passing: SheenClock = { t: 0, start: 1000, duration: 2000, next: Number.NaN };
    expect(advanceSheen(passing, 2000, true, 900).t).toBeCloseTo(0.5);
    expect(advanceSheen(passing, 2000, true, 900).duration).toBe(2000);
  });

  it('finishes the pass under way when bytes stop, then starts none', () => {
    const passing: SheenClock = { t: 0.2, start: 0, duration: 1000, next: Number.NaN };
    expect(advanceSheen(passing, 500, false, 900).t).toBeCloseTo(0.5);
    const ended = advanceSheen(passing, 1000, false, 900);
    expect(ended.t).toBe(-1);
    expect(Number.isNaN(ended.next)).toBe(true);
    const { starts } = run(
      ended,
      1016,
      5000,
      () => false,
      () => 900,
    );
    expect(starts).toEqual([]);
  });

  it('resumes on the next cycle when bytes resume', () => {
    const stopped: SheenClock = { t: -1, start: 0, duration: 1000, next: Number.NaN };
    const { starts } = run(
      stopped,
      2000,
      4000,
      () => true,
      () => 900,
    );
    expect(starts[0]?.at).toBeGreaterThanOrEqual(2000 + SHEEN.pause);
    expect(starts[0]?.at).toBeLessThan(2000 + SHEEN.pause + 16);
  });

  it('drops a pending pass when bytes stop during the pause', () => {
    const pending: SheenClock = { t: -1, start: 0, duration: 1000, next: 1400 };
    expect(Number.isNaN(advanceSheen(pending, 1200, false, 900).next)).toBe(true);
  });
});

describe('the Dock moments', () => {
  it('keeps 4.3 offsets', () => {
    expect(START).toMatchObject({ labelOut: 90, track: 220, seed: 120, labelsAt: 90, labelsIn: 120, chipOut: 90, cancelAt: 60 });
    expect(STALL).toEqual({ opacity: 0.7, dim: 220, back: 200 });
    expect(DONE).toMatchObject({ fadeOut: 80, checkAt: 140, checkDraw: 220, popAt: 180, ring: 420, expandAt: 520 });
    expect(DONE).toMatchObject({ labelAt: 600, settled: 860, reduced: 200 });
    // The Dock's done notice and its side buttons are gone: the canvas confirms the save and offers Share (7.1).
    expect(DONE).not.toHaveProperty('playAt');
    expect(DONE).not.toHaveProperty('noticeAt');
    expect(DONE).not.toHaveProperty('shareAt');
    expect(DONE.settled).toBeLessThan(motion.dur.doneBudget);
    expect(CANCEL).toEqual({ freeze: 160, hold: 220, crossFade: 160 });
    expect(FAIL).toEqual({ freeze: 220, hold: 700, crossFade: 160 });
    expect(READY).toEqual({ labelOut: 120, labelIn: 160, chipAt: 40 });
  });

  it('holds the action row through a moment, and through none with Reduce Motion done', () => {
    expect(holdMs('cancel', false)).toBe(220);
    expect(holdMs('fail', true)).toBe(700);
    expect(holdMs('done', false)).toBe(860);
    expect(holdMs('done', true)).toBe(0);
    expect(holdMs('start', false)).toBe(0);
    expect(holdMs('none', false)).toBe(0);
  });

  it('brings side buttons in at their offsets', () => {
    expect(sideEnterDelay('start', 'cancel')).toBe(60);
    expect(sideEnterDelay('ready', 'quality')).toBe(40);
    expect(sideEnterDelay('fail', 'dismiss')).toBe(0);
    expect(sideEnterDelay('none', 'quality')).toBe(0);
    expect(sideExitMs('quality')).toBe(90);
    expect(sideExitMs('cancel')).toBe(120);
    expect(sideExitMs('share')).toBe(120);
  });
});
