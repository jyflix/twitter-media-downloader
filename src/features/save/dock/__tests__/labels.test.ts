/** The Dock's own labels and swap keys (docs/DESIGN.md 4.3, 4.4, 6.15). */
import { describe, expect, it } from 'vitest';

import { captionKey, frozenLeft, swapKey } from '../labels';

describe('frozenLeft', () => {
  it('reads "Paused · 62%" after a cancel and "Stopped at 62%" after a failure, floored', () => {
    expect(frozenLeft('cancel', 0.629, 'ios')).toBe('Paused · 62%');
    expect(frozenLeft('fail', 0.629, 'android')).toBe('Stopped at 62%');
  });

  it('names no percent without a total', () => {
    expect(frozenLeft('cancel', undefined, 'ios')).toBeUndefined();
    expect(frozenLeft('fail', Number.NaN, 'ios')).toBeUndefined();
  });

  it('keeps the percent within 0–100', () => {
    expect(frozenLeft('fail', 1.2, 'ios')).toBe('Stopped at 100%');
    expect(frozenLeft('cancel', -1, 'ios')).toBe('Paused · 0%');
  });
});

describe('swapKey', () => {
  it('keeps a countdown and a size in place', () => {
    expect(swapKey('Retry now · 0:24')).toBe(swapKey('Retry now · 0:23'));
    expect(swapKey('Save video · 24 MB')).toBe(swapKey('Save video · 12.5 MB'));
  });

  it('cross-fades a new text', () => {
    expect(swapKey('Finding post…')).not.toBe(swapKey('Save video · 24 MB'));
    expect(swapKey('Save video · 24 MB')).not.toBe(swapKey('Save GIF · 24 MB'));
  });
});

describe('captionKey', () => {
  const caption = (text: string) => ({ text, tone: 'secondary', focusable: false }) as const;

  it('updates the transfer and countdown captions in place within their row', () => {
    expect(captionKey(15, caption('2.1 MB/s · 5 s left'))).toBe(captionKey(15, caption('Waiting for the file…')));
    expect(captionKey(23, caption('Try again in 0:24'))).toBe(captionKey(23, caption('Try again in 0:23')));
    expect(captionKey(14, caption('Starting…'))).not.toBe(captionKey(15, caption('Starting…')));
  });

  it('cross-fades other captions when their text changes', () => {
    expect(captionKey(6, caption('Finding post…'))).not.toBe(captionKey(6, caption('Still looking…')));
    expect(captionKey(7, caption('Best quality · Saves to Photos'))).toBe(captionKey(7, caption('Best quality · Saves to Photos')));
  });
});
