import { describe, expect, it } from 'vitest';

import { cancelMessage, cardHeader, doneRow, rowLabel, transferRow, transfersSections, typeWord } from '../rows';
import { batch, gif, job, photo, video } from './fixtures';

const MINUTE = 60_000;

describe('typeWord', () => {
  it('lowers a capitalized type word and keeps an acronym', () => {
    expect(typeWord('video', 'ios')).toBe('video');
    expect(typeWord('photo', 'android')).toBe('photo');
    expect(typeWord('gif', 'ios')).toBe('GIF');
  });
});

describe('rowLabel', () => {
  it('numbers a video in a batch and names the quality it saves at', () => {
    const media = video(2);
    expect(rowLabel(job(media, { variant: media.variants[1] }), 3, 'ios')).toBe('Video 2 · 720p');
  });

  it('leaves the number out for a single video', () => {
    expect(rowLabel(job(video(1)), 1, 'android')).toBe('Video · 1080p');
  });

  it('falls back to the best variant when the job has none', () => {
    expect(rowLabel(job(video(1), { variant: undefined }), 2, 'ios')).toBe('Video 1 · 1080p');
  });

  it('names GIFs and photos alone', () => {
    expect(rowLabel(job(gif(3)), 4, 'ios')).toBe('GIF');
    expect(rowLabel(job(photo(4)), 4, 'android')).toBe('Photo');
  });
});

