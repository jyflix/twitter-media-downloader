import { describe, expect, it } from 'vitest';

import type { PillSummary } from '@/core/downloads';

import { endedAnnouncement, hasEnded, PILL_TEXT_INTERVAL_MS, pillContent, pillDoneMs, pillShowAt, samePill, steadyPill } from '../pill';
import { gif, job, photo, video } from './fixtures';

const active = (fields: Partial<Extract<PillSummary, { kind: 'active' }>> = {}): PillSummary => ({
  kind: 'active',
  count: 1,
  media: 'video',
  progress: 0.62,
  offline: false,
  batchIds: ['b1'],
  ...fields,
});

describe('pillContent (6.20)', () => {
  it('active, one item: a ring, "Saving video · 62%", one label with the destination', () => {
    const content = pillContent(active(), 'ios');
    expect(content.lead).toEqual({ kind: 'ring', progress: 0.62 });
    expect(content.text).toBe('Saving video · 62%');
    expect(content.percent).toBe('62%');
    expect(content.accessibilityLabel).toBe('Transfers: saving video, 62 percent. Opens transfers.');
    expect(content.accessibilityHint).toBeUndefined();
    expect(content.tap).toBe('open');
    expect(content.review).toBe(false);
  });

  it('names the type of a single GIF or photo, and a video when the type is unknown', () => {
    expect(pillContent(active({ media: 'gif' }), 'ios').text).toBe('Saving GIF · 62%');
    expect(pillContent(active({ media: 'gif' }), 'ios').accessibilityLabel).toBe('Transfers: saving GIF, 62 percent. Opens transfers.');
    expect(pillContent(active({ media: 'photo' }), 'android').text).toBe('Saving photo · 62%');
    expect(pillContent(active({ media: undefined }), 'android').text).toBe('Saving video · 62%');
  });

  it('active, several items: "Saving 3 items · 46%"', () => {
    const content = pillContent(active({ count: 3, media: undefined, progress: 0.466 }), 'ios');
    expect(content.text).toBe('Saving 3 items · 46%');
    expect(content.accessibilityLabel).toBe('Transfers: saving 3 items, 46 percent. Opens transfers.');
    expect(pillContent(active({ count: 1204 }), 'ios').text).toBe('Saving 1,204 items · 62%');
  });

  it('holds 99% until the last byte', () => {
    expect(pillContent(active({ progress: 0.999 }), 'ios').percent).toBe('99%');
    expect(pillContent(active({ progress: 1 }), 'ios').percent).toBe('100%');
  });

  it('offline: wifi-off and "Waiting for connection · 46%", the percentage spoken', () => {
    const content = pillContent(active({ count: 3, progress: 0.46, offline: true }), 'ios');
    expect(content.lead).toEqual({ kind: 'icon', icon: 'wifi-off', color: 'text.secondary' });
    expect(content.text).toBe('Waiting for connection · 46%');
    expect(content.percent).toBe('46%');
    expect(content.accessibilityLabel).toBe('Waiting for connection, 46 percent');
    expect(content.accessibilityHint).toBe('Opens transfers');
    expect(content.tap).toBe('open');
  });

  it('paused at a relaunch (Android): the tap resumes', () => {
    const content = pillContent({ kind: 'paused', count: 1 }, 'android');
    expect(content.lead).toEqual({ kind: 'icon', icon: 'pause', color: 'text.secondary' });
    expect(content.text).toBe('Paused · Resume');
    expect(content.percent).toBeUndefined();
    expect(content.accessibilityLabel).toBe('Paused, Resume');
    expect(content.accessibilityHint).toBe('Resumes the download');
    expect(content.tap).toBe('resume');
  });

  it('ready: the tap saves', () => {
    const one = pillContent({ kind: 'ready', count: 1 }, 'ios');
    expect(one.lead).toEqual({ kind: 'icon', icon: 'image-down', color: 'text.secondary' });
    expect(one.text).toBe('1 download ready · Save');
    expect(one.accessibilityLabel).toBe('1 download ready, Save');
    expect(one.accessibilityHint).toBe('Saves the download');
    expect(one.tap).toBe('saveAll');
    expect(pillContent({ kind: 'ready', count: 2 }, 'ios').text).toBe('2 downloads ready · Save');
  });

  it('interrupted: a secondary alert, since nothing failed; the tap opens Transfers and reviews', () => {
    const content = pillContent({ kind: 'interrupted', count: 1 }, 'ios');
    expect(content.lead).toEqual({ kind: 'icon', icon: 'circle-alert', color: 'text.secondary' });
    expect(content.text).toBe('1 save interrupted · Review');
    expect(content.accessibilityLabel).toBe('1 save interrupted, Review');
    expect(content.accessibilityHint).toBe('Opens transfers');
    expect(content.tap).toBe('open');
    expect(content.review).toBe(true);
  });

  it('failed: a danger alert until tapped', () => {
    const content = pillContent({ kind: 'failed', count: 2 }, 'android');
    expect(content.lead).toEqual({ kind: 'icon', icon: 'circle-alert', color: 'status.danger' });
    expect(content.text).toBe('2 saves failed · Review');
    expect(content.tap).toBe('open');
    expect(content.review).toBe(true);
  });

  it('done: a success check and "Saved 2 items"', () => {
    const done = (count: number, media?: 'video' | 'gif' | 'photo') =>
      pillContent({ kind: 'done', count, media, batchId: 'b1', finishedAt: 0 }, 'ios');
    expect(done(2).lead).toEqual({ kind: 'icon', icon: 'circle-check', color: 'status.success' });
    expect(done(2).text).toBe('Saved 2 items');
    expect(done(1, 'gif').text).toBe('Saved GIF');
    expect(done(1, 'photo').text).toBe('Saved photo');
    expect(done(1).text).toBe('Saved video');
    expect(done(2).tap).toBe('open');
    expect(done(2).review).toBe(false);
  });
});

