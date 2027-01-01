/**
 * The launch hand-off (src/features/save/screen/splash.ts) against docs/DESIGN.md 4.3: the splash stays until it's
 * known whether the tour shows, and the first screen has laid out with its History, goes at once when the app opens on a
 * sheet, and the 2500 ms cap always applies.
 */
import { describe, expect, it } from 'vitest';

import { canHideSplash, getLaidOut, markLaidOut } from '../splash';

const NOTHING = { save: false, tour: false };
const SAVE = { save: true, tour: false };
const AT_START = { laidOut: NOTHING, tour: 'closed', history: true, onSave: true, timedOut: false } as const;

describe('canHideSplash', () => {
  it("waits for Save's first layout when the app opens on Save", () => {
    expect(canHideSplash(AT_START)).toBe(false);
    expect(canHideSplash({ ...AT_START, laidOut: SAVE })).toBe(true);
  });

  it('waits for the History when the app opens on Save, so that the brand mark never flashes up in its place', () => {
    expect(canHideSplash({ ...AT_START, laidOut: SAVE, history: false })).toBe(false);
    expect(canHideSplash({ ...AT_START, laidOut: { save: true, tour: true }, tour: 'open', history: false })).toBe(true);
  });

  it("waits until it's known whether the tour shows, so that Save never flashes up before it", () => {
    expect(canHideSplash({ ...AT_START, laidOut: SAVE, tour: 'pending' })).toBe(false);
  });

  it("waits for the tour's first layout when that shows", () => {
    expect(canHideSplash({ ...AT_START, laidOut: SAVE, tour: 'open' })).toBe(false);
    expect(canHideSplash({ ...AT_START, laidOut: { save: true, tour: true }, tour: 'open' })).toBe(true);
  });

  it('goes at once when the app opens on a sheet, which draws its own first frame', () => {
    expect(canHideSplash({ ...AT_START, onSave: false })).toBe(true);
  });

  it("waits for the storage even so: an address the app doesn't know leads to Save, or at the first start to the tour", () => {
    expect(canHideSplash({ ...AT_START, onSave: false, tour: 'pending' })).toBe(false);
  });

  it('goes when the cap runs out, whatever else', () => {
    expect(canHideSplash({ ...AT_START, timedOut: true })).toBe(true);
    expect(canHideSplash({ ...AT_START, tour: 'pending', history: false, timedOut: true })).toBe(true);
  });
});

describe('markLaidOut', () => {
  it('turns on once for each screen, and stays on', () => {
    expect(getLaidOut()).toEqual(NOTHING);
    markLaidOut('save');
    const laidOut = getLaidOut();
    expect(laidOut).toEqual(SAVE);
    markLaidOut('save');
    expect(getLaidOut()).toBe(laidOut);
    markLaidOut('tour');
    expect(getLaidOut()).toEqual({ save: true, tour: true });
  });
});
