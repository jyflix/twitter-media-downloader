/**
 * The committed brand PNGs (docs/DESIGN.md 13.6): every PNG in assets/images has the pixel size and alpha of the
 * 13.6 table and a master in assets/brand, and app.config.ts points each icon slot at the right one (13.2–13.5).
 * CI never renders: `npm run brand` writes these files, and this test reads them back from their bytes.
 */
import type { ConfigContext, ExpoConfig, ExpoConfigIOSIcons } from 'expo/config';
import { describe, expect, it } from 'vitest';

import appConfig from '../../app.config';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const fs: {
  readFileSync(file: string): Uint8Array;
  readFileSync(file: string, encoding: 'utf8'): string;
  readdirSync(directory: string): string[];
  existsSync(file: string): boolean;
} = nodeRequire('node:fs');
const path: { dirname(file: string): string; join(...parts: string[]): string } = nodeRequire('node:path');
const zlib: { inflateSync(data: Uint8Array): Uint8Array } = nodeRequire('node:zlib');

const ROOT = path.dirname(nodeRequire.resolve('../../package.json'));

type Alpha = 'none' | 'transparent' | 'transparent corners';

/** 13.6's outputs, with the master each is rendered from. */
const OUTPUTS: readonly { png: string; master: string; size: number; alpha: Alpha }[] = [
  { png: 'icon.png', master: 'icon.svg', size: 1024, alpha: 'none' },
  { png: 'icon-dark.png', master: 'icon-dark.svg', size: 1024, alpha: 'transparent' },
  { png: 'icon-tinted.png', master: 'icon-tinted.svg', size: 1024, alpha: 'none' },
  { png: 'android-icon-foreground.png', master: 'adaptive-foreground.svg', size: 512, alpha: 'transparent' },
  { png: 'android-icon-background.png', master: 'adaptive-background.svg', size: 512, alpha: 'none' },
  { png: 'android-icon-monochrome.png', master: 'monochrome.svg', size: 432, alpha: 'transparent' },
  { png: 'splash-icon.png', master: 'splash.svg', size: 512, alpha: 'transparent' },
  { png: 'splash-icon-dark.png', master: 'splash-dark.svg', size: 512, alpha: 'transparent' },
  { png: 'favicon.png', master: 'favicon.svg', size: 48, alpha: 'transparent corners' },
];

const COLOR_TYPE = { rgb: 2, rgba: 6 } as const;

interface Png {
  width: number;
  height: number;
  depth: number;
  colorType: number;
  interlace: number;
  /** Chunk types in file order. */
  chunks: string[];
  /** The IDAT data, concatenated. */
  data: Uint8Array;
}

/** The structure of a PNG file: its header fields and chunk list. */
function readPng(bytes: Uint8Array): Png {
  const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!SIGNATURE.every((byte, i) => bytes[i] === byte)) throw new Error('not a PNG');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: string[] = [];
  const idat: Uint8Array[] = [];
  let header: Omit<Png, 'chunks' | 'data'> | undefined;
  for (let at = 8; at < bytes.length; ) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const start = at + 8;
    chunks.push(type);
    if (type === 'IHDR') {
      header = {
        width: view.getUint32(start),
        height: view.getUint32(start + 4),
        depth: bytes[start + 8],
        colorType: bytes[start + 9],
        interlace: bytes[start + 12],
      };
    } else if (type === 'IDAT') {
      idat.push(bytes.subarray(start, start + length));
    }
    if (type === 'IEND') break;
    at = start + length + 4;
  }
  if (!header) throw new Error('no IHDR chunk');
  const data = new Uint8Array(idat.reduce((sum, part) => sum + part.length, 0));
  idat.reduce((offset, part) => {
    data.set(part, offset);
    return offset + part.length;
  }, 0);
  return { ...header, chunks, data };
}

/** The pixels of an 8-bit, non-interlaced RGB or RGBA PNG, as RGBA (alpha 255 for RGB). */
function rgbaOf(png: Png): Uint8Array {
  if (png.depth !== 8 || png.interlace !== 0) throw new Error('only 8-bit, non-interlaced PNGs are read');
  const bpp = png.colorType === COLOR_TYPE.rgba ? 4 : 3;
  const stride = png.width * bpp;
  const raw = zlib.inflateSync(png.data);
  const out = new Uint8Array(png.width * png.height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < png.height; y++) {
    const filter = raw[y * (stride + 1)];
    const row = raw.slice(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? row[i - bpp] : 0;
      const b = previous[i];
      const c = i >= bpp ? previous[i - bpp] : 0;
      let predicted = 0;
      if (filter === 1) predicted = a;
      else if (filter === 2) predicted = b;
      else if (filter === 3) predicted = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
        predicted = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      row[i] = (row[i] + predicted) & 0xff;
    }
    for (let x = 0; x < png.width; x++) {
      const to = (y * png.width + x) * 4;
      out.set(row.subarray(x * bpp, x * bpp + 3), to);
      out[to + 3] = bpp === 4 ? row[x * 4 + 3] : 255;
    }
    previous = row;
  }
  return out;
}

