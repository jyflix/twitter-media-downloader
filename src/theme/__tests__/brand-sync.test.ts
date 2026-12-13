/**
 * `BRAND` in app.config.ts (docs/DESIGN.md 13.4) colors what shows before any JavaScript runs: the native splash
 * and the Android adaptive icon. It must equal the theme, and the splash masters must be drawn in its colors.
 */
import { describe, expect, it } from 'vitest';

import { BRAND } from '../../../app.config';
import { FIXED, palettes } from '../colors';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const fs: { readFileSync(file: string, encoding: 'utf8'): string } = nodeRequire('node:fs');
const path: { dirname(file: string): string; join(...parts: string[]): string } = nodeRequire('node:path');

const ROOT = path.dirname(nodeRequire.resolve('../../../package.json'));

/** The opaque fill colors an SVG master uses, upper case. */
function fills(master: string): Set<string> {
  const svg = fs.readFileSync(path.join(ROOT, 'assets/brand', master), 'utf8');
  return new Set([...svg.matchAll(/fill="(#[0-9a-f]{6})"/gi)].map((match) => match[1].toUpperCase()));
}

/** `#RRGGBB` at `alpha` over an opaque `#RRGGBB`, rounded to 8-bit channels. */
function over(color: string, alpha: number, backdrop: string): string {
  const channel = (hex: string, i: number) => Number.parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
  const mixed = [0, 1, 2].map((i) => Math.round(channel(color, i) * alpha + channel(backdrop, i) * (1 - alpha)));
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

describe('BRAND (app.config.ts) equals the theme', () => {
  it('the light splash background is the light canvas', () => {
    expect(BRAND.splashLight.toUpperCase()).toBe(palettes.light.bg.canvas.toUpperCase());
  });

  it('the dark splash background is the dark canvas', () => {
    expect(BRAND.splashDark.toUpperCase()).toBe(palettes.dark.bg.canvas.toUpperCase());
  });

  it('the adaptive icon background is brand ink', () => {
    expect(BRAND.adaptiveIconBackground.toUpperCase()).toBe(FIXED.brand.ink);
  });

  it('Increase Contrast keeps both canvases, so the splash matches in every palette', () => {
    expect(palettes.lightHC.bg.canvas).toBe(palettes.light.bg.canvas);
    expect(palettes.darkHC.bg.canvas).toBe(palettes.dark.bg.canvas);
  });
});

describe('splash masters (assets/brand) use the brand colors', () => {
  it('dark: the volt mark over an opaque underlay of volt at 0.28 on BRAND.splashDark (#3F4B17)', () => {
    const underlay = over(FIXED.brand.volt, 0.28, BRAND.splashDark);
    expect(underlay).toBe('#3F4B17');
    expect(fills('splash-dark.svg')).toEqual(new Set([underlay, FIXED.brand.volt]));
  });

  it('light: the mark and its translucent underlay in brand ink', () => {
    expect(fills('splash.svg')).toEqual(new Set([FIXED.brand.ink]));
  });
});
