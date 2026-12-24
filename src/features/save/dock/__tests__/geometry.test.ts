/** The Dock's geometry (docs/DESIGN.md 6.1, 10.3) and the Charge's fill, sheen, disc and check (4.3). */
import { describe, expect, it } from 'vitest';

import {
  ACTION,
  actionLayout,
  CHARGE,
  CHECK,
  checkPath,
  DOCK,
  dockInnerWidth,
  dockWidth,
  FIELD,
  fillOffset,
  fillWidth,
  LABEL_SLACK,
  LIFT_REACH,
  labelFit,
  labelLineHeight,
  labelRoom,
  liftReach,
  morphFrame,
  primaryHeight,
  RING,
  ringCanvas,
  sheenOverhang,
  sheenX,
} from '../geometry';

describe('dockWidth', () => {
  it('is the window less 24, up to 560, so the reference phone gets 369 and 337 inside', () => {
    expect(dockWidth(393)).toBe(369);
    expect(dockInnerWidth(393)).toBe(337);
    expect(dockWidth(1024)).toBe(DOCK.maxWidth);
    expect(dockInnerWidth(1024)).toBe(528);
    expect(dockWidth(10)).toBe(0);
  });

  it('adds up to the 182 / 234 / 246 heights of 6.1', () => {
    const base = DOCK.padding + FIELD.height + DOCK.gap + DOCK.captionRow + DOCK.gap + ACTION.height + DOCK.padding;
    expect(base).toBe(182);
    expect(base + 44 + DOCK.gap).toBe(234);
    expect(base + 56 + DOCK.gap).toBe(246);
  });

  it('keeps the field concentric inside the card, its text in line with the caption', () => {
    expect(FIELD).toEqual({ height: 56, radius: 24, paddingLeft: 20, paddingRight: 6 });
    expect(FIELD.radius).toBe(40 - DOCK.padding);
    expect(DOCK.captionInset).toBe(FIELD.paddingLeft);
  });
});

describe('actionLayout', () => {
  it('gives the primary 337, 273 or 209 on the reference phone', () => {
    expect(actionLayout(337, 0, false).primary.width).toBe(337);
    expect(actionLayout(337, 1, false).primary.width).toBe(273);
    expect(actionLayout(337, 2, false).primary.width).toBe(209);
  });

  it('puts the side buttons after the primary, 8 apart, centered on the row', () => {
    const layout = actionLayout(337, 2, false);
    expect(layout.side).toEqual([
      { x: 217, y: 2, width: 56, height: 56 },
      { x: 281, y: 2, width: 56, height: 56 },
    ]);
    expect(layout.primary).toEqual({ x: 0, y: 0, width: 209, height: 60 });
    expect(layout.height).toBe(60);
    const tall = actionLayout(337, 1, false, 66);
    expect(tall.height).toBe(66);
    expect(tall.side[0]?.y).toBe(5);
    expect(tall.primary.y).toBe(0);
  });

  it('moves the side buttons to a right-aligned second row, 64 lower', () => {
    const layout = actionLayout(337, 2, true, 72);
    expect(layout.primary).toEqual({ x: 0, y: 0, width: 337, height: 72 });
    expect(layout.side.map((slot) => [slot.x, slot.y])).toEqual([
      [217, 80],
      [281, 80],
    ]);
    expect(layout.height).toBe(72 + 64);
  });
});

describe('the reach over the keyboard (14.1)', () => {
  it('goes further than any keyboard lifts the Dock', () => {
    // The tallest are those of large tablets, around 500.
    expect(LIFT_REACH).toBeGreaterThan(600);
  });

  it('iOS: a hit slop, so the view stays where the Dock rests', () => {
    expect(liftReach('ios')).toEqual({ hitSlop: { top: LIFT_REACH } });
  });

  it('Android: a view that really is taller, but takes no more room and moves the Dock by no pixel', () => {
    const { hitSlop, style } = liftReach('android');
    expect(hitSlop).toBeUndefined();
    expect(style).toEqual({ paddingTop: LIFT_REACH, marginTop: -LIFT_REACH });
    for (let dpi = 120; dpi <= 640; dpi++) expect(Number.isInteger((LIFT_REACH * dpi) / 160)).toBe(true);
  });

  it('web: none, where the Dock never leaves its place', () => {
    expect(liftReach('web')).toEqual({});
  });
});

