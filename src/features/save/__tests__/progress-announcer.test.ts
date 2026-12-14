/**
 * nextAnnouncement() (src/features/save/progress-announcer.ts) against docs/DESIGN.md 12.5: the gate, the timeline,
 * each of the ten rules, and the worked example (24.0 MB at 2.1 MB/s).
 */
import { describe, expect, it } from 'vitest';

import {
  type AnnouncerState,
  LINE_SPACING_MS,
  nextAnnouncement,
  noteUndo,
  type ProgressSample,
  START_LINE_DELAY_MS,
  startAnnouncer,
} from '../progress-announcer';

const MB = 1_000_000;

function sample(now: number, extra: Partial<ProgressSample> = {}): ProgressSample {
  return {
    now,
    phase: 'downloading',
    bytes: 0,
    saved: 0,
    total: 1,
    kind: 'video',
    savingTo: 'photos',
    side: 'ios',
    gate: true,
    ...extra,
  };
}

/** Feeds samples in time order, waking the announcer when it asks to; returns what was said, and when. */
function run(samples: readonly ProgressSample[], start: AnnouncerState = startAnnouncer(0), until?: number) {
  const said: [number, string][] = [];
  let state = start;
  let wake: number | null = null;
  let current: ProgressSample | undefined;
  const step = (input: ProgressSample) => {
    const result = nextAnnouncement(state, input);
    state = result.state;
    wake = result.wakeAt;
    if (result.message) said.push([input.now, result.message]);
  };
  const end = until ?? samples[samples.length - 1]?.now ?? 0;
  for (const next of samples) {
    while (wake !== null && current && wake < next.now) step({ ...current, now: wake });
    current = next;
    step(next);
  }
  while (wake !== null && current && wake <= end) step({ ...current, now: wake });
  return { said, state };
}

/** A steady download: `seconds` long, progress events every 120 ms (9.1). */
function steady(seconds: number, extra: (now: number) => Partial<ProgressSample> = () => ({})): ProgressSample[] {
  const total = seconds * 1000;
  const samples: ProgressSample[] = [];
  for (let now = 0; now < total; now += 120) {
    samples.push(sample(now, { fraction: now / total, bytes: (24 * MB * now) / total, ...extra(now) }));
  }
  return samples;
}

describe('12.5 example: the 24.0 MB reference video at 2.1 MB/s', () => {
  it('says the start line, 25 at 5.4 s, 75 at 10.4 s, and no saving line when done comes at S + 300', () => {
    const samples = [
      ...steady(11.4),
      sample(11_400, { phase: 'saving', fraction: 1, bytes: 24 * MB }),
      sample(11_700, { phase: 'ended', fraction: 1, bytes: 24 * MB }),
    ];
    expect(run(samples, startAnnouncer(0), 20_000).said).toEqual([
      [400, 'Downloading video'],
      [5400, '25 percent'],
      [10_400, '75 percent'],
    ]);
  });
});

