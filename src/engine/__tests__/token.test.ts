import { describe, expect, it } from 'vitest';
import { doubleToRadixString, embedToken } from '../token';

/** Deterministic PRNG so failures are reproducible. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('doubleToRadixString', () => {
  it('matches V8 Number#toString(radix) across magnitudes and radices', () => {
    const random = mulberry32(42);
    let checked = 0;
    for (let i = 0; i < 4000; i++) {
      const exponent = Math.floor(random() * 80) - 40;
      const value = (random() - 0.5) * 10 ** exponent;
      for (const radix of [2, 3, 7, 10, 16, 32, 36]) {
        expect(doubleToRadixString(value, radix)).toBe(value.toString(radix));
        checked++;
      }
    }
    expect(checked).toBe(28000);
  });

  it('handles special values', () => {
    for (const value of [
      0,
      -0,
      1,
      -1,
      0.5,
      Number.MAX_SAFE_INTEGER,
      2 ** 60,
      Number.MIN_VALUE,
      Number.MAX_VALUE,
      Number.NaN,
      Infinity,
      -Infinity,
    ]) {
      expect(doubleToRadixString(value, 36)).toBe(value.toString(36));
    }
  });

  it('rejects invalid radices', () => {
    expect(() => doubleToRadixString(1, 1)).toThrow(RangeError);
    expect(() => doubleToRadixString(1, 37)).toThrow(RangeError);
  });
});

describe('embedToken', () => {
  it('matches the token the embed widget computes', () => {
    const reference = (id: string) => ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');
    for (const id of [
      '20',
      '1732824684683784516',
      '1866123456789012345',
      '1577719286659006464',
      '1600649710662213632',
      '1623739803874349067',
    ]) {
      expect(embedToken(id)).toBe(reference(id));
    }
    expect(embedToken('1732824684683784516')).toBe('477tursh5n9');
    expect(embedToken('20')).toBe('6dq1a2xwd93');
  });
});
