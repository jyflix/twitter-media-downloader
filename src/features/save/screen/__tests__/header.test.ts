import { describe, expect, it } from 'vitest';

import { tourLabelFits } from '../header';

describe('How it works in the Save header (6.30)', () => {
  it('has its words on every phone at the default text size', () => {
    for (const width of [320, 360, 375, 393, 412, 430]) expect(tourLabelFits(width, 1)).toBe(true);
    expect(tourLabelFits(320, 0.85)).toBe(true);
  });

  it('keeps only its glyph where the grown texts would not fit side by side', () => {
    expect(tourLabelFits(320, 1.15)).toBe(false);
    expect(tourLabelFits(360, 1.15)).toBe(true);
    expect(tourLabelFits(360, 1.3)).toBe(false);
    expect(tourLabelFits(412, 1.3)).toBe(true);
    expect(tourLabelFits(412, 1.5)).toBe(false);
    expect(tourLabelFits(430, 2)).toBe(false);
    expect(tourLabelFits(820, 2)).toBe(true);
  });
});