describe('transferRow (6.16)', () => {
  it('waiting: a clock and "Waiting" in tertiary, nothing to tap', () => {
    const row = transferRow(job(video(1)), 'waiting', 2, 'ios');
    expect(row.status).toEqual({ text: 'Waiting', color: 'text.tertiary', icon: { name: 'clock', size: 14, color: 'text.tertiary' } });
    expect(row.action).toBeUndefined();
    expect(row.ring).toBeUndefined();
    expect(row.accessibilityLabel).toBe('Video 1, 1080p, Waiting');
  });

  it('downloading with a known size: the byte pair, the ring and the spoken pair', () => {
    const media = video(2);
    const row = transferRow(
      job(media, { status: 'downloading', variant: media.variants[1], bytesWritten: 2_600_000, totalBytes: 4_300_000 }),
      'downloading',
      3,
      'ios',
    );
    expect(row.label).toBe('Video 2 · 720p');
    expect(row.status).toEqual({ text: '2.6 of 4.3 MB', color: 'text.secondary' });
    expect(row.ring?.progress).toBeCloseTo(2.6 / 4.3);
    expect(row.action).toBeUndefined();
    expect(row.accessibilityLabel).toBe('Video 2, 720p, 2.6 of 4.3 megabytes');
  });

  it('downloading against an estimate: "~" in the pair, "about" spoken, the ring held under 95%', () => {
    const estimated = job(video(1), { status: 'downloading', bytesWritten: 12_000_000, expectedBytes: 24_000_000 });
    const row = transferRow(estimated, 'downloading', 1, 'android');
    expect(row.status.text).toBe('12.0 of ~24.0 MB');
    expect(row.ring?.progress).toBeCloseTo(0.5);
    expect(row.accessibilityLabel).toBe('Video, 1080p, 12 of about 24 megabytes');

    const over = transferRow({ ...estimated, bytesWritten: 30_000_000 }, 'downloading', 1, 'android');
    expect(over.ring?.progress).toBe(0.95);
  });

  it('downloading with no size yet: the bytes so far, and a spinning ring', () => {
    const row = transferRow(job(gif(1), { status: 'downloading', bytesWritten: 1_500_000 }), 'downloading', 2, 'ios');
    expect(row.status.text).toBe('1.5 MB');
    expect(row.ring).toEqual({ progress: undefined });
    expect(row.accessibilityLabel).toBe('GIF, 1.5 megabytes');
  });

  it('stalled: "Waiting for the file…", heard without the ellipsis', () => {
    const row = transferRow(job(video(1), { status: 'downloading', bytesWritten: 1_000, totalBytes: 4_000 }), 'stalled', 2, 'ios');
    expect(row.status.text).toBe('Waiting for the file…');
    expect(row.ring?.progress).toBeCloseTo(0.25);
    expect(row.accessibilityLabel).toBe('Video 1, 1080p, Waiting for the file');
  });

  it('paused offline waits for the connection, with no pause icon and no action', () => {
    const row = transferRow(job(photo(2), { status: 'paused', pauseReason: 'offline' }), 'paused', 2, 'ios');
    expect(row.status).toEqual({ text: 'Waiting for connection…', color: 'text.secondary' });
    expect(row.action).toBeUndefined();
    expect(row.accessibilityLabel).toBe('Photo, Waiting for connection');
  });

  it('paused at a relaunch offers Resume; held for Undo it only shows Paused', () => {
    const relaunch = transferRow(job(video(1), { status: 'paused', pauseReason: 'relaunch' }), 'paused', 1, 'android');
    expect(relaunch.status).toEqual({
      text: 'Paused',
      color: 'text.secondary',
      icon: { name: 'pause', size: 14, color: 'text.secondary' },
    });
    expect(relaunch.action).toEqual({ kind: 'resume', label: 'Resume', accessibilityLabel: 'Resume' });

    const held = transferRow(job(video(1), { status: 'paused', pauseReason: 'cancel' }), 'paused', 1, 'android');
    expect(held.status.text).toBe('Paused');
    expect(held.action).toBeUndefined();
  });

  it('saving and saved', () => {
    expect(transferRow(job(video(1), { status: 'saving' }), 'saving', 1, 'ios').accessibilityLabel).toBe('Video, 1080p, Saving');
    const saved = transferRow(job(video(1), { status: 'done' }), 'saved', 2, 'ios');
    expect(saved.status).toEqual({
      text: 'Saved',
      color: 'text.secondary',
      icon: { name: 'circle-check', size: 16, color: 'status.success' },
    });
    expect(saved.action).toBeUndefined();
  });

  it('failed: "Failed" in danger and a Retry labeled with the item', () => {
    const row = transferRow(job(photo(4), { status: 'failed' }), 'failed', 4, 'ios');
    expect(row.status).toEqual({ text: 'Failed', color: 'status.danger' });
    expect(row.action).toEqual({ kind: 'retry', label: 'Retry', accessibilityLabel: 'Retry photo 4' });
    expect(transferRow(job(gif(2), { status: 'failed' }), 'failed', 4, 'ios').action?.accessibilityLabel).toBe('Retry GIF 2');
  });

  it('canceled and unavailable are tertiary, with nothing to tap', () => {
    const canceled = transferRow(job(video(1), { status: 'cancelled' }), 'canceled', 2, 'ios');
    expect(canceled.status).toEqual({ text: 'Canceled', color: 'text.tertiary' });
    expect(canceled.action).toBeUndefined();
    const unavailable = transferRow(job(video(1), { status: 'failed', stage: 'resolve' }), 'unavailable', 2, 'ios');
    expect(unavailable.status).toEqual({ text: 'Unavailable', color: 'text.tertiary' });
    expect(unavailable.action).toBeUndefined();
  });

  it('ready to save shows only Save, and is still heard', () => {
    const row = transferRow(job(video(1), { status: 'ready' }), 'readyToSave', 1, 'ios');
    expect(row.status).toEqual({ color: 'text.secondary' });
    expect(row.action).toEqual({ kind: 'save', label: 'Save', accessibilityLabel: 'Save' });
    expect(row.accessibilityLabel).toBe('Video, 1080p, Ready to save');
  });

  it('interrupted offers Download again', () => {
    const row = transferRow(job(video(1), { status: 'interrupted' }), 'interrupted', 1, 'android');
    expect(row.status).toEqual({ text: 'Interrupted', color: 'text.secondary' });
    expect(row.action).toEqual({ kind: 'downloadAgain', label: 'Download again', accessibilityLabel: 'Download again' });
  });

  it('no label a screen reader hears has a symbol in it (10.1)', () => {
    const states = ['waiting', 'stalled', 'paused', 'saving', 'saved', 'failed', 'readyToSave', 'interrupted'] as const;
    for (const state of states) {
      const label = transferRow(job(video(2), { status: 'paused', pauseReason: 'offline' }), state, 3, 'ios').accessibilityLabel;
      expect(label).not.toMatch(/[·…~%]/u);
    }
  });
});

