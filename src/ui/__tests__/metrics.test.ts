/**
 * Component dimensions (docs/DESIGN.md 3.2, 3.7, 6.4, 6.5, 6.29).
 */
import { describe, expect, it } from 'vitest';

import { type } from '@/theme/type';

import {
  BUTTON,
  CHECKBOX,
  DISABLED_OPACITY,
  FOCUS_RING,
  ICON_BUTTON,
  iconStroke,
  PRESS_SCALE,
  PRESSED_TEXT_OPACITY,
  SPIN_MS,
} from '../metrics';

describe('iconStroke (3.7)', () => {
  it('is 2 below 24 pt and 1.75 from 24 pt up', () => {
    for (const size of [14, 16, 20, 22]) expect(iconStroke(size)).toBe(2);
    for (const size of [24, 28, 40]) expect(iconStroke(size)).toBe(1.75);
  });
});

describe('BUTTON (6.4)', () => {
  it('has the 6.4 sizes', () => {
    expect(BUTTON.L).toMatchObject({ height: 56, paddingX: 20, icon: 20, gap: 8, label: { role: 'headline' } });
    expect(BUTTON.M).toMatchObject({ height: 48, paddingX: 18, icon: 20, gap: 8, minWidth: 120, label: { role: 'callout', weight: 600 } });
    expect(BUTTON.S).toMatchObject({ height: 36, paddingX: 14, icon: 16, gap: 6, minWidth: 88, label: { role: 'subhead', weight: 600 } });
  });

  it('grows the 56 pt button as max(56, lineHeight × scale + 28) (3.2)', () => {
    expect(2 * BUTTON.L.paddingY).toBe(28);
  });

  it('fits each label in its height at font scale 1', () => {
    for (const metrics of Object.values(BUTTON)) {
      expect(type[metrics.label.role].lineHeight + 2 * metrics.paddingY).toBeLessThanOrEqual(metrics.height);
    }
  });
});

describe('ICON_BUTTON (6.5)', () => {
  it('has the 6.5 sizes and icons', () => {
    expect(ICON_BUTTON).toEqual({
      filled: { size: 56, icon: 24 },
      bare: { size: 44, icon: 24 },
      compact: { size: 36, icon: 20 },
      material: { size: 44, icon: 22 },
    });
  });
});

describe('states', () => {
  it('uses the 4.2, 6.4, 6.5 and 12.7 values', () => {
    expect(PRESS_SCALE).toBe(0.97);
    expect(PRESSED_TEXT_OPACITY).toBe(0.6);
    expect(DISABLED_OPACITY).toBe(0.38);
    expect(FOCUS_RING).toEqual({ width: 2, gap: 2 });
    expect(CHECKBOX).toMatchObject({ size: 24, hit: 44, check: 14, checkStroke: 3, ring: 1.5 });
  });

  it("turns the Loading spinner once per 800 ms (6), not at the ring's 900 ms (6.15)", () => {
    expect(SPIN_MS).toBe(800);
  });
});
