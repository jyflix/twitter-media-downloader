import { describe, expect, it } from 'vitest';
import { formatBytes, formatCount, formatDuration, formatEta, formatPercent, formatSpeed } from '../format';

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