describe('cardHeader', () => {
  const jobs = [
    job(video(1), { status: 'done' }),
    job(video(2), { status: 'downloading' }),
    job(gif(3)),
    job(photo(4), { status: 'failed' }),
  ];

  it('reads "@nasa · 4 items" with the percentage, and speaks the handle', () => {
    const header = cardHeader(batch(jobs), jobs, 0.466, 'ios');
    expect(header.text).toBe('@nasa · 4 items');
    expect(header.percent).toBe('46%');
    expect(header.accessibilityLabel).toBe('Saving 4 items from at nasa, 46 percent');
    expect(header.frozen).toBe(false);
    expect(header.cancellable).toBe(true);
  });

  it('uses the singular for one item', () => {
    const one = [job(video(1), { status: 'downloading' })];
    expect(cardHeader(batch(one), one, 0.1, 'android').text).toBe('@nasa · 1 item');
    expect(cardHeader(batch(one), one, 0.1, 'android').accessibilityLabel).toBe('Saving 1 item from at nasa, 10 percent');
  });

  it('holds 99% until the last byte', () => {
    expect(cardHeader(batch(jobs), jobs, 0.999, 'ios').percent).toBe('99%');
    expect(cardHeader(batch(jobs), jobs, 1, 'ios').percent).toBe('100%');
  });

  it('freezes the bar when everything unfinished waits for the connection', () => {
    const waiting = [
      job(video(1), { status: 'done' }),
      job(video(2), { status: 'paused', pauseReason: 'offline' }),
      job(gif(3), { status: 'paused', pauseReason: 'offline' }),
    ];
    expect(cardHeader(batch(waiting), waiting, 0.4, 'ios').frozen).toBe(true);
    const mixed = [...waiting, job(photo(4), { status: 'downloading' })];
    expect(cardHeader(batch(mixed), mixed, 0.4, 'ios').frozen).toBe(false);
    const finished = [job(video(1), { status: 'done' })];
    expect(cardHeader(batch(finished), finished, 1, 'ios').frozen).toBe(false);
  });

  it('offers Cancel all only while something can still be held', () => {
    const cancellable = (statuses: Parameters<typeof job>[1][]) => {
      const items = statuses.map((fields, index) => job(video(index + 1), fields));
      return cardHeader(batch(items), items, 0.5, 'ios').cancellable;
    };
    expect(cancellable([{ status: 'queued' }])).toBe(true);
    expect(cancellable([{ status: 'paused', pauseReason: 'relaunch' }])).toBe(true);
    expect(cancellable([{ status: 'paused', pauseReason: 'offline' }])).toBe(true);
    // A save to Photos that started finishes; held and finished items have nothing left to cancel.
    expect(cancellable([{ status: 'saving' }, { status: 'done' }, { status: 'failed' }])).toBe(false);
    expect(cancellable([{ status: 'paused', pauseReason: 'cancel' }])).toBe(false);
    expect(cancellable([{ status: 'ready' }, { status: 'interrupted' }])).toBe(false);
  });
});