describe('12.5 timeline', () => {
  it('T0 + 400: the Charge label, for each kind', () => {
    const at400 = (extra: Partial<ProgressSample>) => run([sample(0, extra), sample(400, extra)]).said;
    expect(at400({})).toEqual([[400, 'Downloading video']]);
    expect(at400({ kind: 'gif' })).toEqual([[400, 'Downloading GIF']]);
    expect(at400({ kind: 'photo' })).toEqual([[400, 'Downloading photo']]);
    expect(at400({ kind: 'items', total: 4 })).toEqual([[400, 'Saving 4 items']]);
  });

  it('asks to be woken at T0 + 400 when no progress comes', () => {
    const first = nextAnnouncement(startAnnouncer(1000), sample(1000));
    expect(first).toMatchObject({ message: null, wakeAt: 1000 + START_LINE_DELAY_MS });
    expect(nextAnnouncement(first.state, sample(1400)).message).toBe('Downloading video');
  });

  it('batches say how many are saved with each milestone', () => {
    const start = { ...startAnnouncer(0), started: true, lastSpokenAt: -10_000 };
    const { said } = run([sample(0, { kind: 'items', total: 4, fraction: 0.5, saved: 2 })], start);
    expect(said).toEqual([[0, '50 percent, 2 of 4 saved']]);
  });

  it('a stall of 5000 ms: "Waiting for X"; bytes back: "Download resumed"', () => {
    const quiet = { ...startAnnouncer(0), started: true };
    const { said } = run(
      [
        sample(1000, { bytes: 1 * MB, stalledSince: 1000 }),
        sample(6500, { bytes: 1 * MB, stalledSince: 1000 }),
        sample(11_000, { bytes: 1 * MB }),
        sample(12_000, { bytes: 2 * MB }),
      ],
      quiet,
    );
    expect(said).toEqual([
      [6000, 'Waiting for X'],
      [11_000, 'Download resumed'],
    ]);
  });

  it('S + 1500, if not done: the saving line, by platform and setting', () => {
    const quiet = { ...startAnnouncer(0), started: true };
    const saving = (extra: Partial<ProgressSample>) =>
      run([sample(1000, { phase: 'saving', fraction: 1, ...extra }), sample(2600, { phase: 'saving', fraction: 1, ...extra })], quiet).said;
    expect(saving({})).toEqual([[2500, 'Saving to Photos']]);
    expect(saving({ side: 'android' })).toEqual([[2500, 'Saving to Gallery']]);
    expect(saving({ savingTo: 'library' })).toEqual([[2500, 'Saving to Library']]);
  });
});

