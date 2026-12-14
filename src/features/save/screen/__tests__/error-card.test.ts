/**
 * ErrorCard A's rules (src/features/save/screen/error-card.ts) against docs/DESIGN.md 6.18 (the disc by tone, never
 * red), 8.2 (the rate-limit ring drains from full to empty) and 12.2 (one announcement per failure).
 */
import { describe, expect, it } from 'vitest';

import { cardAnnouncementKey, discLook, ringFraction } from '../error-card';

describe('discLook (6.18)', () => {
  it('draws neutral facts on the field color', () => {
    expect(discLook('neutral')).toEqual({ disc: 'bg.field', icon: 'text.secondary' });
  });

  it('draws fixable conditions in the warning container, and a danger tone too: red never appears on a resolve error', () => {
    expect(discLook('warning')).toEqual({ disc: 'status.warningContainer', icon: 'status.warning' });
    expect(discLook('danger')).toEqual(discLook('warning'));
  });
});

describe('ringFraction (8.2)', () => {
  it('drains from full to empty over the wait', () => {
    expect(ringFraction(24_000, 24_000)).toBe(1);
    expect(ringFraction(12_000, 24_000)).toBe(0.5);
    expect(ringFraction(0, 24_000)).toBe(0);
  });

  it('stays between empty and full, and is empty without a wait', () => {
    expect(ringFraction(30_000, 24_000)).toBe(1);
    expect(ringFraction(-500, 24_000)).toBe(0);
    expect(ringFraction(5000, 0)).toBe(0);
    expect(ringFraction(5000, Number.NaN)).toBe(0);
  });
});

describe('cardAnnouncementKey (12.2)', () => {
  it('names one failure of one load', () => {
    expect(cardAnnouncementKey(1000, 2000)).toBe(cardAnnouncementKey(1000, 2000));
    expect(cardAnnouncementKey(1000, 2000)).not.toBe(cardAnnouncementKey(1000, 2500));
    expect(cardAnnouncementKey(1000, 2000)).not.toBe(cardAnnouncementKey(3000, 2000));
  });
});
