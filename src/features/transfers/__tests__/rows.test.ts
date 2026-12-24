import { describe, expect, it } from 'vitest';

import { cancelMessage, endedAnnouncement, hasEnded, transferRow, typeWord } from '../rows';
import { gif, job, photo, video } from './fixtures';

describe('typeWord', () => {
  it('lowers a capitalized type word and keeps an acronym', () => {
    expect(typeWord('video', 'ios')).toBe('video');
    expect(typeWord('photo', 'android')).toBe('photo');
    expect(typeWord('gif', 'ios')).toBe('GIF');
  });
});

describe('transferRow (6.16)', () => {
  it('waiting: a clock and "Waiting" in tertiary, nothing to tap', () => {
    expect(transferRow(job(video(1)), 'waiting', 'ios')).toEqual({
      text: 'Waiting',
      color: 'text.tertiary',
      icon: { name: 'clock', color: 'text.tertiary' },
    });
  });

  it('stalled: "Waiting for the file…"', () => {
    const stalled = job(video(1), { status: 'downloading', bytesWritten: 1_000, totalBytes: 4_000 });
    expect(transferRow(stalled, 'stalled', 'ios')).toEqual({ text: 'Waiting for the file…', color: 'text.secondary' });
  });

  it('paused offline waits for the connection, with no pause icon and no action', () => {
    const offline = job(photo(2), { status: 'paused', pauseReason: 'offline' });
    expect(transferRow(offline, 'paused', 'ios')).toEqual({ text: 'Waiting for connection…', color: 'text.secondary' });
  });

  it('paused at a relaunch offers Resume; held for Undo it only shows Paused', () => {
    const paused = { text: 'Paused', color: 'text.secondary', icon: { name: 'pause', color: 'text.secondary' } };
    expect(transferRow(job(video(1), { status: 'paused', pauseReason: 'relaunch' }), 'paused', 'android')).toEqual({
      ...paused,
      action: { kind: 'resume', accessibilityLabel: 'Resume' },
    });
    expect(transferRow(job(video(1), { status: 'paused', pauseReason: 'cancel' }), 'paused', 'android')).toEqual(paused);
  });

  it('saving has nothing to tap', () => {
    expect(transferRow(job(video(1), { status: 'saving' }), 'saving', 'ios')).toEqual({ text: 'Saving…', color: 'text.secondary' });
  });

  it('failed: "Failed" in danger and a Retry labeled with the item', () => {
    expect(transferRow(job(photo(4), { status: 'failed' }), 'failed', 'ios')).toEqual({
      text: 'Failed',
      color: 'status.danger',
      action: { kind: 'retry', accessibilityLabel: 'Retry photo 4' },
    });
    expect(transferRow(job(gif(2), { status: 'failed' }), 'failed', 'ios').action?.accessibilityLabel).toBe('Retry GIF 2');
  });

  it('unavailable is tertiary, with nothing to tap', () => {
    const gone = job(video(1), { status: 'failed', stage: 'resolve' });
    expect(transferRow(gone, 'unavailable', 'ios')).toEqual({ text: 'Unavailable', color: 'text.tertiary' });
  });

  it('ready to save offers Save', () => {
    expect(transferRow(job(video(1), { status: 'ready' }), 'readyToSave', 'ios')).toEqual({
      text: 'Ready to save',
      color: 'text.secondary',
      action: { kind: 'save', accessibilityLabel: 'Save' },
    });
  });

  it('interrupted offers Download again', () => {
    expect(transferRow(job(video(1), { status: 'interrupted' }), 'interrupted', 'android')).toEqual({
      text: 'Interrupted',
      color: 'text.secondary',
      action: { kind: 'downloadAgain', accessibilityLabel: 'Download again' },
    });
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
  it('names the type of a single item, and counts several', () => {
    expect(endedAnnouncement([job(video(1), { status: 'done' })], 'ios')).toBe('Saved video');
    expect(endedAnnouncement([job(photo(1), { status: 'done' })], 'ios')).toBe('Saved photo');
    expect(
      endedAnnouncement([job(video(1), { status: 'done' }), job(gif(2), { status: 'done' }), job(photo(3), { status: 'done' })], 'ios'),
    ).toBe('Saved 3 items');
  });

  it('speaks the failures without the middle dot', () => {
    expect(endedAnnouncement([job(video(1), { status: 'done' }), job(gif(2), { status: 'failed' })], 'android')).toBe('1 save failed');
  });

  it('stays quiet for a batch the user canceled, and for nothing saved', () => {
    expect(endedAnnouncement([job(video(1), { status: 'done' }), job(gif(2), { status: 'cancelled' })], 'ios')).toBeUndefined();
    expect(endedAnnouncement([], 'ios')).toBeUndefined();
  });
});
