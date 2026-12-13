/**
 * DropMark draws the master's geometry (docs/DESIGN.md 13.1): its path strings, tray and viewBox equal those in
 * assets/brand/drop.svg, and its clip ids are safe in `url(#…)` and unique per mark.
 */
import { describe, expect, it } from 'vitest';

import { FIXED } from '@/theme/colors';

import { DROP_HEIGHT, DROP_PATH, DROP_VIEW_BOX, DROP_WIDTH, dropClipId, LIQUID_PATH, TRAY, UNDERLAY_OPACITY } from '../drop-paths';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const fs: { readFileSync(file: string, encoding: 'utf8'): string } = nodeRequire('node:fs');
const path: { dirname(file: string): string; join(...parts: string[]): string } = nodeRequire('node:path');

const ROOT = path.dirname(nodeRequire.resolve('../../../../package.json'));
const svg = fs.readFileSync(path.join(ROOT, 'assets/brand/drop.svg'), 'utf8');

/** The attributes of every `<tag …>` in the master, in order. */
function elements(tag: string): Record<string, string>[] {
  return [...svg.matchAll(new RegExp(`<${tag}\\b([^>]*)>`, 'g'))].map((match) =>
    Object.fromEntries([...match[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((attribute) => [attribute[1], attribute[2]])),
  );
}

describe('the Drop mark equals assets/brand/drop.svg', () => {
  it('has the same viewBox and proportions', () => {
    const [root] = elements('svg');
    expect(root.viewBox).toBe(DROP_VIEW_BOX);
    expect(Number(root.width)).toBe(DROP_WIDTH);
    expect(Number(root.height)).toBe(DROP_HEIGHT);
    expect(DROP_VIEW_BOX).toBe(`342 300 ${DROP_WIDTH} ${DROP_HEIGHT}`);
  });

  it('clips the liquid to the Drop and draws the Drop underlay with the same path', () => {
    const paths = elements('path');
    expect(paths).toHaveLength(3);
    const [clip, underlay, liquid] = paths;
    expect(clip.d).toBe(DROP_PATH);
    expect(underlay.d).toBe(DROP_PATH);
    expect(liquid.d).toBe(LIQUID_PATH);
    expect(liquid['clip-path']).toMatch(/^url\(#[\w-]+\)$/);
  });

  it('draws the tray at the same place and size', () => {
    const [tray] = elements('rect');
    expect({ x: Number(tray.x), y: Number(tray.y), width: Number(tray.width), height: Number(tray.height), rx: Number(tray.rx) }).toEqual(
      TRAY,
    );
  });

  it('paints the volt variant like the master: Volt, with the underlay at 0.28', () => {
    const [, underlay, liquid] = elements('path');
    const [tray] = elements('rect');
    expect(Number(underlay['fill-opacity'])).toBe(UNDERLAY_OPACITY.volt);
    for (const layer of [underlay, liquid, tray]) expect(layer.fill.toUpperCase()).toBe(FIXED.brand.volt);
    expect(UNDERLAY_OPACITY).toEqual({ volt: 0.28, mono: 0.32, solid: 1 });
  });
});

describe('dropClipId', () => {
  it('removes the colons of older React ids and anything else url(#…) could trip on', () => {
    expect(dropClipId(':r1:')).toBe('drop-r1');
    expect(dropClipId('«r2»')).toBe('drop-r2');
    expect(dropClipId('_r_3_')).toBe('drop-_r_3_');
    expect(dropClipId(':r1:')).toMatch(/^[A-Za-z][\w-]*$/);
  });

  it('keeps two marks apart', () => {
    expect(dropClipId('_r_1_')).not.toBe(dropClipId('_r_2_'));
  });
});