describe('doneRow (7.9)', () => {
  const now = Date.UTC(2026, 11, 14, 12, 0, 0);

  it('counts the saved items and says when the last one finished', () => {
    const jobs = [
      job(video(1), { status: 'done', finishedAt: now - 3 * 60 * MINUTE }),
      job(video(2), { status: 'done', finishedAt: now - 2 * MINUTE }),
      job(gif(3), { status: 'cancelled' }),
    ];
    const row = doneRow(batch(jobs), jobs, now, 'ios', false);
    expect(row.batchId).toBe('batch-1');
    expect(row.text).toBe('2 items · Saved 2 min ago');
    expect(row.accessibilityLabel).toBe('at nasa, 2 items, Saved 2 minutes ago');
    expect(row.retry).toBeUndefined();
    expect(row.share).toBeUndefined();
  });

  it('offers Share while the batch keeps a saved file (6.17)', () => {
    const jobs = [job(video(1), { status: 'done', finishedAt: now - 2 * MINUTE, fileUri: 'file:///cache/downloads/a/video.mp4' })];
    expect(doneRow(batch(jobs), jobs, now, 'ios', true).share).toEqual({ label: 'Share' });
    expect(doneRow(batch(jobs), jobs, now, 'android', true).share).toEqual({ label: 'Share' });
  });

  it('uses the singular for one item', () => {
    const jobs = [job(photo(1), { status: 'done', finishedAt: now - 10_000 })];
    const row = doneRow(batch(jobs, 'orbitaldaily'), jobs, now, 'android', false);
    expect(row.text).toBe('1 item · Saved just now');
    expect(row.accessibilityLabel).toBe('at orbitaldaily, 1 item, Saved just now');
  });

  it('shows the failures with Retry once anything failed, and no Share', () => {
    const jobs = [job(video(1), { status: 'done', finishedAt: now }), job(photo(2), { status: 'failed' })];
    const row = doneRow(batch(jobs), jobs, now, 'ios', true);
    expect(row.text).toBe('1 failed');
    expect(row.accessibilityLabel).toBe('at nasa, 1 failed');
    expect(row.retry).toEqual({ label: 'Retry' });
    expect(row.share).toBeUndefined();
  });
});

describe('transfersSections', () => {
  it('puts live batches and relaunch rows in "In progress", newest first', () => {
    const sections = transfersSections(['b5', 'b4', 'b3', 'b2', 'b1'], {
      inProgress: ['b4'],
      relaunch: ['b2'],
      finished: ['b5', 'b3', 'b1'],
    });
    expect(sections.inProgress).toEqual(['b4', 'b2']);
    expect(sections.done).toEqual(['b5', 'b3', 'b1']);
    expect(sections.clearable).toBe(true);
  });

  it('keeps the last 10 finished batches', () => {
    const finished = Array.from({ length: 12 }, (_, index) => `b${index}`);
    const sections = transfersSections(finished, { inProgress: [], relaunch: [], finished });
    expect(sections.done).toEqual(finished.slice(0, 10));
  });

  it('has something to clear with finished batches or relaunch rows only', () => {
    expect(transfersSections(['b1'], { inProgress: ['b1'], relaunch: [], finished: [] }).clearable).toBe(false);
    expect(transfersSections(['b1'], { inProgress: [], relaunch: ['b1'], finished: [] }).clearable).toBe(true);
    expect(transfersSections([], { inProgress: [], relaunch: [], finished: [] })).toEqual({ inProgress: [], done: [], clearable: false });
  });
});

describe('cancelMessage (8.10)', () => {
  it('reads "Download canceled" for a single item', () => {
    expect(cancelMessage({ canceled: 1, saved: 0 }, 1, 'ios')).toBe('Download canceled');
  });

  it('counts what it canceled in a batch', () => {
    expect(cancelMessage({ canceled: 3, saved: 0 }, 3, 'ios')).toBe('Canceled 3 items');
    expect(cancelMessage({ canceled: 1, saved: 0 }, 2, 'android')).toBe('Canceled 1 item');
  });

  it('adds what was already saved', () => {
    expect(cancelMessage({ canceled: 2, saved: 2 }, 4, 'ios')).toBe('Canceled 2 items · 2 saved');
    expect(cancelMessage({ canceled: 1, saved: 1 }, 2, 'ios')).toBe('Canceled 1 item · 1 saved');
  });
});
