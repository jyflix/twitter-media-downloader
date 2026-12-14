import { describe, expect, it } from 'vitest';

import { monogram } from '../monogram';

describe('avatar monogram (9.8)', () => {
  it('takes the first letter or digit of the name, uppercased', () => {
    expect(monogram('nasa', 'nasa')).toBe('N');
    expect(monogram('SpaceX', 'SpaceX')).toBe('S');
    expect(monogram('  @élan vital', 'elan')).toBe('É');
    expect(monogram('🚀 orbital daily', 'orbitaldaily')).toBe('O');
    expect(monogram('123 News', 'news123')).toBe('1');
    expect(monogram('東京', 'tokyo')).toBe('東');
    expect(monogram('ömer', 'omer')).toBe('Ö');
  });

  it('keeps the combining marks of the letter', () => {
    expect(monogram('e\u0301lan', 'elan')).toBe('E\u0301');
  });

  it('falls back to the handle when the name has no letter or digit', () => {
    expect(monogram('🚀🚀', 'mara')).toBe('M');
    expect(monogram('', '_9lives')).toBe('9');
    expect(monogram(undefined, 'abc')).toBe('A');
  });

  it('shows the user icon when neither has a letter or digit', () => {
    expect(monogram('🚀', '__')).toBeNull();
    expect(monogram('', '')).toBeNull();
    expect(monogram(undefined, undefined)).toBeNull();
  });

  it('never draws an X, in any case, width or script', () => {
    expect(monogram('X', 'X')).toBeNull();
    expect(monogram('xAI', 'xai')).toBeNull();
    expect(monogram('Ｘ fullwidth', 'a')).toBeNull();
    expect(monogram('𝐗 bold', 'a')).toBeNull();
    expect(monogram('ⅹ roman ten', 'a')).toBeNull();
    expect(monogram('\u03C7 chi', 'a')).toBeNull();
    expect(monogram('\u0425 ha', 'a')).toBeNull();
    expect(monogram('x\u0302 hat', 'a')).toBeNull();
    // The rule reads the character shown, not the first letter anywhere: an X later in the name is fine.
    expect(monogram('Max', 'max')).toBe('M');
    // The X is not skipped for the handle: the icon shows.
    expect(monogram('Xavier', 'avier')).toBeNull();
  });

  it('keeps a letter whose capital is several letters', () => {
    expect(monogram('ßeta', 'beta')).toBe('ß');
  });
});
