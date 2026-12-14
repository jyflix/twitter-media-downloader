import { describe, expect, it } from 'vitest';

import { strings } from '@/copy/strings';

import {
  formatBitrate,
  formatBytePair,
  formatBytes,
  formatBytesPrecise,
  formatCount,
  formatCountdown,
  formatDate,
  formatDateTime,
  formatDuration,
  formatEta,
  formatInteger,
  formatPercent,
  formatRelativeTime,
  formatSavedAgo,
  formatSectionTitle,
  formatShortDate,
  formatSpeed,
  formatWait,
  percentFloor,
  plural,
  spokenBitrate,
  spokenBytePair,
  spokenBytes,
  spokenBytesPrecise,
  spokenCount,
  spokenCountdown,
  spokenDate,
  spokenDateTime,
  spokenDuration,
  spokenEta,
  spokenHandle,
  spokenPercent,
  spokenRelativeTime,
  spokenSavedAgo,
  spokenShortDate,
  spokenSpeed,
  spokenWait,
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

  it('rounds down the percent the fraction is, not its floating-point product (9.4)', () => {
    // 0.29 * 100 is 28.999999999999996, 0.57 * 100 is 56.99999999999999.
    expect(formatPercent(0.29)).toBe('29%');
    expect(formatPercent(0.57)).toBe('57%');
    expect(formatPercent(0.58)).toBe('58%');
    expect(formatPercent(0.999)).toBe('99%');
    // A byte short of a gigabyte still isn't complete.
    expect(formatPercent((1e9 - 1) / 1e9)).toBe('99%');
    for (let total = 1; total <= 300; total++) {
      for (let done = 0; done <= total; done++) expect(percentFloor(done / total)).toBe(Math.floor((done * 100) / total));
    }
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

// --- The rest of 9.4: sizes at a fixed precision, bitrates, dates, and every spoken form ---

describe('formatBytePair', () => {
  it.each([
    [14_930_000, 24_010_000, '14.9 of 24.0 MB'],
    [400_000, 24_010_000, '0.4 of 24.0 MB'],
    [54_200_000, 118_000_000, '54.2 of 118 MB'],
    [412_000, 900_000, '412 of 900 KB'],
    [2_600_000, 4_300_000, '2.6 of 4.3 MB'],
    [1_200_000_000, 3_400_000_000, '1.2 of 3.4 GB'],
    [400, 900, '400 of 900 B'],
    [0, 24_010_000, '0.0 of 24.0 MB'],
    [0, 0, '0 of 0 B'],
  ])('(%d, %d) → %s (the 9.4 examples)', (done, total, text) => {
    expect(formatBytePair(done, total)).toBe(text);
  });

  it('marks an estimated total with "~"', () => {
    expect(formatBytePair(14_930_000, 23_925_000, { approximate: true })).toBe('14.9 of ~23.9 MB');
    expect(formatBytePair(54_200_000, 118_000_000, { approximate: true })).toBe('54.2 of ~118 MB');
  });

  it('takes the unit from the total, carrying a total that rounds to 1000 into the next unit', () => {
    expect(formatBytePair(950_000, 999_960)).toBe('0.9 of 1.0 MB');
    expect(formatBytePair(500, 999_960)).toBe('0.0 of 1.0 MB');
    expect(formatBytePair(950, 999_400)).toBe('0.9 of 999 KB');
    expect(formatBytePair(500, 1500)).toBe('0.5 of 1.5 KB');
  });

  it('rounds done down and the total to nearest, with one decimal under 100 and none from 100', () => {
    expect(formatBytePair(14_999_999, 24_010_000)).toBe('14.9 of 24.0 MB');
    expect(formatBytePair(99_990_000, 118_000_000)).toBe('99.9 of 118 MB');
    expect(formatBytePair(100_000_000, 118_000_000)).toBe('100 of 118 MB');
    expect(formatBytePair(100_900_000, 118_000_000)).toBe('100 of 118 MB');
    expect(formatBytePair(1_000_000, 99_960_000)).toBe('1.0 of 100 MB');
    expect(formatBytePair(1_000_000, 99_940_000)).toBe('1.0 of 99.9 MB');
  });

  it('never reads complete before the last byte, and always at it', () => {
    // 24_010_000 rounds down to "24.0", where done would also land.
    expect(formatBytePair(24_005_000, 24_010_000)).toBe('23.9 of 24.0 MB');
    expect(formatBytePair(24_009_999, 24_010_000)).toBe('23.9 of 24.0 MB');
    expect(formatBytePair(118_300_000, 118_400_000)).toBe('117 of 118 MB');
    expect(formatBytePair(100_200_000, 100_400_000)).toBe('99.9 of 100 MB');
    expect(formatBytePair(24_010_000, 24_010_000)).toBe('24.0 of 24.0 MB');
    // 23_960_000 rounds up to "24.0": done reads it only at the last byte.
    expect(formatBytePair(23_959_999, 23_960_000)).toBe('23.9 of 24.0 MB');
    expect(formatBytePair(23_960_000, 23_960_000)).toBe('24.0 of 24.0 MB');
    expect(formatBytePair(25_000_000, 24_010_000)).toBe('24.0 of 24.0 MB');
  });

  it('shows done as it is against an estimate, even past it', () => {
    expect(formatBytePair(23_920_000, 23_925_000, { approximate: true })).toBe('23.9 of ~23.9 MB');
    expect(formatBytePair(25_000_000, 23_925_000, { approximate: true })).toBe('25.0 of ~23.9 MB');
  });

  it('handles very large sizes in TB', () => {
    expect(formatBytePair(1_234_000_000_000, 5_000_000_000_000)).toBe('1.2 of 5.0 TB');
    expect(formatBytePair(5e15, 5e15)).toBe('5000 of 5000 TB');
  });

  it('ignores bad input', () => {
    for (const [done, total] of [
      [undefined, 1000],
      [1000, undefined],
      [Number.NaN, 1000],
      [1000, Number.NaN],
      [-1, 1000],
      [1000, -1],
      [Number.POSITIVE_INFINITY, 1000],
    ]) {
      expect(formatBytePair(done, total)).toBe('');
      expect(spokenBytePair(done, total)).toBe('');
    }
  });
});

describe('spokenBytePair', () => {
  it('drops a trailing ".0", spells the unit and says "about" for an estimate (9.4)', () => {
    expect(spokenBytePair(14_930_000, 24_010_000)).toBe('14.9 of 24 megabytes');
    expect(spokenBytePair(14_930_000, 23_925_000, { approximate: true })).toBe('14.9 of about 23.9 megabytes');
    expect(spokenBytePair(2_600_000, 4_300_000)).toBe('2.6 of 4.3 megabytes');
    expect(spokenBytePair(24_010_000, 24_010_000)).toBe('24 of 24 megabytes');
    expect(spokenBytePair(54_200_000, 118_000_000)).toBe('54.2 of 118 megabytes');
    expect(spokenBytePair(412_000, 900_000)).toBe('412 of 900 kilobytes');
    expect(spokenBytePair(400, 900)).toBe('400 of 900 bytes');
    expect(spokenBytePair(1_200_000_000, 3_400_000_000)).toBe('1.2 of 3.4 gigabytes');
  });

  it('makes the unit agree with the total', () => {
    expect(spokenBytePair(400_000, 1_000_000)).toBe('0.4 of 1 megabyte');
    expect(spokenBytePair(0, 1)).toBe('0 of 1 byte');
    expect(spokenBytePair(0, 0)).toBe('0 of 0 bytes');
  });
});

describe('formatBytesPrecise / spokenBytesPrecise', () => {
  it.each([
    [24_010_000, '24.0 MB', '24 megabytes'],
    [4_300_000, '4.3 MB', '4.3 megabytes'],
    [118_000_000, '118 MB', '118 megabytes'],
    [3_400_000_000, '3.4 GB', '3.4 gigabytes'],
    [14_930_000, '14.9 MB', '14.9 megabytes'],
    [900, '900 B', '900 bytes'],
    [1, '1 B', '1 byte'],
    [0, '0 B', '0 bytes'],
    [1_000_000, '1.0 MB', '1 megabyte'],
    [999_960, '1.0 MB', '1 megabyte'],
    [99_940_000, '99.9 MB', '99.9 megabytes'],
    [99_950_000, '100 MB', '100 megabytes'],
    [999_400_000, '999 MB', '999 megabytes'],
    [999_600_000, '1.0 GB', '1 gigabyte'],
    [5e15, '5000 TB', '5000 terabytes'],
  ])('%d → %s, spoken %s', (bytes, text, spoken) => {
    expect(formatBytesPrecise(bytes)).toBe(text);
    expect(spokenBytesPrecise(bytes)).toBe(spoken);
  });

  it('ignores bad input', () => {
    for (const bytes of [undefined, Number.NaN, -1, Number.POSITIVE_INFINITY]) {
      expect(formatBytesPrecise(bytes)).toBe('');
      expect(spokenBytesPrecise(bytes)).toBe('');
    }
  });
});

describe('formatBitrate / spokenBitrate', () => {
  it.each([
    [2_200_000, '2.2 Mbps', '2.2 megabits per second'],
    [1_100_000, '1.1 Mbps', '1.1 megabits per second'],
    [550_000, '550 kbps', '550 kilobits per second'],
    [280_000, '280 kbps', '280 kilobits per second'],
    [1_000_000, '1 Mbps', '1 megabit per second'],
    [1_049_999, '1 Mbps', '1 megabit per second'],
    [1_050_000, '1.1 Mbps', '1.1 megabits per second'],
    [12_345_678, '12.3 Mbps', '12.3 megabits per second'],
    [1_234_567_890, '1234.6 Mbps', '1234.6 megabits per second'],
    [999_999, '999 kbps', '999 kilobits per second'],
    [1000, '1 kbps', '1 kilobit per second'],
    [999, '0 kbps', '0 kilobits per second'],
  ])('%d → %s, spoken %s', (bitsPerSecond, text, spoken) => {
    expect(formatBitrate(bitsPerSecond)).toBe(text);
    expect(spokenBitrate(bitsPerSecond)).toBe(spoken);
  });

  it('is empty at 0 (GIF variants) and for bad input', () => {
    for (const bitsPerSecond of [0, undefined, Number.NaN, -1, Number.POSITIVE_INFINITY]) {
      expect(formatBitrate(bitsPerSecond)).toBe('');
      expect(spokenBitrate(bitsPerSecond)).toBe('');
    }
  });
});

describe('spokenBytes', () => {
  it('spells the unit, says "about" for an estimate and agrees with exactly 1 (9.4)', () => {
    expect(spokenBytes(24_117_248)).toBe('24 megabytes');
    expect(spokenBytes(24_000_000, { approximate: true })).toBe('about 24 megabytes');
    expect(spokenBytes(118_000_000, { approximate: true })).toBe('about 118 megabytes');
    expect(spokenBytes(900)).toBe('900 bytes');
    expect(spokenBytes(850_000)).toBe('850 kilobytes');
    expect(spokenBytes(3_400_000_000)).toBe('3.4 gigabytes');
    expect(spokenBytes(1_500_000)).toBe('1.5 megabytes');
    expect(spokenBytes(1_000_000)).toBe('1 megabyte');
    expect(spokenBytes(999_600)).toBe('1 megabyte');
    expect(spokenBytes(1)).toBe('1 byte');
    expect(spokenBytes(0)).toBe('0 bytes');
    expect(spokenBytes(2_000_000_000_000)).toBe('2 terabytes');
  });

  it('ignores bad input', () => {
    expect(spokenBytes(undefined)).toBe('');
    expect(spokenBytes(Number.NaN)).toBe('');
    expect(spokenBytes(-1, { approximate: true })).toBe('');
  });
});

describe('spokenSpeed / spokenEta', () => {
  it('reads the Charge caption "2.1 MB/s · 5 s left" as "2.1 megabytes per second, 5 seconds left" (9.4)', () => {
    expect(`${spokenSpeed(2_100_000)}, ${spokenEta(5)}`).toBe('2.1 megabytes per second, 5 seconds left');
  });

  it('spells speeds', () => {
    expect(spokenSpeed(850_000)).toBe('850 kilobytes per second');
    expect(spokenSpeed(1_000_000)).toBe('1 megabyte per second');
    expect(spokenSpeed(0)).toBe('');
    expect(spokenSpeed(undefined)).toBe('');
  });

  it.each([
    [0.2, '1 second left'],
    [5, '5 seconds left'],
    [21, '21 seconds left'],
    [60, '1 minute left'],
    [61, '2 minutes left'],
    [3600, '1 hour left'],
    [3900, '1 hour 5 minutes left'],
    [7260, '2 hours 1 minute left'],
  ])('spokenEta(%d) → %s', (seconds, spoken) => {
    expect(spokenEta(seconds)).toBe(spoken);
  });

  it('ignores bad input', () => {
    expect(spokenEta(undefined)).toBe('');
    expect(spokenEta(-1)).toBe('');
  });
});

describe('spokenDuration / spokenCountdown / spokenWait', () => {
  it.each([
    [87_000, '1 minute 27 seconds'],
    [3_723_000, '1 hour 2 minutes 3 seconds'],
    [42_000, '42 seconds'],
    [5_000, '5 seconds'],
    [1_000, '1 second'],
    [0, '0 seconds'],
    [60_000, '1 minute'],
    [61_000, '1 minute 1 second'],
    [7_200_000, '2 hours'],
    [3_605_000, '1 hour 5 seconds'],
    [3_660_000, '1 hour 1 minute'],
  ])('spokenDuration(%d) → %s', (ms, spoken) => {
    expect(spokenDuration(ms)).toBe(spoken);
  });

  it('reads the scrubber "0:42 of 1:27" as "42 seconds of 1 minute 27 seconds" (12.1)', () => {
    expect(`${spokenDuration(42_000)} of ${spokenDuration(87_000)}`).toBe('42 seconds of 1 minute 27 seconds');
  });

  it.each([
    [24_000, '24 seconds'],
    [165_000, '2 minutes 45 seconds'],
    [600_000, '10 minutes'],
    [23_001, '24 seconds'],
    [1, '1 second'],
    [0, '0 seconds'],
    [-1500, '0 seconds'],
  ])('spokenCountdown(%d) → %s', (ms, spoken) => {
    expect(spokenCountdown(ms)).toBe(spoken);
  });

  it('spells waits', () => {
    expect(spokenWait(24_000)).toBe('24 seconds');
    expect(spokenWait(1)).toBe('1 second');
    expect(spokenWait(90_000)).toBe('90 seconds');
    expect(spokenWait(165_000)).toBe('3 minutes');
    expect(spokenWait(60_000, { minutes: true })).toBe('1 minute');
  });

  it('ignores bad input', () => {
    expect(spokenDuration(undefined)).toBe('');
    expect(spokenDuration(-1)).toBe('');
    expect(spokenCountdown(Number.NaN)).toBe('');
    expect(spokenWait(Number.POSITIVE_INFINITY)).toBe('');
  });
});

describe('spokenPercent / spokenCount / spokenHandle', () => {
  it('reads "62%" as "62 percent", with the same rounding and clamping', () => {
    expect(spokenPercent(0.6219)).toBe('62 percent');
    expect(spokenPercent(0.999)).toBe('99 percent');
    expect(spokenPercent(1)).toBe('100 percent');
    expect(spokenPercent(1.2)).toBe('100 percent');
    expect(spokenPercent(0)).toBe('0 percent');
    expect(spokenPercent(-1)).toBe('0 percent');
    expect(spokenPercent(Number.NaN)).toBe('');
    expect(spokenPercent(undefined)).toBe('');
  });

  it('reads a count from the exact number: "33.7K" is "33,700"', () => {
    expect(formatCount(33_700)).toBe('33.7K');
    expect(spokenCount(33_700)).toBe('33,700');
    expect(spokenCount(33_703)).toBe('33,703');
    expect(spokenCount(1_250_000)).toBe('1,250,000');
    expect(spokenCount(999)).toBe('999');
    expect(spokenCount(999.7)).toBe('999');
    expect(spokenCount(1)).toBe('1');
    expect(spokenCount(0)).toBe('0');
    expect(spokenCount(-1)).toBe('');
    expect(spokenCount(Number.NaN)).toBe('');
    expect(spokenCount(undefined)).toBe('');
  });

  it('reads "@nasa" as "at nasa"', () => {
    expect(spokenHandle('nasa')).toBe('at nasa');
    expect(spokenHandle('@nasa')).toBe('at nasa');
    expect(spokenHandle(' @NASA ')).toBe('at NASA');
    expect(spokenHandle('')).toBe('');
    expect(spokenHandle('@')).toBe('');
    expect(spokenHandle(undefined)).toBe('');
  });
});

// Local time throughout, as the app reads dates (9.4). 2026-12-13 is a Sunday.
const NOW = new Date(2026, 11, 13, 14, 2);
const earlier = (ms: number) => new Date(NOW.getTime() - ms);
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

describe('formatRelativeTime / spokenRelativeTime', () => {
  it.each([
    [0, 'now', 'just now'],
    [59 * SECOND, 'now', 'just now'],
    [MINUTE, '1m', '1 minute ago'],
    [5 * MINUTE + 59 * SECOND, '5m', '5 minutes ago'],
    [59 * MINUTE + 59 * SECOND, '59m', '59 minutes ago'],
    [HOUR, '1h', '1 hour ago'],
    [2 * HOUR + 59 * MINUTE, '2h', '2 hours ago'],
    [23 * HOUR + 59 * MINUTE, '23h', '23 hours ago'],
    [24 * HOUR, 'Dec 12', 'December 12'],
    // Up to 5 min in the future is clock skew; further is a date.
    [-4 * MINUTE, 'now', 'just now'],
    [-5 * MINUTE, 'now', 'just now'],
    [-5 * MINUTE - 1, 'Dec 13', 'December 13'],
  ])('%d ms before now → %s, spoken %s', (ms, text, spoken) => {
    expect(formatRelativeTime(earlier(ms), NOW)).toBe(text);
    expect(spokenRelativeTime(earlier(ms), NOW)).toBe(spoken);
  });

  it('writes the date in the same calendar year, and the year otherwise', () => {
    expect(formatRelativeTime(new Date(2026, 2, 3, 9, 30), NOW)).toBe('Mar 3');
    expect(spokenRelativeTime(new Date(2026, 2, 3, 9, 30), NOW)).toBe('March 3');
    expect(formatRelativeTime(new Date(2024, 2, 3), NOW)).toBe('Mar 3, 2024');
    expect(spokenRelativeTime(new Date(2024, 2, 3), NOW)).toBe('March 3, 2024');
    expect(formatRelativeTime(new Date(2027, 0, 2), NOW)).toBe('Jan 2, 2027');
    // Calendar years in local time.
    expect(formatRelativeTime(new Date(2025, 11, 31, 12), new Date(2026, 0, 2))).toBe('Dec 31, 2025');
  });

  it('takes Dates, epoch milliseconds and ISO strings', () => {
    expect(formatRelativeTime(earlier(2 * HOUR).getTime(), NOW.getTime())).toBe('2h');
    expect(formatRelativeTime(earlier(5 * MINUTE).toISOString(), NOW)).toBe('5m');
  });

  it('ignores bad input', () => {
    for (const [date, now] of [
      [undefined, NOW],
      [NOW, undefined],
      ['not a date', NOW],
      [Number.NaN, NOW],
      [1e300, NOW],
      [new Date(Number.NaN), NOW],
    ] as const) {
      expect(formatRelativeTime(date, now)).toBe('');
      expect(spokenRelativeTime(date, now)).toBe('');
    }
  });
});

describe('formatShortDate / spokenShortDate', () => {
  it('writes "Mar 3" in the current year and "Mar 3, 2024" otherwise (9.4)', () => {
    expect(formatShortDate(new Date(2026, 2, 3), NOW)).toBe('Mar 3');
    expect(formatShortDate(new Date(2024, 2, 3), NOW)).toBe('Mar 3, 2024');
    expect(formatShortDate(NOW, NOW)).toBe('Dec 13');
    expect(spokenShortDate(new Date(2026, 2, 3), NOW)).toBe('March 3');
    expect(spokenShortDate(new Date(2024, 2, 3), NOW)).toBe('March 3, 2024');
  });

  it('ignores bad input', () => {
    expect(formatShortDate(undefined, NOW)).toBe('');
    expect(formatShortDate(NOW, 'never')).toBe('');
    expect(spokenShortDate('never', NOW)).toBe('');
  });
});

describe('formatDate / spokenDate', () => {
  it('always writes the year (9.4)', () => {
    expect(formatDate(NOW)).toBe('Dec 13, 2026');
    expect(spokenDate(NOW)).toBe('December 13, 2026');
  });

  it('uses fixed English month names', () => {
    const months = Array.from({ length: 12 }, (_, month) => formatDate(new Date(2026, month, 1)).split(' ')[0]);
    expect(months).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    const names = Array.from({ length: 12 }, (_, month) => spokenDate(new Date(2026, month, 1)).split(' ')[0]);
    expect(names).toEqual([
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ]);
  });

  it('ignores bad input', () => {
    expect(formatDate(undefined)).toBe('');
    expect(spokenDate('never')).toBe('');
  });
});

describe('formatDateTime / spokenDateTime', () => {
  const POSTED = new Date(2026, 11, 11, 14, 2);

  it('follows the clock setting, and reads null as 24-hour (9.4)', () => {
    expect(formatDateTime(POSTED, true)).toBe('Dec 11, 2026, 14:02');
    expect(formatDateTime(POSTED, false)).toBe('Dec 11, 2026, 2:02 PM');
    expect(formatDateTime(POSTED, null)).toBe('Dec 11, 2026, 14:02');
    expect(spokenDateTime(POSTED, true)).toBe('December 11, 2026, 14:02');
    expect(spokenDateTime(POSTED, false)).toBe('December 11, 2026, 2:02 PM');
  });

  it('pads 24-hour hours, and names midnight and noon 12 on a 12-hour clock', () => {
    expect(formatDateTime(new Date(2026, 0, 5, 9, 5), true)).toBe('Jan 5, 2026, 09:05');
    expect(formatDateTime(new Date(2026, 0, 5, 9, 5), false)).toBe('Jan 5, 2026, 9:05 AM');
    expect(formatDateTime(new Date(2026, 0, 5, 0, 0), true)).toBe('Jan 5, 2026, 00:00');
    expect(formatDateTime(new Date(2026, 0, 5, 0, 0), false)).toBe('Jan 5, 2026, 12:00 AM');
    expect(formatDateTime(new Date(2026, 0, 5, 12, 0), false)).toBe('Jan 5, 2026, 12:00 PM');
    expect(formatDateTime(new Date(2026, 0, 5, 23, 59), false)).toBe('Jan 5, 2026, 11:59 PM');
  });

  it('ignores bad input', () => {
    expect(formatDateTime(undefined, true)).toBe('');
    expect(spokenDateTime(Number.NaN, false)).toBe('');
  });
});

describe('formatSectionTitle', () => {
  const at = (month: number, day: number, hour = 12) => new Date(2026, month, day, hour);
  const SUNDAY = 1;
  const SATURDAY = 7;

  it('says Today and Yesterday by calendar day, in local time', () => {
    expect(formatSectionTitle(at(11, 13, 0), NOW)).toBe('Today');
    expect(formatSectionTitle(new Date(2026, 11, 13, 23, 59), NOW)).toBe('Today');
    expect(formatSectionTitle(new Date(2026, 11, 12, 23, 59), new Date(2026, 11, 13, 0, 1))).toBe('Yesterday');
    expect(formatSectionTitle(at(11, 12, 0), NOW)).toBe('Yesterday');
  });

  it('says "Earlier this week" back to the first day of the week, Monday when the setting is null', () => {
    // Sunday the 13th: the week began on Monday the 7th.
    expect(formatSectionTitle(at(11, 11), NOW, null)).toBe('Earlier this week');
    expect(formatSectionTitle(at(11, 7, 0), NOW, null)).toBe('Earlier this week');
    expect(formatSectionTitle(at(11, 6, 23), NOW, null)).toBe('December 2026');
    expect(formatSectionTitle(at(11, 7), NOW)).toBe('Earlier this week');
  });

  it('starts the week on the given weekday (1 = Sunday)', () => {
    // Sunday start: Sunday the 13th is the first day, so the 11th is last week; Yesterday still wins for the 12th.
    expect(formatSectionTitle(at(11, 12), NOW, SUNDAY)).toBe('Yesterday');
    expect(formatSectionTitle(at(11, 11), NOW, SUNDAY)).toBe('December 2026');
    // Wednesday the 16th: the week began on Sunday the 13th.
    const wednesday = at(11, 16, 9);
    expect(formatSectionTitle(at(11, 14), wednesday, SUNDAY)).toBe('Earlier this week');
    expect(formatSectionTitle(at(11, 13), wednesday, SUNDAY)).toBe('Earlier this week');
    expect(formatSectionTitle(at(11, 12), wednesday, SUNDAY)).toBe('December 2026');
    expect(formatSectionTitle(at(11, 14), wednesday, SATURDAY)).toBe('Earlier this week');
    expect(formatSectionTitle(at(11, 12), wednesday, SATURDAY)).toBe('Earlier this week');
    expect(formatSectionTitle(at(11, 11), wednesday, SATURDAY)).toBe('December 2026');
  });

  it('reads an unknown weekday setting as Monday', () => {
    for (const weekday of [0, 8, 2.5, Number.NaN, undefined]) {
      expect(formatSectionTitle(at(11, 7), NOW, weekday)).toBe('Earlier this week');
      expect(formatSectionTitle(at(11, 6), NOW, weekday)).toBe('December 2026');
    }
  });

  it('writes the month and year for anything older, and for days after today', () => {
    expect(formatSectionTitle(at(10, 30), NOW)).toBe('November 2026');
    expect(formatSectionTitle(new Date(2025, 11, 31), NOW)).toBe('December 2025');
    expect(formatSectionTitle(new Date(2026, 11, 14, 9), NOW)).toBe('December 2026');
    expect(formatSectionTitle(new Date(2027, 0, 1), NOW)).toBe('January 2027');
    // Yesterday across a year boundary is still Yesterday.
    expect(formatSectionTitle(new Date(2025, 11, 31, 20), new Date(2026, 0, 1, 8))).toBe('Yesterday');
  });

  it('uses the Library section strings of 10.4', () => {
    expect(formatSectionTitle(at(11, 13), NOW)).toBe(strings.library.section.today);
    expect(formatSectionTitle(at(11, 12), NOW)).toBe(strings.library.section.yesterday);
    expect(formatSectionTitle(at(11, 10), NOW)).toBe(strings.library.section.thisWeek);
  });

  it('ignores bad input', () => {
    expect(formatSectionTitle(undefined, NOW)).toBe('');
    expect(formatSectionTitle(NOW, 'never')).toBe('');
  });
});

describe('formatSavedAgo / spokenSavedAgo', () => {
  it.each([
    [0, 'Saved just now', 'Saved just now'],
    [59 * SECOND, 'Saved just now', 'Saved just now'],
    [-4 * MINUTE, 'Saved just now', 'Saved just now'],
    [MINUTE, 'Saved 1 min ago', 'Saved 1 minute ago'],
    [2 * MINUTE, 'Saved 2 min ago', 'Saved 2 minutes ago'],
    [59 * MINUTE + 59 * SECOND, 'Saved 59 min ago', 'Saved 59 minutes ago'],
    [HOUR, 'Saved 1 h ago', 'Saved 1 hour ago'],
    [3 * HOUR + 30 * MINUTE, 'Saved 3 h ago', 'Saved 3 hours ago'],
    [23 * HOUR + 59 * MINUTE, 'Saved 23 h ago', 'Saved 23 hours ago'],
    [2 * 24 * HOUR, 'Saved Dec 11', 'Saved December 11'],
  ])('%d ms before now → %s, spoken %s (9.4)', (ms, text, spoken) => {
    expect(formatSavedAgo(earlier(ms), NOW)).toBe(text);
    expect(spokenSavedAgo(earlier(ms), NOW)).toBe(spoken);
  });

  it('adds the year outside the current one', () => {
    expect(formatSavedAgo(new Date(2025, 11, 11), NOW)).toBe('Saved Dec 11, 2025');
    expect(spokenSavedAgo(new Date(2025, 11, 11), NOW)).toBe('Saved December 11, 2025');
  });

  it('ignores bad input', () => {
    expect(formatSavedAgo(undefined, NOW)).toBe('');
    expect(spokenSavedAgo(NOW, undefined)).toBe('');
  });
});
