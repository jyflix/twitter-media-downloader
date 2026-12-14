/** The Dock's lift (docs/DESIGN.md 6.1, 3.5), the SmartInput's outlines (6.2, 3.1.3) and the Charge's sheen (4.3). */
import { describe, expect, it } from 'vitest';

import { buildTheme, FIXED } from '@/theme';
import { palettes } from '@/theme/colors';

import { DOCK_GLOW, dockLift, inputOutline, sheenGradient } from '../look';

describe('dockLift', () => {
  const volt = FIXED.brand.volt;

  it('lifts the light Dock with e3, deeper than the list’s e1 cards', () => {
    const e3 = buildTheme('light', 390, { os: 'ios' }).elevation.e3;
    expect(dockLift('light', e3, volt, true)).toBe(e3);
    const old = buildTheme('light', 390, { os: 'android', androidApi: 27 }).elevation.e3;
    expect(dockLift('light', old, volt, false)).toEqual({ elevation: 6 });
  });

  it('glows the dark Dock in Volt at 12%, and casts no shadow', () => {
    const e3 = buildTheme('dark', 390, { os: 'ios' }).elevation.e3;
    expect(DOCK_GLOW).toEqual({ blur: 28, alpha: 0.12 });
    expect(dockLift('dark', e3, volt, true)).toEqual({ boxShadow: '0px 0px 28px rgba(200,240,49,0.12)' });
  });

  it('goes without the glow where boxShadow doesn’t draw', () => {
    const e3 = buildTheme('dark', 390, { os: 'android', androidApi: 27 }).elevation.e3;
    expect(dockLift('dark', e3, volt, false)).toEqual({});
  });
});

describe('inputOutline', () => {
  it('draws accent.fill while focused, focus.ring with High Contrast, and nothing at rest', () => {
    expect(inputOutline({ focused: false, warning: false, highContrast: false })).toEqual({ ring: null, edge: null });
    expect(inputOutline({ focused: true, warning: false, highContrast: false })).toEqual({ ring: 'accent.fill', edge: null });
    expect(inputOutline({ focused: true, warning: false, highContrast: true })).toEqual({ ring: 'focus.ring', edge: 'line.border' });
  });

  it('lets the warning outline win, focused or not', () => {
    expect(inputOutline({ focused: false, warning: true, highContrast: false }).ring).toBe('status.warning');
    expect(inputOutline({ focused: true, warning: true, highContrast: true }).ring).toBe('status.warning');
  });

  it('keeps the 1 pt High Contrast edge at rest', () => {
    expect(inputOutline({ focused: false, warning: false, highContrast: true })).toEqual({ ring: null, edge: 'line.border' });
  });
});

describe('sheenGradient', () => {
  it('is accent.spark at [0, 0.18, 0.8, 0.18, 0] on ink', () => {
    const spark = palettes.light.accent.spark;
    expect(spark).toBe('#C8F031');
    expect(sheenGradient('light', spark, FIXED.player.text)).toEqual({
      colors: ['rgba(200,240,49,0)', 'rgba(200,240,49,0.18)', 'rgba(200,240,49,0.8)', 'rgba(200,240,49,0.18)', 'rgba(200,240,49,0)'],
      locations: [0, 0.36, 0.5, 0.64, 1],
    });
  });

  it('is white 0 → 40% → 0 on Volt', () => {
    expect(sheenGradient('dark', palettes.dark.accent.spark, FIXED.player.text)).toEqual({
      colors: ['rgba(255,255,255,0)', 'rgba(255,255,255,0.4)', 'rgba(255,255,255,0)'],
      locations: [0, 0.5, 1],
    });
  });
});
