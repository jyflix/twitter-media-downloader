/**
 * docs/DESIGN.md 3.1.4, recomputed from the token values: every pair it lists, in all four palettes, with WCAG 2.2
 * relative luminance. AA asks 4.5:1 of text and 3:1 of non-text UI (large text would also be 3:1, but 3.1.4 lists
 * none). The Increase Contrast palettes hold text to 7:1 (AAA), as 3.1.4 and 14.7 promise.
 *
 * A pair whose spec values miss the bar is not fixed here: it is listed in KNOWN_FAILURES with its ratio and the
 * smallest fix, its assertion is skipped with that reason, and a guard test fails once it passes, so the skip goes.
 */
import { describe, expect, it } from 'vitest';

import { FIXED, palettes } from '../colors';
import type { ColorTokens, PaletteName } from '../types';

type Rgb = readonly [number, number, number];

/** `#RRGGBB` or `rgba(r,g,b,a)` as 8-bit channels and an alpha. */
function parse(color: string): { rgb: Rgb; alpha: number } {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (hex) return { rgb: [Number.parseInt(hex[1], 16), Number.parseInt(hex[2], 16), Number.parseInt(hex[3], 16)], alpha: 1 };
  const rgba = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(color.replace(/\s/g, ''));
  if (rgba) return { rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])], alpha: Number(rgba[4]) };
  throw new Error(`Not a color this test reads: ${color}`);
}

/** An opaque color's channels. A translucent one has no contrast of its own: composite it over its backdrop. */
function opaque(color: string): Rgb {
  const { rgb, alpha } = parse(color);
  if (alpha !== 1) throw new Error(`${color} is translucent: composite it over the backdrop 3.1.4 names`);
  return rgb;
}

/** `color` drawn over an opaque `backdrop`, rounded to 8-bit channels as the screen shows it. */
function composite(color: string, backdrop: string): Rgb {
  const { rgb, alpha } = parse(color);
  const under = opaque(backdrop);
  const mix = (i: 0 | 1 | 2) => Math.round(rgb[i] * alpha + under[i] * (1 - alpha));
  return [mix(0), mix(1), mix(2)];
}

/** WCAG 2.2 relative luminance of an sRGB color. */
function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

type Kind = 'text' | 'non-text';

type Pair = {
  name: string;
  kind: Kind;
  fg: (colors: ColorTokens) => string;
  bg: (colors: ColorTokens) => string;
  /** The ratios 3.1.4 states for the light and dark palettes. */
  documented: readonly [light: number, dark: number];
};

