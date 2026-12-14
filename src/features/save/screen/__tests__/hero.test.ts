import { describe, expect, it } from 'vitest';

import { t } from '@/copy';
import { HERO, type HeroScene, heroFor, heroSize, lineCount } from '@/features/save/screen/hero';

const COPY = { home: t('save.home.line'), offline: t('save.home.offline') };
/** iPhone 15's canvas at rest: the window less the header, the idle Dock and the insets. */
const PHONE: HeroScene = { height: 560, width: 353, fontScale: 1, offline: false, keyboardUp: false, dockOffer: false };

describe('the idle hero (7.1)', () => {
  it('says what to do under the breathing brand mark when there is room', () => {
    expect(heroFor(PHONE, COPY)).toEqual({ size: 'full', line: 'home', glow: true });
  });

  it('offline, says what still works, and the mark rests', () => {
    expect(heroFor({ ...PHONE, offline: true }, COPY)).toEqual({ size: 'full', line: 'offline', glow: false });
  });

  it('steps back to the mark alone while the Dock offers a copied link', () => {
    expect(heroFor({ ...PHONE, dockOffer: true }, COPY)).toEqual({ size: 'compact', line: null, glow: false });
    expect(heroFor({ ...PHONE, dockOffer: true, offline: true }, COPY)).toEqual({ size: 'compact', line: null, glow: false });
  });

  it('hides while the keyboard is up, and before the canvas has a height', () => {
    expect(heroFor({ ...PHONE, keyboardUp: true }, COPY).size).toBe('none');
    expect(heroFor({ ...PHONE, height: undefined }, COPY).size).toBe('none');
  });

  it('shrinks on a short canvas, then hides, and shows no line when it hides', () => {
    // Two lines of 22 pt: full needs 2 × 56 + 64 + 20 + 44 = 240, compact 2 × 16 + 44 + 14 + 44 = 134.
    expect(heroFor({ ...PHONE, height: 240 }, COPY).size).toBe('full');
    expect(heroFor({ ...PHONE, height: 239 }, COPY)).toEqual({ size: 'compact', line: 'home', glow: false });
    expect(heroFor({ ...PHONE, height: 134 }, COPY).size).toBe('compact');
    expect(heroFor({ ...PHONE, height: 133 }, COPY)).toEqual({ size: 'none', line: null, glow: false });
  });

  it('makes room for large text: more and taller lines, capped at 2.0', () => {
    expect(heroFor({ ...PHONE, fontScale: 2, height: 400 }, COPY).size).toBe('full');
    expect(heroFor({ ...PHONE, fontScale: 2, height: 300 }, COPY).size).toBe('compact');
    expect(heroSize(300, 4, 3.1, false)).toBe(heroSize(300, 4, 2, false));
  });

  it('counts lines against a measure of at most 320 pt', () => {
    expect(lineCount(0, 353, 1)).toBe(0);
    expect(lineCount(COPY.home.length, 353, 1)).toBe(2);
    expect(lineCount(COPY.offline.length, 353, 1)).toBe(2);
    expect(lineCount(COPY.offline.length, 280, 1)).toBe(3);
    expect(lineCount(COPY.home.length, 353, 2)).toBe(lineCount(COPY.home.length, 160, 1));
    expect(HERO.lineWidth).toBe(320);
  });

  it('keeps the compact tile at 44 pt', () => {
    expect(HERO.tile * HERO.compactScale).toBe(44);
  });
});
