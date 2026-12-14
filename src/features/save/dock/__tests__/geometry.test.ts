/** The Dock's geometry (docs/DESIGN.md 6.1, 10.3) and the Charge's fill, sheen, disc and check (4.3). */
import { describe, expect, it } from 'vitest';

import {
  ACTION,
  actionLayout,
  CHARGE,
  CHECK,
  checkPath,
  DOCK,
  discSlot,
  dockInnerWidth,
  dockWidth,
  fillOffset,
  fillWidth,
  labelFit,
  labelLineHeight,
  labelRoom,
  morphFrame,
  primaryHeight,
  RING,
  ringCanvas,
  sheenOverhang,
  sheenX,
} from '../geometry';

describe('dockWidth', () => {
  it('is the window less 24, up to 560, so the reference phone gets 369 and 345 inside', () => {
    expect(dockWidth(393)).toBe(369);
    expect(dockInnerWidth(393)).toBe(345);
    expect(dockWidth(1024)).toBe(DOCK.maxWidth);
    expect(dockInnerWidth(1024)).toBe(536);
    expect(dockWidth(10)).toBe(0);
  });

  it('adds up to the 162 / 214 / 226 heights of 6.1', () => {
    const base = DOCK.padding + 48 + DOCK.gap + DOCK.captionRow + DOCK.gap + ACTION.height + DOCK.padding;
    expect(base).toBe(162);
    expect(base + 44 + DOCK.gap).toBe(214);
    expect(base + 56 + DOCK.gap).toBe(226);
  });
});

describe('actionLayout', () => {
  it('gives the primary 345, 281 or 217 on the reference phone', () => {
    expect(actionLayout(345, 0, false).primary.width).toBe(345);
    expect(actionLayout(345, 1, false).primary.width).toBe(281);
    expect(actionLayout(345, 2, false).primary.width).toBe(217);
  });

  it('puts the side buttons after the primary, 8 apart, centered on the row', () => {
    const layout = actionLayout(345, 2, false);
    expect(layout.side).toEqual([
      { x: 225, y: 0, width: 56, height: 56 },
      { x: 289, y: 0, width: 56, height: 56 },
    ]);
    expect(layout.height).toBe(56);
    const tall = actionLayout(345, 1, false, 60);
    expect(tall.height).toBe(60);
    expect(tall.side[0]?.y).toBe(2);
    expect(tall.primary.y).toBe(0);
  });

  it('moves the side buttons to a right-aligned second row, 64 lower', () => {
    const layout = actionLayout(345, 2, true, 72);
    expect(layout.primary).toEqual({ x: 0, y: 0, width: 345, height: 72 });
    expect(layout.side.map((slot) => [slot.x, slot.y])).toEqual([
      [225, 80],
      [289, 80],
    ]);
    expect(layout.height).toBe(72 + 64);
  });
});

describe('the primary label (10.3)', () => {
  it('grows the button with the text: max(56, lines + 28), with lines capped at 2.0', () => {
    expect(labelLineHeight(1)).toBe(22);
    expect(labelLineHeight(3)).toBe(44);
    expect(primaryHeight(labelLineHeight(1))).toBe(56);
    expect(primaryHeight(labelLineHeight(1.5))).toBe(61);
    expect(primaryHeight(2 * labelLineHeight(2))).toBe(116);
  });

  it('leaves the label the width inside the padding and the icon', () => {
    expect(labelRoom(281, true)).toBe(281 - 40 - 28);
    expect(labelRoom(345, false)).toBe(305);
    expect(labelRoom(10, true)).toBe(0);
  });

  it('drops the size first, then wraps, and never truncates', () => {
    expect(labelFit(200, 180, 120)).toEqual({ text: 'label', wraps: false });
    expect(labelFit(200, 230, 120)).toEqual({ text: 'shortLabel', wraps: false });
    expect(labelFit(100, 230, 120)).toEqual({ text: 'shortLabel', wraps: true });
    expect(labelFit(100, 230)).toEqual({ text: 'label', wraps: true });
  });
});

describe('the Charge fill (4.3)', () => {
  it('keeps the 56 pt seed and reaches the full width at 1', () => {
    expect(fillWidth(0, 281)).toBe(CHARGE.seed);
    expect(fillWidth(0.1, 281)).toBe(56);
    expect(fillWidth(0.62, 281)).toBeCloseTo(174.22);
    expect(fillWidth(1, 281)).toBe(281);
    expect(fillWidth(2, 281)).toBe(281);
    expect(fillWidth(Number.NaN, 281)).toBe(56);
  });

  it('moves the fill clip left by what is missing, and never right', () => {
    expect(fillOffset(1, 281)).toBe(-0);
    expect(fillOffset(0, 281)).toBe(-(281 - 56));
    expect(fillOffset(0.5, 281)).toBeCloseTo(-140.5);
    // The disc: the capsule is as wide as the seed.
    expect(fillOffset(1, 56)).toBe(-0);
  });
});

describe('the sheen band (4.3)', () => {
  it('reaches about 7 pt past its box at a 14° slant', () => {
    expect(sheenOverhang(56)).toBeCloseTo(6.98, 2);
  });

  it('crosses from wholly before the capsule to wholly past the fill edge', () => {
    const overhang = sheenOverhang(56);
    expect(sheenX(0, 174, 56)).toBeCloseTo(-(CHARGE.sheenBand + overhang));
    expect(sheenX(1, 174, 56)).toBeCloseTo(174 + overhang);
    expect(sheenX(0.5, 174, 56)).toBeCloseTo((174 + overhang - (72 + overhang)) / 2);
    expect(sheenX(3, 174, 56)).toBeCloseTo(174 + overhang);
  });
});

describe('the done disc, check and ring (Phase C)', () => {
  it('collapses around the capsule center', () => {
    expect(discSlot({ x: 0, y: 0, width: 281, height: 56 })).toEqual({ x: 112.5, y: 0, width: 56, height: 56 });
  });

  it('collapses the capsule to the disc, then expands the disc to the done primary', () => {
    expect(morphFrame(0, 281, 0, 217, 0, 0)).toEqual({ x: 0, width: 281 });
    expect(morphFrame(0, 281, 0, 217, 1, 0)).toEqual({ x: 112.5, width: 56 });
    expect(morphFrame(0, 281, 0, 217, 0.5, 0)).toEqual({ x: 56.25, width: 168.5 });
    expect(morphFrame(0, 281, 0, 217, 1, 1)).toEqual({ x: 0, width: 217 });
    expect(morphFrame(0, 281, 0, 345, 1, 0.5)).toEqual({ x: 56.25, width: 200.5 });
  });

  it('draws lucide check in a 24 pt box', () => {
    const { d, length } = checkPath();
    expect(d).toBe('M20 6L9 17L4 12');
    expect(length).toBeCloseTo(11 * Math.SQRT2 + 5 * Math.SQRT2);
    expect(CHECK.stroke).toBe(3);
  });

  it('leaves room for the ring at its widest', () => {
    expect(RING.from).toBe(CHARGE.radius);
    expect(ringCanvas()).toBe(96);
  });
});
