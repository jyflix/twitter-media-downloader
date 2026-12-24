/**
 * Token lookup and the derived colors (docs/DESIGN.md 3.1, 6.4, 6.15): primitives resolve token names against the
 * theme and derive the few colors section 6 names without a token from tokens, never from literals.
 */
import { describe, expect, it } from 'vitest';

import { buildTheme, type PaletteName } from '@/theme';

import { mixColor, resolveColor, resolveFill, rippleColor, type ThemeColor, UNSEEN_TEXT, UNSEEN_TEXT_ON_DARK, withAlpha } from '../color';

const PALETTES: PaletteName[] = ['light', 'dark', 'lightHC', 'darkHC'];
const theme = (palette: PaletteName) => buildTheme(palette, 390, { os: 'ios' });

describe('UNSEEN_TEXT', () => {
  it.each([UNSEEN_TEXT, UNSEEN_TEXT_ON_DARK])(
    'has no alpha, and isn’t the 0 React Native takes for "no color" on Android (%s)',
    (color) => {
      // As React Native reads it: 0xRRGGBBAA, which processColor turns into Android's 0xAARRGGBB.
      const rgba = Number.parseInt(color.slice(1), 16);
      expect(color).toMatch(/^#[0-9A-F]{8}$/i);
      expect(rgba % 0x100).toBe(0);
      expect(rgba >>> 8).not.toBe(0);
    },
  );
});

describe('resolveColor', () => {
  it('reads palette tokens for the current scheme', () => {
    expect(resolveColor(theme('light'), 'text.primary')).toBe(theme('light').colors.text.primary);
    expect(resolveColor(theme('dark'), 'status.warning')).toBe(theme('dark').colors.status.warning);
  });

  it('reads fixed tokens, the same in every scheme', () => {
    for (const palette of PALETTES) {
      expect(resolveColor(theme(palette), 'fixed.player.text')).toBe('#FFFFFF');
      expect(resolveColor(theme(palette), 'fixed.brand.volt')).toBe('#C8F031');
    }
  });

  it('fails loudly on a name outside the theme', () => {
    expect(() => resolveColor(theme('light'), 'text.nope' as ThemeColor)).toThrow(/Unknown color token/);
    expect(() => resolveColor(theme('light'), 'fixed.media.gradient' as ThemeColor)).toThrow(/Unknown color token/);
  });
});

describe('withAlpha', () => {
  it('multiplies the alpha of hex and functional colors', () => {
    expect(withAlpha('#FFFFFF', 0.16)).toBe('rgba(255,255,255,0.16)');
    expect(withAlpha('#0B0C0F', 0.12)).toBe('rgba(11,12,15,0.12)');
    expect(withAlpha('#abc', 1)).toBe('rgba(170,187,204,1)');
    expect(withAlpha('#11223380', 0.5)).toBe('rgba(17,34,51,0.251)');
    expect(withAlpha('rgba(0,0,0,0.45)', 0.5)).toBe('rgba(0,0,0,0.225)');
    expect(withAlpha('rgb(28, 31, 36)', 0)).toBe('rgba(28,31,36,0)');
  });

  it("rejects what it can't read", () => {
    expect(() => withAlpha('transparent', 0.5)).toThrow();
  });
});

describe('mixColor', () => {
  it('moves each channel the given share of the way', () => {
    expect(mixColor('#C8F031', '#4A7300', 0)).toBe('rgba(200,240,49,1)');
    expect(mixColor('#C8F031', '#4A7300', 1)).toBe('rgba(74,115,0,1)');
    expect(mixColor('#C8F031', '#4A7300', 0.5)).toBe('rgba(137,178,25,1)');
    expect(mixColor('#000000', 'rgba(255,255,255,0.5)', 0.5)).toBe('rgba(128,128,128,0.75)');
  });

  it('keeps the amount within 0–1', () => {
    expect(mixColor('#000', '#fff', 2)).toBe('rgba(255,255,255,1)');
    expect(mixColor('#000', '#fff', -1)).toBe('rgba(0,0,0,1)');
    expect(mixColor('#000', '#fff', Number.NaN)).toBe('rgba(0,0,0,1)');
  });

  it("rejects what it can't read", () => {
    expect(() => mixColor('transparent', '#fff', 0.5)).toThrow(/Can't read the color/);
  });
});

describe('derived colors', () => {
  it('ripples per 6.4: white 0.16 on ink, ink 0.12 on Volt, the navigation ripple on bg.field', () => {
    expect(rippleColor(theme('light'), 'accent')).toBe('rgba(255,255,255,0.16)');
    expect(rippleColor(theme('dark'), 'accent')).toBe('rgba(11,12,15,0.12)');
    expect(rippleColor(theme('light'), 'field')).toBe('rgba(11,12,15,0.10)');
    expect(rippleColor(theme('dark'), 'field')).toBe('rgba(255,255,255,0.10)');
    expect(rippleColor(theme('dark'), 'media')).toBe('rgba(255,255,255,0.16)');
  });

  it('draws the secondary button on media and the on-media ring track from the player text token', () => {
    expect(resolveFill(theme('light'), { color: 'fixed.player.text', alpha: 0.18 })).toBe('rgba(255,255,255,0.18)');
    expect(resolveFill(theme('dark'), { color: 'fixed.player.text', alpha: 0.35 })).toBe('rgba(255,255,255,0.35)');
    expect(resolveFill(theme('dark'), 'bg.field')).toBe(theme('dark').colors.bg.field);
  });
});
