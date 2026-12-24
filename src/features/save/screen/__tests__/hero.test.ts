import { describe, expect, it } from 'vitest';

import { t } from '@/copy';
import { HERO, type HeroScene, heroFor, lineCount } from '@/features/save/screen/hero';

const COPY = { offline: t('save.home.offline') };
/** iPhone 15's canvas at rest: the window less the header, the idle Dock and the insets. */
const PHONE: HeroScene = { height: 560, width: 353, fontScale: 1, offline: false, keyboardUp: false, dockOffer: false };
const OFFLINE: HeroScene = { ...PHONE, offline: true };

describe('the idle hero (7.1)', () => {
  it('shows the breathing brand mark, with the way back to the tour under it', () => {
    expect(heroFor(PHONE, COPY)).toEqual({ size: 'full', line: 'tour', glow: true });
  });

  it('offline, says what still works, and the mark rests', () => {
    expect(heroFor(OFFLINE, COPY)).toEqual({ size: 'full', line: 'offline', glow: false });
  });

  it('steps back to the compact mark alone while the Dock offers a copied link', () => {
    expect(heroFor({ ...PHONE, dockOffer: true }, COPY)).toEqual({ size: 'compact', line: null, glow: false });
    expect(heroFor({ ...OFFLINE, dockOffer: true }, COPY)).toEqual({ size: 'compact', line: null, glow: false });
  });

  it('hides while the keyboard is up, and before the canvas has a height', () => {
    expect(heroFor({ ...PHONE, keyboardUp: true }, COPY).size).toBe('none');
    expect(heroFor({ ...PHONE, height: undefined }, COPY).size).toBe('none');
  });

  it('shrinks the mark on a short canvas, then hides it, and the button with it', () => {
    // full: 2 × 56 + 64 + 20 + 36 = 232; compact: 2 × 16 + 44 + 14 + 36 = 126.
    expect(heroFor({ ...PHONE, height: 232 }, COPY)).toEqual({ size: 'full', line: 'tour', glow: true });
    expect(heroFor({ ...PHONE, height: 231 }, COPY)).toEqual({ size: 'compact', line: 'tour', glow: false });
    expect(heroFor({ ...PHONE, height: 126 }, COPY).size).toBe('compact');
    expect(heroFor({ ...PHONE, height: 125 }, COPY)).toEqual({ size: 'none', line: null, glow: false });
  });

  it('needs less room for the mark alone, while the Dock offers a copied link', () => {
    // 2 × 16 + 44 = 76.
    expect(heroFor({ ...PHONE, dockOffer: true, height: 76 }, COPY).size).toBe('compact');
    expect(heroFor({ ...PHONE, dockOffer: true, height: 75 }, COPY).size).toBe('none');
  });

  it('offline, makes room for the line, and shows none when it hides', () => {
    // Two lines of 22 pt: full needs 2 × 56 + 64 + 20 + 44 = 240, compact 2 × 16 + 44 + 14 + 44 = 134.
    expect(heroFor({ ...OFFLINE, height: 240 }, COPY).size).toBe('full');
    expect(heroFor({ ...OFFLINE, height: 239 }, COPY)).toEqual({ size: 'compact', line: 'offline', glow: false });
    expect(heroFor({ ...OFFLINE, height: 134 }, COPY).size).toBe('compact');
    expect(heroFor({ ...OFFLINE, height: 133 }, COPY)).toEqual({ size: 'none', line: null, glow: false });
  });

  it('makes room for large text: more and taller lines, capped at 2.0', () => {
    expect(heroFor({ ...OFFLINE, fontScale: 2, height: 400 }, COPY).size).toBe('full');
    expect(heroFor({ ...OFFLINE, fontScale: 2, height: 300 }, COPY).size).toBe('compact');
    // The button: 2 × 19 + 2 × 8 = 54 tall, so full needs 250.
    expect(heroFor({ ...PHONE, fontScale: 3.1, height: 250 }, COPY).size).toBe('full');
    expect(heroFor({ ...PHONE, fontScale: 3.1, height: 249 }, COPY).size).toBe('compact');
  });

  it('counts lines against a measure of at most 320 pt', () => {
    expect(lineCount(0, 353, 1)).toBe(0);
    expect(lineCount(COPY.offline.length, 353, 1)).toBe(2);
    expect(lineCount(COPY.offline.length, 280, 1)).toBe(3);
    expect(lineCount(COPY.offline.length, 353, 2)).toBe(lineCount(COPY.offline.length, 160, 1));
    expect(HERO.lineWidth).toBe(320);
  });

  it('keeps the compact tile at 44 pt', () => {
    expect(HERO.tile * HERO.compactScale).toBe(44);
  });
});
