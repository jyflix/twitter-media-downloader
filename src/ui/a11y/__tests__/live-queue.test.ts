/**
 * The LiveAnnouncer queue (docs/DESIGN.md 12.2): first in, first out, at least 700 ms apart; U+200B alternation for a
 * repeated message; the text clears 7000 ms after the last message; messages go to the top-most mounted region and
 * wait while none is mounted.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ANNOUNCE_CLEAR_MS, ANNOUNCE_GAP_MS, createLiveQueue, liveText, ZERO_WIDTH_SPACE } from '../live-queue';

/** A region that records every text it is given. */
function region() {
  const texts: string[] = [];
  return { show: (text: string) => texts.push(text), texts, current: () => texts.at(-1) ?? '' };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the 12.2 timings', () => {
  it('spaces messages 700 ms apart and clears 7000 ms after the last one', () => {
    expect(ANNOUNCE_GAP_MS).toBe(700);
    expect(ANNOUNCE_CLEAR_MS).toBe(7000);
    expect(ZERO_WIDTH_SPACE).toBe('\u200b');
  });
});

describe('liveText', () => {
  it('appends U+200B to a message equal to the text on screen, and drops it the next time', () => {
    expect(liveText('', 'Saved')).toBe('Saved');
    expect(liveText('Saved', 'Saved')).toBe(`Saved${ZERO_WIDTH_SPACE}`);
    expect(liveText(`Saved${ZERO_WIDTH_SPACE}`, 'Saved')).toBe('Saved');
    expect(liveText('Saved', 'Back online.')).toBe('Back online.');
  });
});

describe('createLiveQueue', () => {
  it('writes the first message at once', () => {
    const queue = createLiveQueue();
    const live = region();
    queue.register(live.show);
    queue.push('Looks like an X post');
    expect(live.texts).toEqual(['Looks like an X post']);
  });

  it('sends queued messages first in, first out, 700 ms apart', () => {
    const queue = createLiveQueue();
    const live = region();
    queue.register(live.show);
    queue.push('A');
    queue.push('B');
    queue.push('C');
    expect(live.texts).toEqual(['A']);
    vi.advanceTimersByTime(ANNOUNCE_GAP_MS - 1);
    expect(live.texts).toEqual(['A']);
    vi.advanceTimersByTime(1);
    expect(live.texts).toEqual(['A', 'B']);
    vi.advanceTimersByTime(ANNOUNCE_GAP_MS);
    expect(live.texts).toEqual(['A', 'B', 'C']);
  });

  it('writes at once when the last message is more than 700 ms old', () => {
    const queue = createLiveQueue();
    const live = region();
    queue.register(live.show);
    queue.push('A');
    vi.advanceTimersByTime(1000);
    queue.push('B');
    expect(live.texts).toEqual(['A', 'B']);
  });

  it('alternates U+200B on and off for a repeated message, so the text always changes', () => {
    const queue = createLiveQueue();
    const live = region();
    queue.register(live.show);
    queue.push('Saved');
    queue.push('Saved');
    queue.push('Saved');
    vi.advanceTimersByTime(2 * ANNOUNCE_GAP_MS);
    expect(live.texts).toEqual(['Saved', `Saved${ZERO_WIDTH_SPACE}`, 'Saved']);
  });

  it('clears the text 7000 ms after the last message', () => {
    const queue = createLiveQueue();
    const live = region();
    queue.register(live.show);
    queue.push('A');
    vi.advanceTimersByTime(3000);
    queue.push('B');
    vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS - 1);
    expect(live.current()).toBe('B');
    vi.advanceTimersByTime(1);
    expect(live.texts).toEqual(['A', 'B', '']);
  });

  it('repeats a message after a clear without U+200B', () => {
    const queue = createLiveQueue();
    const live = region();
    queue.register(live.show);
    queue.push('Saved');
    vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS);
    queue.push('Saved');
    expect(live.texts).toEqual(['Saved', '', 'Saved']);
  });

  it('ignores empty messages', () => {
    const queue = createLiveQueue();
    const live = region();
    queue.register(live.show);
    queue.push('');
    expect(live.texts).toEqual([]);
  });

  it('keeps messages while no region is mounted and sends them when one mounts', () => {
    const queue = createLiveQueue();
    queue.push('A');
    queue.push('B');
    const live = region();
    queue.register(live.show);
    expect(live.texts).toEqual(['A']);
    vi.advanceTimersByTime(ANNOUNCE_GAP_MS);
    expect(live.texts).toEqual(['A', 'B']);
  });

  it('keeps only the latest 10 messages while no region is mounted', () => {
    const queue = createLiveQueue();
    for (let i = 1; i <= 12; i++) queue.push(`M${i}`);
    const live = region();
    queue.register(live.show);
    vi.advanceTimersByTime(20 * ANNOUNCE_GAP_MS);
    expect(live.texts.filter((text) => text !== '')).toEqual(['M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9', 'M10', 'M11', 'M12']);
  });

  it('writes to the most recently mounted region, and to the one below once it unmounts', () => {
    const queue = createLiveQueue();
    const root = region();
    const sheet = region();
    queue.register(root.show);
    const unmountSheet = queue.register(sheet.show);
    queue.push('In the sheet');
    expect(sheet.texts).toEqual(['In the sheet']);
    expect(root.texts).toEqual([]);
    unmountSheet();
    vi.advanceTimersByTime(ANNOUNCE_GAP_MS);
    queue.push('Back on Save');
    expect(root.texts).toEqual(['Back on Save']);
  });

  it('never writes to a region after it unmounts, not even the clear', () => {
    const queue = createLiveQueue();
    const live = region();
    const unmount = queue.register(live.show);
    queue.push('A');
    unmount();
    vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS * 2);
    expect(live.texts).toEqual(['A']);
  });

  it('waits at most one gap when the clock moved back', () => {
    let now = 10_000;
    const scheduled: { at: number; run: () => void }[] = [];
    const queue = createLiveQueue({
      now: () => now,
      setTimeout: (run, ms) => scheduled.push({ at: now + ms, run }),
      clearTimeout: () => undefined,
    });
    const live = region();
    queue.register(live.show);
    queue.push('A');
    now = 0;
    queue.push('B');
    expect(scheduled.at(-1)?.at).toBe(ANNOUNCE_GAP_MS);
  });

  it('runs on injected timers', () => {
    let now = 0;
    const scheduled: { at: number; run: () => void }[] = [];
    const queue = createLiveQueue({
      now: () => now,
      setTimeout: (run, ms) => scheduled.push({ at: now + ms, run }),
      clearTimeout: () => undefined,
    });
    const live = region();
    queue.register(live.show);
    queue.push('A');
    queue.push('B');
    expect(live.texts).toEqual(['A']);
    const drain = scheduled.find((task) => task.at === ANNOUNCE_GAP_MS);
    now = ANNOUNCE_GAP_MS;
    drain?.run();
    expect(live.texts).toEqual(['A', 'B']);
  });
});
