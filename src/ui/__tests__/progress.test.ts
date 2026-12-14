/**
 * Progress math (docs/DESIGN.md 4.3, 6.15, 6.23): percent labels, the transform-only bar, the sweep, the rings and
 * the skeleton shimmer.
 */
import { describe, expect, it } from 'vitest';

import {
  barOffset,
  clampProgress,
  displayPercent,
  RING_SPIN_MS,
  RING_STROKE,
  ringCheck,
  ringDashOffset,
  ringGeometry,
  SPINNER_ARC,
  SWEEP_SEGMENT,
  sweepOffset,
} from '../progress';
import { SHIMMER_BAND, SHIMMER_FROM, SHIMMER_TO, shimmerX } from '../shimmer';

describe('clampProgress', () => {
  it('keeps progress within 0–1 and reads anything else as 0', () => {
    expect(clampProgress(0.5)).toBe(0.5);
    expect(clampProgress(-0.2)).toBe(0);
    expect(clampProgress(1.4)).toBe(1);
    expect(clampProgress(Number.NaN)).toBe(0);
    expect(clampProgress(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('displayPercent', () => {
  it('floors, and holds 99 until the last byte so 100% only ever means done', () => {
    expect(displayPercent(0)).toBe(0);
    expect(displayPercent(0.629)).toBe(62);
    expect(displayPercent(0.995)).toBe(99);
    expect(displayPercent(0.99999)).toBe(99);
    expect(displayPercent(1)).toBe(100);
  });

  it("doesn't floor a binary fraction one low", () => {
    expect(displayPercent(0.29)).toBe(29);
    expect(displayPercent(0.57)).toBe(57);
    for (let total = 1; total <= 300; total++) {
      for (let done = 0; done < total; done++) {
        expect(displayPercent(done / total)).toBe(Math.min(99, Math.floor((done * 100) / total)));
      }
    }
  });
});

describe('the thin bar', () => {
  it('moves a full-width fill left by (1 − p) × W', () => {
    expect(barOffset(0.62, 300)).toBeCloseTo(-114);
    expect(barOffset(0, 300)).toBe(-300);
    expect(barOffset(1, 300)).toBeCloseTo(0);
  });

  it('sweeps a 30% segment from fully left of the track to fully right', () => {
    expect(SWEEP_SEGMENT).toBe(0.3);
    expect(sweepOffset(0, 200)).toBeCloseTo(-60);
    expect(sweepOffset(1, 200)).toBeCloseTo(200);
    expect(sweepOffset(0.5, 200)).toBeCloseTo(70);
  });
});

describe('the rings', () => {
  it('uses the 6.15 strokes', () => {
    expect(RING_STROKE).toEqual({ 20: 2.5, 32: 3, 36: 3, 64: 3 });
  });

  it('insets the circle by half its stroke', () => {
    const ring = ringGeometry(32);
    expect(ring).toMatchObject({ size: 32, stroke: 3, radius: 14.5 });
    expect(ring.circumference).toBeCloseTo(2 * Math.PI * 14.5);
    expect(ringGeometry(20).radius).toBe(8.75);
  });

  it('shows p of the circle through the dash offset', () => {
    const { circumference } = ringGeometry(36);
    expect(ringDashOffset(0, circumference)).toBeCloseTo(circumference);
    expect(ringDashOffset(0.25, circumference)).toBeCloseTo(0.75 * circumference);
    expect(ringDashOffset(1, circumference)).toBeCloseTo(0);
  });

  it('turns a 25% arc once per 900 ms while indeterminate', () => {
    expect(SPINNER_ARC).toBe(0.25);
    expect(RING_SPIN_MS).toBe(900);
  });

  it('draws the done check inside the ring, as one stroke of known length', () => {
    for (const size of [20, 32, 36, 64] as const) {
      const { stroke } = ringGeometry(size);
      const check = ringCheck(size, stroke);
      expect(check.d).toMatch(/^M[\d.]+ [\d.]+ L[\d.]+ [\d.]+ L[\d.]+ [\d.]+$/);
      const numbers = check.d.match(/[\d.]+/g)?.map(Number) ?? [];
      for (const value of numbers) {
        expect(value).toBeGreaterThanOrEqual(stroke);
        expect(value).toBeLessThanOrEqual(size - stroke);
      }
      expect(check.length).toBeGreaterThan(0);
    }
  });
});

describe('the skeleton shimmer', () => {
  it('moves a band 40% of the card wide by translateX from −40% to 140% of the card', () => {
    expect(SHIMMER_BAND).toBe(0.4);
    expect([SHIMMER_FROM, SHIMMER_TO]).toEqual([-0.4, 1.4]);
    expect(shimmerX(0, 300)).toBeCloseTo(-120);
    expect(shimmerX(0.5, 300)).toBeCloseTo(150);
    expect(shimmerX(1, 300)).toBeCloseTo(420);
  });

  it('starts just out of sight on the left', () => {
    expect(shimmerX(0, 300) + SHIMMER_BAND * 300).toBeCloseTo(0);
  });
});
