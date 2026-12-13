import { describe, expect, it } from 'vitest';
import {
  formatBytes,
  formatCount,
  formatCountdown,
  formatDuration,
  formatEta,
  formatInteger,
  formatPercent,
  formatSpeed,
  formatWait,
  plural,
} from '../format';

describe('formatBytes', () => {
  it.each([
    [0, '0 B'],
    [900, '900 B'],
    [1500, '1.5 KB'],
    [999_600, '1 MB'],
    [1_500_000, '1.5 MB'],
    [9_960_000, '10 MB'],
    [24_117_248, '24 MB'],
    [148_150_000, '148 MB'],
    [1_200_000_000, '1.2 GB'],
  ])('%d → %s', (bytes, text) => {
    expect(formatBytes(bytes)).toBe(text);
  });

  it('marks estimates and ignores bad input', () => {
    expect(formatBytes(24_000_000, { approximate: true })).toBe('~24 MB');
    expect(formatBytes(undefined)).toBe('');
    expect(formatBytes(Number.NaN)).toBe('');
    expect(formatBytes(-1)).toBe('');
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0:00'],
    [5_000, '0:05'],
    [114_322, '1:54'],
    [600_000, '10:00'],
    [3_723_000, '1:02:03'],
  ])('%d → %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
  it('ignores bad input', () => expect(formatDuration(undefined)).toBe(''));
});

describe('formatSpeed / formatEta / formatPercent', () => {
  it('formats transfer details', () => {
    expect(formatSpeed(2_400_000)).toBe('2.4 MB/s');
    expect(formatSpeed(0)).toBe('');
    expect(formatEta(0.2)).toBe('1 s left');
    expect(formatEta(8)).toBe('8 s left');
    expect(formatEta(61)).toBe('2 min left');
    expect(formatEta(3600)).toBe('1 h left');
    expect(formatEta(3900)).toBe('1 h 5 min left');
    expect(formatPercent(0.427)).toBe('42%');
    expect(formatPercent(1.2)).toBe('100%');
    expect(formatPercent(-1)).toBe('0%');
  });
});

describe('formatCount', () => {
  it.each([
    [0, '0'],
    [999, '999'],
    [1000, '1K'],
    [33_703, '33.7K'],
    [120_044, '120K'],
    [999_960, '1M'],
    [1_250_000, '1.3M'],
    [2_000_000_000, '2B'],
  ])('%d → %s', (value, text) => {
    expect(formatCount(value)).toBe(text);
  });
});

// The 9.4 formatters added for error copy and plural keys.
describe('formatCountdown', () => {
  it('rounds up to whole seconds, as m:ss', () => {
    expect(formatCountdown(24_000)).toBe('0:24');
    expect(formatCountdown(165_000)).toBe('2:45');
    expect(formatCountdown(600_000)).toBe('10:00');
    expect(formatCountdown(23_001)).toBe('0:24');
    expect(formatCountdown(59_999)).toBe('1:00');
  });

  it('never goes below 0:00, and ignores bad input', () => {
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(-1500)).toBe('0:00');
    expect(formatCountdown(undefined)).toBe('');
    expect(formatCountdown(Number.NaN)).toBe('');
  });
});

describe('formatWait', () => {
  it('reads "{n} s" up to 90 s, rounded up', () => {
    expect(formatWait(24_000)).toBe('24 s');
    expect(formatWait(23_200)).toBe('24 s');
    expect(formatWait(90_000)).toBe('90 s');
  });

  it('reads "{n} min" over 90 s, rounded up', () => {
    expect(formatWait(90_001)).toBe('2 min');
    expect(formatWait(165_000)).toBe('3 min');
    expect(formatWait(180_000)).toBe('3 min');
    expect(formatWait(181_000)).toBe('4 min');
  });

  it('with `minutes`, reads whole minutes to the end, rounded up', () => {
    expect(formatWait(165_000, { minutes: true })).toBe('3 min');
    expect(formatWait(90_000, { minutes: true })).toBe('2 min');
    expect(formatWait(60_000, { minutes: true })).toBe('1 min');
    expect(formatWait(1, { minutes: true })).toBe('1 min');
  });

  it('never goes below 0 s, and ignores bad input', () => {
    expect(formatWait(-1)).toBe('0 s');
    expect(formatWait(Number.POSITIVE_INFINITY)).toBe('');
  });
});

describe('formatInteger', () => {
  it('writes whole numbers with comma thousands separators', () => {
    expect(formatInteger(0)).toBe('0');
    expect(formatInteger(999)).toBe('999');
    expect(formatInteger(1204)).toBe('1,204');
    expect(formatInteger(33_700)).toBe('33,700');
    expect(formatInteger(1_234_567)).toBe('1,234,567');
    expect(formatInteger(-4200)).toBe('-4,200');
    expect(formatInteger(2.6)).toBe('3');
  });

  it('ignores bad input', () => {
    expect(formatInteger(undefined)).toBe('');
    expect(formatInteger(Number.NaN)).toBe('');
  });
});

describe('plural', () => {
  it('picks `one` for exactly 1 and `other` for anything else', () => {
    const forms = { one: '{count} item', other: '{count} items' };
    expect(plural(1, forms)).toBe('{count} item');
    for (const count of [0, 2, 1.5, -1, 1204]) expect(plural(count, forms)).toBe('{count} items');
  });
});
