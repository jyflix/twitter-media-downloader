/**
 * docs/DESIGN.md 3.1.4, recomputed from the token values: every pair it lists, in all four palettes, with WCAG 2.2
 * relative luminance. AA asks 4.5:1 of text and 3:1 of non-text UI (large text would also be 3:1, but 3.1.4 lists
 * none). The Increase Contrast palettes hold text to 7:1 (AAA), as 3.1.4 and 14.7 promise. Every pair is asserted:
 * where the 3.1.3 table missed a bar, src/theme/colors.ts carries the smallest passing value instead.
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
  { name: 'text.secondary on bg.field', kind: 'text', fg: (c) => c.text.secondary, bg: (c) => c.bg.field, documented: [7.0, 6.23] },
  { name: 'text.secondary on bg.pressed', kind: 'text', fg: (c) => c.text.secondary, bg: (c) => c.bg.pressed, documented: [6.57, 5.31] },
  { name: 'text.tertiary on bg.field', kind: 'text', fg: (c) => c.text.tertiary, bg: (c) => c.bg.field, documented: [4.92, 4.66] },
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
  { name: 'line.strong on bg.field', kind: 'non-text', fg: (c) => c.line.strong, bg: (c) => c.bg.field, documented: [3.1, 3.25] },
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

describe.each(PALETTES)('3.1.4 pairs in the %s palette', (palette) => {
  for (const pair of PAIRS) {
    const bar = minimum(pair.kind, palette);
    it(`${pair.name} reaches ${bar}:1 (${pair.kind})`, () => {
      expect(ratioOf(pair, palette)).toBeGreaterThanOrEqual(bar);
    });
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
});

describe.each(PALETTES)('an unavailable tile in the %s palette (6.12)', (palette) => {
  // "Unavailable" sits on the veil over a picture of any color: black under the light veil and white under the dark
  // one are the worst cases. text.secondary doesn't reach the bar there.
  it('text.primary on overlay.tileVeil over black and over white, text', () => {
    const colors = palettes[palette];
    for (const picture of ['#000000', '#FFFFFF']) {
      const ratio = contrast(opaque(colors.text.primary), composite(colors.overlay.tileVeil, picture));
      expect(ratio).toBeGreaterThanOrEqual(minimum('text', palette));
    }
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

/** CIE L* (0 to 100): equal steps look about equally far apart, in the dark as in the light. */
function lightness(rgb: Rgb): number {
  const y = luminance(rgb);
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
}

/** How far apart two colors are in CIE L*. */
function step(a: string, b: string): number {
  return Math.abs(lightness(opaque(a)) - lightness(opaque(b)));
}

describe('3.1.2 field-colored controls read on every surface they sit on', () => {
  // The light field is 4.53 L* (1.12:1) below white, and reads clearly there: the bar the dark field must clear.
  it('light: bg.field is 4.53 L* below bg.surface and bg.elevated (the Dock, sheets), as before', () => {
    for (const palette of ['light', 'lightHC'] as const) {
      const colors = palettes[palette];
      expect(step(colors.bg.field, colors.bg.surface)).toBeGreaterThanOrEqual(4.5);
      expect(step(colors.bg.field, colors.bg.elevated)).toBeGreaterThanOrEqual(4.5);
    }
    expect(step(palettes.light.bg.field, palettes.light.bg.surface).toFixed(2)).toBe('4.53');
  });

  // The solid Dock (Android, Reduce Transparency, Increase Contrast) and sheets are bg.elevated, cards bg.surface,
  // and nothing else lies under a field in the dark theme. The web preview's Dock blur is checked in
  // src/ui/material/__tests__/material.test.ts.
  describe.each(['dark', 'darkHC'] as const)('%s', (palette) => {
    const colors = palettes[palette];
    for (const surface of ['canvas', 'surface', 'elevated'] as const) {
      it(`bg.field stands at least 5 L* and 1.15:1 above bg.${surface}`, () => {
        const field = opaque(colors.bg.field);
        const under = opaque(colors.bg[surface]);
        expect(lightness(field) - lightness(under)).toBeGreaterThanOrEqual(5);
        expect(contrast(field, under)).toBeGreaterThanOrEqual(1.15);
      });
    }

    it('keeps the light order above the Dock: elevated, field, disabled, pressed, each a visible step lighter', () => {
      const { elevated, field, disabled, pressed } = colors.bg;
      const [l0, l1, l2, l3] = [elevated, field, disabled, pressed].map((color) => lightness(opaque(color)));
      expect(l1).toBeGreaterThan(l0);
      expect(l2).toBeGreaterThan(l1);
      expect(l3).toBeGreaterThan(l2);
      // A pressed field control (and the input's clear-button disc) stays distinct from the field.
      expect(step(pressed, field)).toBeGreaterThanOrEqual(4);
    });
  });

  it('dark: the stated values (6.19 L* above bg.elevated, 1.18:1; pressed 5.11 L* above the field)', () => {
    const { elevated, field, pressed } = palettes.dark.bg;
    expect(step(field, elevated).toFixed(2)).toBe('6.19');
    expect(contrast(opaque(field), opaque(elevated)).toFixed(2)).toBe('1.18');
    expect(step(pressed, field).toFixed(2)).toBe('5.11');
  });
});
