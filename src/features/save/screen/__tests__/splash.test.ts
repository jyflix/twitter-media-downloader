/**
 * The launch hand-off (src/features/save/screen/splash.ts) against docs/DESIGN.md 4.3: the splash stays until the
 * Save screen's first layout, goes at once when the app opens on a sheet, and the 2500 ms cap always applies.
 */
import { describe, expect, it } from 'vitest';

import { canHideSplash, isSaveLaidOut, markSaveLaidOut } from '../splash';

describe('canHideSplash', () => {
  it("waits for Save's first layout when the app opens on Save", () => {
    expect(canHideSplash({ saveLaidOut: false, onSave: true, timedOut: false })).toBe(false);
    expect(canHideSplash({ saveLaidOut: true, onSave: true, timedOut: false })).toBe(true);
  });

  it('goes at once when the app opens on a sheet, which draws its own first frame', () => {
    expect(canHideSplash({ saveLaidOut: false, onSave: false, timedOut: false })).toBe(true);
  });

  it('goes when the cap runs out, whatever else', () => {
    expect(canHideSplash({ saveLaidOut: false, onSave: true, timedOut: true })).toBe(true);
  });
});

describe('markSaveLaidOut', () => {
  it('turns on once and stays on', () => {
    expect(isSaveLaidOut()).toBe(false);
    markSaveLaidOut();
    expect(isSaveLaidOut()).toBe(true);
    markSaveLaidOut();
    expect(isSaveLaidOut()).toBe(true);
  });
});