describe('pillDoneMs', () => {
  it('stays 2.5 s, or 10 s with a screen reader (12.4)', () => {
    expect(pillDoneMs(false)).toBe(2500);
    expect(pillDoneMs(true)).toBe(10_000);
  });
});

describe('pillShowAt (9.5)', () => {
  it('waits out the second for a new percentage', () => {
    expect(pillShowAt(active({ progress: 0.4 }), 1000, active({ progress: 0.5 }), 1500)).toBe(1000 + PILL_TEXT_INTERVAL_MS);
    expect(pillShowAt(active({ progress: 0.4 }), 1000, active({ progress: 0.5 }), 2600)).toBe(2600);
  });

  it('shows a new state at once', () => {
    expect(pillShowAt(active(), 1000, active({ count: 2, media: undefined }), 1200)).toBe(1200);
    expect(pillShowAt(active(), 1000, active({ offline: true }), 1200)).toBe(1200);
    expect(pillShowAt(active(), 1000, { kind: 'failed', count: 1 }, 1200)).toBe(1200);
    expect(pillShowAt(undefined, 1000, active(), 1200)).toBe(1200);
    expect(pillShowAt(active(), 1000, undefined, 1200)).toBe(1200);
    const done = (batchId: string): PillSummary => ({ kind: 'done', count: 1, batchId, finishedAt: 0 });
    expect(pillShowAt(done('b1'), 1000, done('b2'), 1200)).toBe(1200);
  });
});

describe('samePill', () => {
  it('compares what the pill shows, not the raw progress', () => {
    expect(samePill(active({ progress: 0.461 }), active({ progress: 0.469 }))).toBe(true);
    expect(samePill(active({ progress: 0.46 }), active({ progress: 0.47 }))).toBe(false);
    expect(samePill(active(), active({ offline: true }))).toBe(false);
    expect(samePill({ kind: 'failed', count: 1 }, { kind: 'failed', count: 1 })).toBe(true);
    expect(samePill({ kind: 'failed', count: 1 }, { kind: 'failed', count: 2 })).toBe(false);
    expect(samePill({ kind: 'failed', count: 1 }, { kind: 'interrupted', count: 1 })).toBe(false);
    expect(samePill(undefined, undefined)).toBe(true);
    expect(samePill(undefined, active())).toBe(false);
  });
});

describe('hasEnded', () => {
  it('is true once every item is saved, failed or cancelled', () => {
    expect(hasEnded([job(video(1), { status: 'done' }), job(gif(2), { status: 'failed' }), job(photo(3), { status: 'cancelled' })])).toBe(
      true,
    );
    expect(hasEnded([])).toBe(false);
    for (const status of ['queued', 'downloading', 'paused', 'saving', 'ready', 'interrupted'] as const) {
      expect(hasEnded([job(video(1), { status: 'done' }), job(gif(2), { status })])).toBe(false);
    }
  });
});

describe('endedAnnouncement (12.2)', () => {
  it('says what the pill says', () => {
    expect(endedAnnouncement([job(video(1), { status: 'done' })], 'ios')).toBe('Saved video');
    expect(endedAnnouncement([job(photo(1), { status: 'done' })], 'ios')).toBe('Saved photo');
    expect(
      endedAnnouncement([job(video(1), { status: 'done' }), job(gif(2), { status: 'done' }), job(photo(3), { status: 'done' })], 'ios'),
    ).toBe('Saved 3 items');
  });

  it('speaks the failures without the middle dot', () => {
    expect(endedAnnouncement([job(video(1), { status: 'done' }), job(gif(2), { status: 'failed' })], 'android')).toBe(
      '1 save failed, Review',
    );
  });

  it('stays quiet for a batch the user canceled, and for nothing saved', () => {
    expect(endedAnnouncement([job(video(1), { status: 'done' }), job(gif(2), { status: 'cancelled' })], 'ios')).toBeUndefined();
    expect(endedAnnouncement([], 'ios')).toBeUndefined();
  });
});

describe('steadyPill (6.20: never backward within a batch)', () => {
  it('holds the shown percentage while the same batches dip', () => {
    expect(steadyPill(active({ progress: 0.93 }), active({ progress: 0.5 }))).toEqual(active({ progress: 0.93 }));
    expect(steadyPill(active({ progress: 0.93, batchIds: ['b1', 'b2'] }), active({ progress: 0.5, batchIds: ['b2', 'b1'] }))).toMatchObject(
      {
        progress: 0.93,
      },
    );
  });

  it('lets the percentage rise', () => {
    expect(steadyPill(active({ progress: 0.5 }), active({ progress: 0.7 }))).toMatchObject({ progress: 0.7 });
  });

  it('starts over for other batches, and passes anything else through', () => {
    expect(steadyPill(active({ progress: 0.93 }), active({ progress: 0.1, batchIds: ['b2'] }))).toMatchObject({ progress: 0.1 });
    expect(steadyPill(active({ progress: 0.93 }), active({ progress: 0.1, batchIds: ['b1', 'b2'] }))).toMatchObject({ progress: 0.1 });
    expect(steadyPill(undefined, active({ progress: 0.1 }))).toMatchObject({ progress: 0.1 });
    expect(steadyPill(active(), undefined)).toBeUndefined();
    expect(steadyPill(active(), { kind: 'failed', count: 1 })).toEqual({ kind: 'failed', count: 1 });
  });
});
