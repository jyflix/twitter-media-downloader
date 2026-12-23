/**
 * The material rule and the glass gate (docs/DESIGN.md 3.6): glass only where Liquid Glass and its API exist and
 * neither Reduce Transparency nor Increase Contrast is on; blur on older iOS and the web preview of iOS; solid on
 * Android; solid with an outline for Reduce Transparency and Increase Contrast.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { palettes } from '@/theme/colors';
import { resolveElevation } from '@/theme/elevation';

import { materialFor, solidLayers, WEB_DARK_CHROME_ALPHA } from '../material';

const glass = vi.hoisted(() => ({ liquid: vi.fn(() => true), api: vi.fn(() => true) }));

vi.mock('expo-glass-effect', () => ({ isLiquidGlassAvailable: glass.liquid, isGlassEffectAPIAvailable: glass.api }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, AccessibilityInfo: {}, AppState: { addEventListener: vi.fn() } }));

const ios = { side: 'ios', glassAvailable: true, reduceTransparency: false, highContrast: false } as const;

describe('materialFor', () => {
  it('uses Liquid Glass on iOS when the gate passes', () => {
    expect(materialFor(ios)).toEqual({ kind: 'glass', outline: false });
  });

  it('falls back to blur where glass is unavailable', () => {
    expect(materialFor({ ...ios, glassAvailable: false })).toEqual({ kind: 'blur', outline: false });
  });

  it('is solid with an outline under Reduce Transparency or Increase Contrast, glass or not', () => {
    expect(materialFor({ ...ios, reduceTransparency: true })).toEqual({ kind: 'solid', outline: true });
    expect(materialFor({ ...ios, highContrast: true })).toEqual({ kind: 'solid', outline: true });
    expect(materialFor({ ...ios, glassAvailable: false, reduceTransparency: true })).toEqual({ kind: 'solid', outline: true });
  });

  it('never blurs on Android', () => {
    expect(materialFor({ ...ios, side: 'android' })).toEqual({ kind: 'solid', outline: false });
    expect(materialFor({ ...ios, side: 'android', glassAvailable: false })).toEqual({ kind: 'solid', outline: false });
    expect(materialFor({ ...ios, side: 'android', highContrast: true })).toEqual({ kind: 'solid', outline: true });
  });
});

describe('solidLayers (3.5, 6.1)', () => {
  const android = { os: 'android', androidApi: 36 } as const;

  it('keeps every edge off the card, so the Dock’s rows are as wide as on the blur', () => {
    const dark = solidLayers(resolveElevation('dark', palettes.dark, android).e2);
    expect(dark.card).toEqual({ backgroundColor: palettes.dark.bg.elevated });
    expect(dark.edge).toEqual({ borderWidth: 1, borderColor: palettes.dark.line.highlight });
  });

  it('draws the outline of Reduce Transparency and Increase Contrast in the highlight’s place', () => {
    for (const [scheme, palette] of [
      ['light', 'lightHC'],
      ['dark', 'darkHC'],
    ] as const) {
      const border = palettes[palette].line.border;
      const { card, edge } = solidLayers(resolveElevation(scheme, palettes[palette], android).e2, border);
      expect(card).not.toHaveProperty('borderWidth');
      expect(edge).toEqual({ borderWidth: 1, borderColor: border });
    }
  });

  it('leaves light with its shadow and no edge', () => {
    const e2 = resolveElevation('light', palettes.light, android).e2;
    expect(solidLayers(e2)).toEqual({ card: e2 });
  });
});

describe('isGlassAvailable', () => {
  beforeEach(() => {
    vi.resetModules();
    glass.liquid.mockReset().mockReturnValue(true);
    glass.api.mockReset().mockReturnValue(true);
  });

  it('needs both Liquid Glass and its API, and asks once', async () => {
    const { isGlassAvailable } = await import('../useMaterial');
    expect(isGlassAvailable()).toBe(true);
    expect(isGlassAvailable()).toBe(true);
    expect(glass.liquid).toHaveBeenCalledTimes(1);
  });

  it('is false without the API (some iOS 26 betas)', async () => {
    glass.api.mockReturnValue(false);
    const { isGlassAvailable } = await import('../useMaterial');
    expect(isGlassAvailable()).toBe(false);
  });

  it('is false when the native module throws', async () => {
    glass.liquid.mockImplementation(() => {
      throw new Error('ExpoGlassEffect is not available');
    });
    const { isGlassAvailable } = await import('../useMaterial');
    expect(isGlassAvailable()).toBe(false);
  });
});

describe("the web preview's dark Dock blur (11.14)", () => {
  const channel = (hex: string, at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
  const rgb = (hex: string) => [channel(hex, 1), channel(hex, 3), channel(hex, 5)];
  /** `bg.elevated` at WEB_DARK_CHROME_ALPHA over an opaque backdrop, as 8-bit channels. */
  const chrome = (backdrop: string) =>
    rgb(palettes.dark.bg.elevated).map((value, i) =>
      Math.round(value * WEB_DARK_CHROME_ALPHA + rgb(backdrop)[i] * (1 - WEB_DARK_CHROME_ALPHA)),
    );
  /** CIE L* of 8-bit channels. */
  const lightness = (channels: number[]) => {
    const [r, g, b] = channels.map((value) => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y;
  };
  const hex = (channels: number[]) => `#${channels.map((value) => value.toString(16).padStart(2, '0').toUpperCase()).join('')}`;

  it("is #17191D on the canvas, the dark mockup's Dock, a step above the canvas and below the solid Dock", () => {
    const onCanvas = chrome(palettes.dark.bg.canvas);
    expect(hex(onCanvas)).toBe('#17191D');
    expect(lightness(onCanvas) - lightness(rgb(palettes.dark.bg.canvas))).toBeGreaterThanOrEqual(5);
    expect(lightness(onCanvas)).toBeLessThan(lightness(rgb(palettes.dark.bg.elevated)));
  });

  it('leaves bg.field at least 5 L* above it, whatever scrolls under the Dock', () => {
    for (const palette of ['dark', 'darkHC'] as const) {
      const field = lightness(rgb(palettes[palette].bg.field));
      for (const backdrop of [palettes[palette].bg.canvas, palettes[palette].bg.surface, '#000000']) {
        expect(field - lightness(chrome(backdrop))).toBeGreaterThanOrEqual(5);
      }
    }
  });
});