/** The table of 3.1.4, in its order. The Charge fill is `accent.fill`. */
const PAIRS: readonly Pair[] = [
  { name: 'text.primary on bg.canvas', kind: 'text', fg: (c) => c.text.primary, bg: (c) => c.bg.canvas, documented: [17.93, 17.89] },
  { name: 'text.secondary on bg.field', kind: 'text', fg: (c) => c.text.secondary, bg: (c) => c.bg.field, documented: [7.0, 7.17] },
  { name: 'text.secondary on bg.pressed', kind: 'text', fg: (c) => c.text.secondary, bg: (c) => c.bg.pressed, documented: [6.57, 6.32] },
  { name: 'text.tertiary on bg.field', kind: 'text', fg: (c) => c.text.tertiary, bg: (c) => c.bg.field, documented: [4.92, 5.36] },
  { name: 'text.tertiary on bg.elevated', kind: 'text', fg: (c) => c.text.tertiary, bg: (c) => c.bg.elevated, documented: [5.51, 5.49] },
  { name: 'text.link on bg.surface', kind: 'text', fg: (c) => c.text.link, bg: (c) => c.bg.surface, documented: [6.29, 8.4] },
  { name: 'accent.on on accent.fill', kind: 'text', fg: (c) => c.accent.on, bg: (c) => c.accent.fill, documented: [19.56, 14.87] },
  { name: 'accent.on on accent.pressed', kind: 'text', fg: (c) => c.accent.on, bg: (c) => c.accent.pressed, documented: [13.79, 12.15] },
  { name: 'accent.text on bg.surface', kind: 'text', fg: (c) => c.accent.text, bg: (c) => c.bg.surface, documented: [5.61, 13.78] },
  { name: 'accent.text on accent.soft', kind: 'text', fg: (c) => c.accent.text, bg: (c) => c.accent.soft, documented: [5.08, 9.75] },
  {
    name: 'status.success on its container',
    kind: 'text',
    fg: (c) => c.status.success,
    bg: (c) => c.status.successContainer,
    documented: [4.78, 7.56],
  },
  {
    name: 'status.warning on its container',
    kind: 'text',
    fg: (c) => c.status.warning,
    bg: (c) => c.status.warningContainer,
    documented: [4.73, 7.87],
  },
  {
    name: 'status.danger on its container',
    kind: 'text',
    fg: (c) => c.status.danger,
    bg: (c) => c.status.dangerContainer,
    documented: [4.66, 5.69],
  },
  {
    name: 'status.onDanger on status.danger',
    kind: 'text',
    fg: (c) => c.status.onDanger,
    bg: (c) => c.status.danger,
    documented: [5.33, 6.97],
  },
  {
    name: 'status.info on its container',
    kind: 'text',
    fg: (c) => c.status.info,
    bg: (c) => c.status.infoContainer,
    documented: [5.46, 6.46],
  },
  { name: 'text.onInverse on bg.inverse', kind: 'text', fg: (c) => c.text.onInverse, bg: (c) => c.bg.inverse, documented: [16.52, 17.77] },
  {
    name: 'text.onInverseSecondary on bg.inverse',
    kind: 'text',
    fg: (c) => c.text.onInverseSecondary,
    bg: (c) => c.bg.inverse,
    documented: [8.67, 7.13],
  },
  {
    name: 'accent.onInverse on bg.inverse (Undo)',
    kind: 'text',
    fg: (c) => c.accent.onInverse,
    bg: (c) => c.bg.inverse,
    documented: [12.56, 6.13],
  },
  { name: 'Charge fill vs track', kind: 'non-text', fg: (c) => c.accent.fill, bg: (c) => c.progress.track, documented: [15.96, 9.21] },
  {
    name: 'progress.frozen vs track',
    kind: 'non-text',
    fg: (c) => c.progress.frozen,
    bg: (c) => c.progress.track,
    documented: [4.06, 4.31],
  },
  {
    name: 'progress.labelOnFill on fill',
    kind: 'text',
    fg: (c) => c.progress.labelOnFill,
    bg: (c) => c.accent.fill,
    documented: [19.56, 14.87],
  },
  {
    name: 'Track label (text.primary) on track',
    kind: 'text',
    fg: (c) => c.text.primary,
    bg: (c) => c.progress.track,
    documented: [15.96, 11.01],
  },
  {
    name: 'verified.check on verified.blue',
    kind: 'non-text',
    fg: (c) => c.verified.check,
    bg: (c) => c.verified.blue,
    documented: [6.29, 8.2],
  },
  {
    name: 'verified.check on verified.business',
    kind: 'non-text',
    fg: (c) => c.verified.check,
    bg: (c) => c.verified.business,
    documented: [3.96, 10.34],
  },
  {
    name: 'verified.check on verified.government',
    kind: 'non-text',
    fg: (c) => c.verified.check,
    bg: (c) => c.verified.government,
    documented: [4.98, 8.68],
  },
  { name: 'focus.ring on bg.canvas', kind: 'non-text', fg: (c) => c.focus.ring, bg: (c) => c.bg.canvas, documented: [5.77, 14.97] },
  { name: 'line.strong on bg.field', kind: 'non-text', fg: (c) => c.line.strong, bg: (c) => c.bg.field, documented: [3.1, 3.24] },
];

const PALETTES: readonly PaletteName[] = ['light', 'dark', 'lightHC', 'darkHC'];

function isHighContrast(palette: PaletteName): boolean {
  return palette === 'lightHC' || palette === 'darkHC';
}

function minimum(kind: Kind, palette: PaletteName): number {
  if (kind === 'non-text') return 3;
  return isHighContrast(palette) ? 7 : 4.5;
}

function ratioOf(pair: Pair, palette: PaletteName): number {
  const colors = palettes[palette];
  return contrast(opaque(pair.fg(colors)), opaque(pair.bg(colors)));
}

/**
 * Pairs whose spec values miss their bar, reported rather than changed (docs/DESIGN.md owns the values). Each
 * gives the computed ratio and the smallest change that passes.
 */