describe('12.5 rules', () => {
  it('1: lines are 5000 ms apart; of the milestones passed meanwhile only the highest is spoken', () => {
    const { said, state } = run([
      sample(0),
      sample(500, { fraction: 0.3 }),
      sample(1000, { fraction: 0.55 }),
      sample(2000, { fraction: 0.8 }),
      sample(5400, { fraction: 0.85 }),
    ]);
    expect(said).toEqual([
      [400, 'Downloading video'],
      [5400, '75 percent'],
    ]);
    expect(state.spokenUpTo).toBe(75);
  });

  it('2: pending milestones are dropped at S', () => {
    const { said } = run(
      [
        sample(0),
        sample(1000, { fraction: 0.6 }),
        sample(2000, { phase: 'saving', fraction: 1 }),
        sample(5500, { phase: 'saving', fraction: 1 }),
      ],
      startAnnouncer(0),
      10_000,
    );
    expect(said).toEqual([
      [400, 'Downloading video'],
      [5400, 'Saving to Photos'],
    ]);
  });

  it('3: no total, no percentages; the other lines still play', () => {
    const { said } = run(
      [
        sample(0, { fraction: undefined }),
        sample(1000, { bytes: 3 * MB, stalledSince: 1000 }),
        sample(7000, { bytes: 3 * MB, stalledSince: 1000 }),
        sample(12_000, { bytes: 9 * MB }),
        sample(13_000, { phase: 'saving', bytes: 12 * MB }),
      ],
      startAnnouncer(0),
      20_000,
    );
    expect(said.map(([, message]) => message)).toEqual(['Downloading video', 'Waiting for X', 'Download resumed', 'Saving to Photos']);
    expect(said.some(([, message]) => message.includes('percent'))).toBe(false);
  });

  it('4: 75 is the last milestone (estimates stop at 95%)', () => {
    const start = { ...startAnnouncer(0), started: true };
    const { said } = run([sample(0, { fraction: 0.95 }), sample(6000, { fraction: 1 }), sample(12_000, { fraction: 1 })], start);
    expect(said).toEqual([[0, '75 percent']]);
  });

  it('5: a save that finishes before T0 + 400 skips the start line', () => {
    expect(
      run([sample(0), sample(200, { phase: 'saving', fraction: 1 }), sample(350, { phase: 'ended' })], startAnnouncer(0), 5000).said,
    ).toEqual([]);
    // One that is already saving at T0 + 400 skips it too.
    expect(run([sample(0), sample(300, { phase: 'saving', fraction: 1 }), sample(450, { phase: 'saving', fraction: 1 })]).said).toEqual([]);
  });

  it('6: Undo of a cancel: "Download resumed" 400 ms later; spoken milestones stay spoken', () => {
    const spoken = { ...startAnnouncer(0), started: true, reached: 50, spokenUpTo: 50, lastSpokenAt: 1000 };
    const held = nextAnnouncement(spoken, sample(9000, { phase: 'held', fraction: 0.6 }));
    const undone = noteUndo(held.state, 10_000);
    const { said } = run([sample(10_000, { fraction: 0.6 }), sample(10_500, { fraction: 0.62 })], undone, 20_000);
    expect(said).toEqual([[10_400, 'Download resumed']]);
  });

  it('7: an offline pause is the notice\'s to announce; bytes coming back say "Download resumed"', () => {
    const start = { ...startAnnouncer(0), started: true };
    const { said } = run(
      [
        sample(1000, { phase: 'offline', bytes: 5 * MB, fraction: 0.2 }),
        sample(30_000, { phase: 'offline', bytes: 5 * MB, fraction: 0.2 }),
        sample(31_000, { bytes: 5 * MB, fraction: 0.2 }),
        sample(31_500, { bytes: 6 * MB, fraction: 0.22 }),
      ],
      start,
    );
    expect(said).toEqual([[31_500, 'Download resumed']]);
  });

  it('8: silent on failure, partial and cancel', () => {
    const spoken = { ...startAnnouncer(0), started: true };
    const ended = nextAnnouncement(spoken, sample(1000, { phase: 'ended', fraction: 0.3 }));
    expect(ended).toMatchObject({ message: null, wakeAt: null, state: { ended: true } });
    expect(nextAnnouncement(ended.state, sample(9000, { fraction: 0.9 })).message).toBeNull();
    // Held for Undo: nothing is said, and what passed meanwhile counts as spoken.
    const held = nextAnnouncement({ ...spoken, reached: 50 }, sample(2000, { phase: 'held', fraction: 0.6 }));
    expect(held).toMatchObject({ message: null, wakeAt: null, state: { spokenUpTo: 50 } });
  });

  it('9: each milestone plays at most once per transfer', () => {
    const start = { ...startAnnouncer(0), started: true };
    const { said } = run(
      [
        sample(0, { fraction: 0.3 }),
        sample(6000, { fraction: 0.2 }),
        sample(12_000, { fraction: 0.3 }),
        sample(18_000, { fraction: 0.32 }),
      ],
      start,
    );
    expect(said).toEqual([[0, '25 percent']]);
  });

  it('10: {percent} is a bare number', () => {
    const start = { ...startAnnouncer(0), started: true };
    const [[, message] = [0, '']] = run([sample(0, { fraction: 0.5 })], start).said;
    expect(message).toBe('50 percent');
    expect(message).not.toContain('%');
  });
});

describe('12.5 gate', () => {
  it('speaks only while the gate is open; lines that came due behind it are dropped, not saved for later', () => {
    const closed = run([
      sample(0, { gate: false }),
      sample(500, { gate: false, fraction: 0.3 }),
      sample(700, { gate: false, fraction: 0.3 }),
    ]);
    expect(closed.said).toEqual([]);
    const opened = run([sample(800, { fraction: 0.3 }), sample(6000, { fraction: 0.35 })], closed.state);
    expect(opened.said).toEqual([]);
    // What comes due once it's open is spoken.
    const later = run([sample(7000, { fraction: 0.55 })], opened.state);
    expect(later.said).toEqual([[7000, '50 percent']]);
  });

  it('keeps the 5 s spacing from the last line spoken', () => {
    const first = nextAnnouncement({ ...startAnnouncer(0), started: true }, sample(1000, { fraction: 0.3 }));
    expect(first.message).toBe('25 percent');
    const next = nextAnnouncement(first.state, sample(2000, { fraction: 0.55 }));
    expect(next).toMatchObject({ message: null, wakeAt: 1000 + LINE_SPACING_MS });
  });
});
