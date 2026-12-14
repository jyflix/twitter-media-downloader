import { describe, expect, it } from 'vitest';

import { dockBottomSpace } from '@/features/save/screen/edges';

describe("the Dock's resting place above the bottom edge (6.1, 11.8)", () => {
  it('iOS: 24 pt above the edge on a home-indicator iPhone, its buttons above the 34 pt inset', () => {
    expect(dockBottomSpace('ios', 34)).toBe(24);
    // The primary sits 12 inside the Dock: 36 pt up, clear of the inset.
    expect(dockBottomSpace('ios', 34) + 12).toBeGreaterThan(34);
  });

  it('iOS and web without a home indicator: 12 pt', () => {
    expect(dockBottomSpace('ios', 0)).toBe(12);
    expect(dockBottomSpace('web', 0)).toBe(12);
    expect(dockBottomSpace('ios', 20)).toBe(12);
  });

  it('Android: 12 pt above the whole navigation inset, gesture handle or 3-button bar', () => {
    expect(dockBottomSpace('android', 24)).toBe(36);
    expect(dockBottomSpace('android', 48)).toBe(60);
    expect(dockBottomSpace('android', 0)).toBe(12);
  });

  it('never reads a negative inset', () => {
    expect(dockBottomSpace('android', -4)).toBe(12);
    expect(dockBottomSpace('ios', -4)).toBe(12);
  });
});