const KNOWN_FAILURES: readonly { palette: PaletteName; pair: string; reason: string }[] = [
  {
    palette: 'lightHC',
    pair: 'text.tertiary on bg.field',
    reason:
      '6.22:1 < 7:1. Light HC sets text.tertiary #4D525C and darkens bg.field to #E3E5E9. ' +
      'Smallest fix: lightHC text.tertiary #464A54 (7.03:1).',
  },
  {
    palette: 'lightHC',
    pair: 'line.strong on bg.field',
    reason:
      '2.76:1 < 3:1. Light HC darkens bg.field to #E3E5E9 but keeps line.strong #848A93, the focused-input outline ' +
      'in High Contrast. Smallest fix: add lightHC line.strong #7E838C (3.02:1).',
  },
  {
    palette: 'darkHC',
    pair: 'accent.onInverse on bg.inverse (Undo)',
    reason:
      '6.13:1 < 7:1. Dark HC keeps accent.onInverse #3F6600 on bg.inverse #F3F4F6. ' +
      'Smallest fix: add darkHC accent.onInverse #395C00 (7.06:1).',
  },
];

function knownFailure(palette: PaletteName, pair: Pair): string | undefined {
  return KNOWN_FAILURES.find((failure) => failure.palette === palette && failure.pair === pair.name)?.reason;
}

describe.each(PALETTES)('3.1.4 pairs in the %s palette', (palette) => {
  for (const pair of PAIRS) {
    const bar = minimum(pair.kind, palette);
    const failure = knownFailure(palette, pair);
    if (failure) {
      it.skip(`${pair.name} reaches ${bar}:1 — skipped, spec value fails: ${failure}`, () => {
        expect(ratioOf(pair, palette)).toBeGreaterThanOrEqual(bar);
      });
    } else {
      it(`${pair.name} reaches ${bar}:1 (${pair.kind})`, () => {
        expect(ratioOf(pair, palette)).toBeGreaterThanOrEqual(bar);
      });
    }
  }
});

describe('3.1.4 states the ratios the tokens give', () => {
  for (const pair of PAIRS) {
    it(`${pair.name}: ${pair.documented[0].toFixed(2)} light, ${pair.documented[1].toFixed(2)} dark`, () => {
      expect(ratioOf(pair, 'light').toFixed(2)).toBe(pair.documented[0].toFixed(2));
      expect(ratioOf(pair, 'dark').toFixed(2)).toBe(pair.documented[1].toFixed(2));
    });
  }

  it('status.success on its container in light HC: 7.70', () => {
    const pair = PAIRS.find((candidate) => candidate.name === 'status.success on its container');
    expect(pair && ratioOf(pair, 'lightHC').toFixed(2)).toBe('7.70');
  });
});

describe('3.1.4 pairs on the fixed tokens (the same in every palette)', () => {
  it('white on media.badge over a pure white frame, the worst case: 5.56, text', () => {
    const ratio = contrast(opaque('#FFFFFF'), composite(FIXED.media.badge, '#FFFFFF'));
    expect(ratio.toFixed(2)).toBe('5.56');
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('player.played on player.bg: 15.96, non-text', () => {
    const ratio = contrast(opaque(FIXED.player.played), opaque(FIXED.player.bg));
    expect(ratio.toFixed(2)).toBe('15.96');
    expect(ratio).toBeGreaterThanOrEqual(3);
  });
});

describe.each(PALETTES)('3.1.2 text.disabled in the %s palette', (palette) => {
  // Exempt from contrast rules, but "kept ≥ 3:1 anyway": on the disabled fill and on surfaces.
  it('is at least 3:1 on bg.disabled and on bg.surface', () => {
    const colors = palettes[palette];
    expect(contrast(opaque(colors.text.disabled), opaque(colors.bg.disabled))).toBeGreaterThanOrEqual(3);
    expect(contrast(opaque(colors.text.disabled), opaque(colors.bg.surface))).toBeGreaterThanOrEqual(3);
  });
});

describe('known spec failures', () => {
  for (const failure of KNOWN_FAILURES) {
    it(`${failure.palette}: ${failure.pair} still misses its bar (once the spec and tokens are fixed, delete its entry)`, () => {
      const pair = PAIRS.find((candidate) => candidate.name === failure.pair);
      expect(pair).toBeDefined();
      if (pair) expect(ratioOf(pair, failure.palette)).toBeLessThan(minimum(pair.kind, failure.palette));
    });
  }
});