const images = new Map(OUTPUTS.map(({ png }) => [png, readPng(fs.readFileSync(path.join(ROOT, 'assets/images', png)))]));
const config = appConfig({ config: {} } as ConfigContext) as ExpoConfig;

describe('assets/images (13.6)', () => {
  it('holds exactly the PNGs 13.6 lists', () => {
    const pngs = fs.readdirSync(path.join(ROOT, 'assets/images')).filter((name) => name.endsWith('.png'));
    expect(pngs.sort()).toEqual(OUTPUTS.map(({ png }) => png).sort());
  });

  it.each(OUTPUTS)('$png is $size × $size', ({ png, size }) => {
    const image = images.get(png);
    expect([image?.width, image?.height]).toEqual([size, size]);
    expect(image?.depth).toBe(8);
  });

  it.each(OUTPUTS.filter(({ alpha }) => alpha === 'none'))('$png is RGB, with no alpha channel and no transparent color', ({ png }) => {
    const image = images.get(png);
    expect(image?.colorType).toBe(COLOR_TYPE.rgb);
    expect(image?.chunks).not.toContain('tRNS');
  });

  it.each(OUTPUTS.filter(({ alpha }) => alpha === 'transparent'))('$png is RGBA on a transparent background', ({ png }) => {
    const image = images.get(png);
    if (!image) throw new Error(`${png} wasn't read`);
    expect(image.colorType).toBe(COLOR_TYPE.rgba);
    const pixels = rgbaOf(image);
    const alphaAt = (x: number, y: number) => pixels[(y * image.width + x) * 4 + 3];
    const last = image.width - 1;
    expect([alphaAt(0, 0), alphaAt(last, 0), alphaAt(0, last), alphaAt(last, last)]).toEqual([0, 0, 0, 0]);
    // And it draws something: the mark has opaque pixels.
    expect(pixels.some((value, i) => i % 4 === 3 && value === 255)).toBe(true);
  });

  it('favicon.png is an opaque rounded square with transparent corners (13.5)', () => {
    const image = images.get('favicon.png');
    if (!image) throw new Error("favicon.png wasn't read");
    expect(image.colorType).toBe(COLOR_TYPE.rgba);
    const pixels = rgbaOf(image);
    const alphaAt = (x: number, y: number) => pixels[(y * image.width + x) * 4 + 3];
    const [last, middle] = [image.width - 1, image.width >> 1];
    expect([alphaAt(0, 0), alphaAt(last, 0), alphaAt(0, last), alphaAt(last, last)]).toEqual([0, 0, 0, 0]);
    expect([alphaAt(middle, 0), alphaAt(0, middle), alphaAt(middle, middle), alphaAt(middle, last)]).toEqual([255, 255, 255, 255]);
  });

  it('icon-tinted.png is grays only on black, because iOS turns it to grayscale and tints it (13.2)', () => {
    const image = images.get('icon-tinted.png');
    if (!image) throw new Error("icon-tinted.png wasn't read");
    const pixels = rgbaOf(image);
    let colored = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i] !== pixels[i + 1] || pixels[i + 1] !== pixels[i + 2]) colored++;
    expect(colored).toBe(0);
    expect([...pixels.subarray(0, 4)]).toEqual([0, 0, 0, 255]);
  });

  it.each(OUTPUTS)('$png has its master, $master, with a <title>', ({ master }) => {
    const svg = fs.readFileSync(path.join(ROOT, 'assets/brand', master), 'utf8');
    expect(svg).toMatch(/<title>[^<]+<\/title>/);
  });
});

describe('app.config.ts points at them (13.2–13.5)', () => {
  it('gives iOS 18+ its light, dark and tinted icons', () => {
    expect(config.ios?.icon).toEqual({
      light: './assets/images/icon.png',
      dark: './assets/images/icon-dark.png',
      tinted: './assets/images/icon-tinted.png',
    } satisfies ExpoConfigIOSIcons);
  });

  it('keeps the top-level icon, from which Android 7.0–7.1 get their legacy launcher icons, and leaves android.icon unset', () => {
    expect(config.icon).toBe('./assets/images/icon.png');
    expect(config.android?.icon).toBeUndefined();
  });

  it('builds the adaptive icon from its three layers', () => {
    expect(config.android?.adaptiveIcon).toMatchObject({
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    });
  });

  it('names only images that exist and that 13.6 lists', () => {
    const named = JSON.stringify(config).match(/\.\/assets\/images\/[\w.-]+/g) ?? [];
    expect(named.length).toBeGreaterThan(8);
    for (const file of named) {
      expect(fs.existsSync(path.join(ROOT, file)), file).toBe(true);
      expect(OUTPUTS.map(({ png }) => `./assets/images/${png}`)).toContain(file);
    }
  });
});