describe('the primary label (10.3)', () => {
  it('sets the label in title3 at 700 beside a 22 pt icon', () => {
    expect(ACTION.label).toEqual({ role: 'title3', weight: 700 });
    expect(ACTION.icon).toBe(22);
  });

  it('grows the button with the text: max(60, lines + 28), with lines capped at 2.0', () => {
    expect(labelLineHeight(1)).toBe(25);
    expect(labelLineHeight(3)).toBe(50);
    expect(primaryHeight(labelLineHeight(1))).toBe(60);
    expect(primaryHeight(labelLineHeight(1.5))).toBe(66);
    expect(primaryHeight(2 * labelLineHeight(2))).toBe(128);
  });

  it('leaves the label the width inside the padding and the icon', () => {
    expect(labelRoom(273, true)).toBe(273 - 40 - 30);
    expect(labelRoom(337, false)).toBe(297);
    expect(labelRoom(10, true)).toBe(0);
  });

  it('drops the size first, then wraps, and never truncates', () => {
    expect(labelFit(200, 180, 120)).toEqual({ text: 'label', wraps: false });
    expect(labelFit(200, 230, 120)).toEqual({ text: 'shortLabel', wraps: false });
    expect(labelFit(100, 230, 120)).toEqual({ text: 'shortLabel', wraps: true });
    expect(labelFit(100, 230)).toEqual({ text: 'label', wraps: true });
    // One line needs its slack too: without it, Android could still break the line.
    expect(labelFit(200, 200 - LABEL_SLACK)).toEqual({ text: 'label', wraps: false });
    expect(labelFit(200, 200)).toEqual({ text: 'label', wraps: true });
  });
});

describe('the Charge fill (4.3)', () => {
  it('keeps the 60 pt seed and reaches the full width at 1', () => {
    expect(CHARGE.seed).toBe(ACTION.height);
    expect(fillWidth(0, 273)).toBe(CHARGE.seed);
    expect(fillWidth(0.1, 273)).toBe(60);
    expect(fillWidth(0.62, 273)).toBeCloseTo(169.26);
    expect(fillWidth(1, 273)).toBe(273);
    expect(fillWidth(2, 273)).toBe(273);
    expect(fillWidth(Number.NaN, 273)).toBe(60);
  });

  it('moves the fill clip left by what is missing, and never right', () => {
    expect(fillOffset(1, 273)).toBe(-0);
    expect(fillOffset(0, 273)).toBe(-(273 - 60));
    expect(fillOffset(0.5, 273)).toBeCloseTo(-136.5);
    // The disc: the capsule is as wide as the seed.
    expect(fillOffset(1, 60)).toBe(-0);
  });
});

describe('the sheen band (4.3)', () => {
  it('reaches about 7.5 pt past its box at a 14° slant', () => {
    expect(sheenOverhang(60)).toBeCloseTo(7.48, 2);
  });

  it('crosses from wholly before the capsule to wholly past the fill edge', () => {
    const overhang = sheenOverhang(60);
    expect(sheenX(0, 174, 60)).toBeCloseTo(-(CHARGE.sheenBand + overhang));
    expect(sheenX(1, 174, 60)).toBeCloseTo(174 + overhang);
    expect(sheenX(0.5, 174, 60)).toBeCloseTo((174 + overhang - (72 + overhang)) / 2);
    expect(sheenX(3, 174, 60)).toBeCloseTo(174 + overhang);
  });
});

describe('the done disc, check and ring', () => {
  it('collapses the capsule to the disc, then expands the disc to the done primary', () => {
    expect(morphFrame(0, 273, 0, 209, 0, 0)).toEqual({ x: 0, width: 273 });
    expect(morphFrame(0, 273, 0, 209, 1, 0)).toEqual({ x: 106.5, width: 60 });
    expect(morphFrame(0, 273, 0, 209, 0.5, 0)).toEqual({ x: 53.25, width: 166.5 });
    expect(morphFrame(0, 273, 0, 209, 1, 1)).toEqual({ x: 0, width: 209 });
    expect(morphFrame(0, 273, 0, 337, 1, 0.5)).toEqual({ x: 53.25, width: 198.5 });
  });

  it('never reaches past the done primary while the clamped springs run (0–1)', () => {
    for (let step = 0; step <= 20; step++) {
      const expand = step / 20;
      const frame = morphFrame(0, 273, 0, 337, 1, expand);
      expect(frame.x).toBeGreaterThanOrEqual(0);
      expect(frame.x + frame.width).toBeLessThanOrEqual(337);
    }
  });

  it('draws lucide check in a 24 pt box', () => {
    const { d, length } = checkPath();
    expect(d).toBe('M20 6L9 17L4 12');
    expect(length).toBeCloseTo(11 * Math.SQRT2 + 5 * Math.SQRT2);
    expect(CHECK.stroke).toBe(3);
  });

  it('leaves room for the ring at its widest', () => {
    expect(RING.from).toBe(CHARGE.radius);
    expect(RING.from).toBe(30);
    expect(ringCanvas()).toBe(100);
  });
});
