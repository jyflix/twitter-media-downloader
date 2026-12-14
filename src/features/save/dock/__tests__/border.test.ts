/** The Dock's moving border (docs/DESIGN.md 6.1, "Look and moving border"): its outline, light, clock, modes and colors. */
import { describe, expect, it } from 'vitest';

import { FIXED } from '@/theme';
import { palettes } from '@/theme/colors';
import { mixColor } from '@/ui/color';

import type { DockButton, DockPrimary } from '../../dock-model';
import {
  advanceLap,
  BEAM,
  type BeamDash,
  BORDER,
  borderLook,
  borderMode,
  dashArray,
  dashOffset,
  LIGHT_TINT,
  offersPasteOrSave,
  outline,
  outlinePath,
  roundedRectPerimeter,
} from '../border';
import { ACTION, DOCK, dockWidth, FIELD } from '../geometry';

/** The reference phone's idle Dock: 369 wide, 16 + 56 + 8 + 18 + 8 + 60 + 16 tall, radius 40. */
const CARD = { width: dockWidth(393), height: 182, radius: 40 };
const CORE = BEAM.find((dash) => dash.core) as BeamDash;

/** Where a dash starts on the path, from its offset: the pattern begins at −offset. */
function dashStart(dash: BeamDash, head: number, perimeter: number): number {
  return (perimeter - dashOffset(dash, head, perimeter)) % perimeter;
}

/** `value` mod 1, in [0, 1). */
function wrap(value: number): number {
  return value - Math.floor(value);
}

function button(action: DockButton['action'], options: { disabled?: boolean; loading?: boolean } = {}): DockButton {
  return { kind: 'button', label: 'Label', disabled: options.disabled ?? false, loading: options.loading ?? false, action };
}

const PASTE_LINK = button({ type: 'pasteLink' });
const SAVE = button({ type: 'save' });
const CHARGE: DockPrimary = {
  kind: 'charge',
  phase: 'running',
  fraction: 0.4,
  accessibilityLabel: 'Downloading video',
  accessibilityValue: { min: 0, max: 100, now: 40, text: '40 percent' },
};

describe('the reference card', () => {
  it('is the idle Dock on the reference phone', () => {
    expect(CARD.width).toBe(369);
    expect(DOCK.padding * 2 + FIELD.height + DOCK.gap + DOCK.captionRow + DOCK.gap + ACTION.height).toBe(CARD.height);
  });
});

describe('roundedRectPerimeter', () => {
  it('is the straight runs plus one full circle of corners', () => {
    expect(roundedRectPerimeter(100, 50, 0)).toBe(300);
    expect(roundedRectPerimeter(369, 182, 40)).toBeCloseTo(2 * 289 + 2 * 102 + 2 * Math.PI * 40, 9);
  });

  it('is a circle when the radius reaches both half sides', () => {
    expect(roundedRectPerimeter(40, 40, 20)).toBeCloseTo(2 * Math.PI * 20, 9);
  });

  it('clamps the radius to half the shorter side, as SVG draws it', () => {
    expect(roundedRectPerimeter(100, 40, 30)).toBeCloseTo(roundedRectPerimeter(100, 40, 20), 9);
    expect(roundedRectPerimeter(100, 40, -5)).toBe(280);
  });

  it('is 0 for an empty or negative box', () => {
    expect(roundedRectPerimeter(0, 0, 10)).toBe(0);
    expect(roundedRectPerimeter(-10, -4, 10)).toBe(0);
  });
});

describe('outline', () => {
  it('insets the stroke by half its width, concentric with the card', () => {
    const shape = outline(CARD.width, CARD.height, CARD.radius, BORDER.stroke);
    expect(shape).toMatchObject({ x: 1, y: 1, width: 367, height: 180, radius: 39 });
    expect(shape.perimeter).toBeCloseTo(roundedRectPerimeter(367, 180, 39), 9);
  });

  it('defaults to the light stroke', () => {
    expect(outline(CARD.width, CARD.height, CARD.radius)).toEqual(outline(CARD.width, CARD.height, CARD.radius, BORDER.stroke));
  });

  it('clamps the radius on a short card, and collapses a card thinner than the stroke', () => {
    expect(outline(10, 4, 40, 2)).toMatchObject({ width: 8, height: 2, radius: 1 });
    expect(outline(1, 1, 10, 2)).toEqual({ x: 1, y: 1, width: 0, height: 0, radius: 0, perimeter: 0 });
  });
});

describe('outlinePath', () => {
  it('starts at the top-left corner’s end and runs clockwise, closed', () => {
    expect(outlinePath(outline(CARD.width, CARD.height, CARD.radius))).toBe(
      'M40 1H329A39 39 0 0 1 368 40V142A39 39 0 0 1 329 181H40A39 39 0 0 1 1 142V40A39 39 0 0 1 40 1Z',
    );
  });

  it('draws no arcs without a radius', () => {
    expect(outlinePath({ x: 0, y: 0, width: 10, height: 5, radius: 0, perimeter: 30 })).toBe('M0 0H10V5H0V0Z');
  });

  it('rounds to thousandths', () => {
    expect(outlinePath({ x: 0.75, y: 0.75, width: 100.3333333, height: 50, radius: 10.123456, perimeter: 1 })).toBe(
      'M10.873 0.75H90.96A10.123 10.123 0 0 1 101.083 10.873V40.627A10.123 10.123 0 0 1 90.96 50.75H10.873A10.123 10.123 0 0 1 0.75 40.627V10.873A10.123 10.123 0 0 1 10.873 0.75Z',
    );
  });
});

describe('BEAM', () => {
  it('lists the dashes faintest first, ending in the one opaque core', () => {
    const opacities = BEAM.map((dash) => dash.opacity);
    expect(opacities).toEqual([...opacities].sort((a, b) => a - b));
    expect(BEAM.filter((dash) => dash.core)).toEqual([BEAM[BEAM.length - 1]]);
    expect(CORE).toMatchObject({ opacity: 1, tail: 0.035 });
  });

  it('reaches back further the fainter a dash is, under a third of the outline', () => {
    for (let i = 1; i < BEAM.length; i++) expect(BEAM[i].tail).toBeLessThan(BEAM[i - 1].tail);
    for (const dash of BEAM) {
      expect(dash.tail).toBeGreaterThan(0);
      expect(dash.tail).toBeLessThan(1 / 3);
    }
  });

  it('rises toward the head in even steps, so the tail reads as one smooth comet', () => {
    // The alpha where the tail dashes overlap, band by band from the far end to the core.
    let clear = 1;
    const bands = BEAM.filter((dash) => !dash.core).map((dash) => {
      clear *= 1 - dash.opacity;
      return 1 - clear;
    });
    expect(bands).toHaveLength(7);
    bands.forEach((alpha, index) => {
      const step = alpha - (index === 0 ? 0 : bands[index - 1]);
      expect(step).toBeGreaterThan(0.1);
      expect(step).toBeLessThan(0.13);
    });
    expect(bands[bands.length - 1]).toBeCloseTo(0.81, 2);
  });

  it('tones the tail from its far end (0) to the core (1)', () => {
    const tones = BEAM.map((dash) => dash.tone);
    expect(tones[0]).toBe(0);
    expect(tones.slice(-2)).toEqual([1, 1]);
    expect(tones).toEqual([...tones].sort((a, b) => a - b));
  });
});

describe('dashArray', () => {
  const perimeter = outline(CARD.width, CARD.height, CARD.radius).perimeter;

  it('draws each dash once per perimeter, as long as its tail', () => {
    for (const dash of BEAM) {
      const [on, off] = dashArray(dash, perimeter);
      expect(on).toBeCloseTo(dash.tail * perimeter, 9);
      expect(on + off).toBeCloseTo(perimeter, 9);
    }
  });

  it('keeps a dash within the perimeter', () => {
    expect(dashArray({ tail: 1.5, opacity: 1, tone: 0, core: false }, 100)).toEqual([100, 0]);
    expect(dashArray({ tail: -0.2, opacity: 1, tone: 0, core: false }, 100)).toEqual([0, 100]);
    expect(dashArray(CORE, 0)).toEqual([0, 0]);
    expect(dashArray(CORE, -5)).toEqual([0, 0]);
  });
});

describe('dashOffset', () => {
  const perimeter = outline(CARD.width, CARD.height, CARD.radius).perimeter;
  const heads = [0, 0.001, 0.1, 0.25, 0.33, 0.5, 0.75, 0.9, 0.999];

  it('stays in [0, perimeter)', () => {
    for (const dash of BEAM) {
      for (const head of heads) {
        const offset = dashOffset(dash, head, perimeter);
        expect(offset).toBeGreaterThanOrEqual(0);
        expect(offset).toBeLessThan(perimeter);
      }
    }
  });

  it('puts every dash from its tail behind the head', () => {
    for (const dash of BEAM) {
      for (const head of heads) {
        const start = dashStart(dash, head, perimeter) / perimeter;
        const expected = wrap(head - dash.tail);
        // Compare on the circle, so 0 and 1 are the same place.
        expect(Math.min(Math.abs(start - expected), 1 - Math.abs(start - expected))).toBeLessThan(1e-9);
      }
    }
  });

  it('lines every dash’s front up at the head', () => {
    for (const head of [0.02, 0.6]) {
      for (const dash of BEAM) {
        const front = wrap((dashStart(dash, head, perimeter) + dashArray(dash, perimeter)[0]) / perimeter);
        expect(front).toBeCloseTo(head, 9);
      }
    }
  });

  it('moves the light forward along the path as the head advances', () => {
    const before = dashOffset(CORE, 0.2, perimeter);
    const after = dashOffset(CORE, 0.3, perimeter);
    expect(before - after).toBeCloseTo(0.1 * perimeter, 9);
  });

  it('loops without a seam: a full lap lands where it started', () => {
    for (const dash of BEAM) {
      expect(dashOffset(dash, 1, perimeter)).toBeCloseTo(dashOffset(dash, 0, perimeter), 9);
    }
  });

  it('is 0 with no outline or no head', () => {
    expect(dashOffset(CORE, 0.5, 0)).toBe(0);
    expect(dashOffset(CORE, Number.NaN, perimeter)).toBe(0);
    expect(dashOffset(CORE, Number.POSITIVE_INFINITY, perimeter)).toBe(0);
  });
});

describe('advanceLap', () => {
  it('moves one frame’s share of a 3.6 s lap', () => {
    expect(BORDER.lapMs).toBe(3600);
    expect(advanceLap(0.25, 16)).toBeCloseTo(0.25 + 16 / 3600, 12);
    expect(advanceLap(0.25, 16, 1000)).toBeCloseTo(0.266, 12);
  });

  it('wraps past the end of the lap', () => {
    expect(advanceLap(0.999, 18)).toBeCloseTo(0.999 + 18 / 3600 - 1, 12);
  });

  it('runs one lap in 3.6 s at 60 fps', () => {
    let head = 0;
    for (let frame = 0; frame < 216; frame++) head = advanceLap(head, 1000 / 60);
    expect(Math.min(head, 1 - head)).toBeLessThan(1e-9);
  });

  it('never jumps further than 48 ms in one frame', () => {
    expect(advanceLap(0, 1000)).toBeCloseTo(BORDER.maxStepMs / BORDER.lapMs, 12);
    expect(advanceLap(0, 60_000)).toBeCloseTo(48 / 3600, 12);
  });

  it('holds still on the first frame and on an empty or broken step', () => {
    expect(advanceLap(0.4, null)).toBe(0.4);
    expect(advanceLap(0.4, 0)).toBe(0.4);
    expect(advanceLap(0.4, -16)).toBe(0.4);
    expect(advanceLap(0.4, Number.NaN)).toBe(0.4);
    expect(advanceLap(0.4, 16, 0)).toBe(0.4);
  });

  it('keeps the head in [0, 1)', () => {
    expect(advanceLap(1.25, null)).toBe(0.25);
    expect(advanceLap(Number.NaN, 36)).toBeCloseTo(0.01, 12);
  });
});

describe('offersPasteOrSave', () => {
  it('is true for Paste link, the iOS Paste control and Save, ready to tap', () => {
    expect(offersPasteOrSave(PASTE_LINK)).toBe(true);
    expect(offersPasteOrSave(button({ type: 'pasteLink', text: 'https://x.com/a/status/1' }))).toBe(true);
    expect(offersPasteOrSave({ kind: 'pasteControl' })).toBe(true);
    expect(offersPasteOrSave(SAVE)).toBe(true);
  });

  it('is false while disabled or loading', () => {
    expect(offersPasteOrSave(button({ type: 'save' }, { disabled: true }))).toBe(false);
    expect(offersPasteOrSave(button({ type: 'pasteLink' }, { loading: true }))).toBe(false);
  });

  it('is false for every other primary, and the Charge', () => {
    for (const action of [
      { type: 'findPost' },
      { type: 'backToX' },
      { type: 'cancel' },
      { type: 'share' },
      { type: 'dismiss' },
      { type: 'openQuality' },
    ] as const) {
      expect(offersPasteOrSave(button(action))).toBe(false);
    }
    expect(offersPasteOrSave(CHARGE)).toBe(false);
  });
});

describe('borderMode', () => {
  const scene = { primary: PASTE_LINK, moment: false, motionReduced: false, inFront: true };

  it('runs while the Dock offers Paste link or Save, in front', () => {
    expect(borderMode(scene)).toBe('running');
    expect(borderMode({ ...scene, primary: SAVE })).toBe('running');
    expect(borderMode({ ...scene, primary: { kind: 'pasteControl' } })).toBe('running');
  });

  it('rests during a download, a Dock moment, or another primary', () => {
    expect(borderMode({ ...scene, primary: CHARGE })).toBe('resting');
    expect(borderMode({ ...scene, moment: true })).toBe('resting');
    expect(borderMode({ ...scene, primary: button({ type: 'findPost' }) })).toBe('resting');
  });

  it('rests in the background or behind a sheet', () => {
    expect(borderMode({ ...scene, inFront: false })).toBe('resting');
  });

  it('holds a still outline with Reduce Motion, only where the light would run', () => {
    expect(borderMode({ ...scene, motionReduced: true })).toBe('still');
    expect(borderMode({ ...scene, motionReduced: true, primary: CHARGE })).toBe('resting');
    expect(borderMode({ ...scene, motionReduced: true, moment: true })).toBe('resting');
  });
});

describe('borderLook', () => {
  /** The green channel of an `rgba()` color. */
  const green = (color: string) => Number(/^rgba\(\d+,(\d+),/.exec(color)?.[1]);

  it('lights the light card with a Volt tail deepening toward an accent.text head, over an 8% Ink hairline', () => {
    const look = borderLook('light', palettes.light, FIXED, false);
    expect(look.hairline).toBe('rgba(11,12,15,0.08)');
    expect(look.still).toBe('#4A7300');
    expect(look.beam).toHaveLength(BEAM.length);
    expect(look.beam[0]).toBe('rgba(200,240,49,1)');
    expect(look.beam[BEAM.length - 2]).toBe(mixColor('#C8F031', '#4A7300', LIGHT_TINT));
    expect(look.beam[BEAM.length - 2]).toBe('rgba(124,165,20,1)');
    expect(look.beam[BEAM.length - 1]).toBe('#4A7300');
    const tail = look.beam.slice(0, -1).map(green);
    for (let i = 1; i < tail.length; i++) expect(tail[i]).toBeLessThan(tail[i - 1]);
  });

  it('lights the dark card with a Volt tail and an accent.spark head, over a 16% Volt hairline', () => {
    const look = borderLook('dark', palettes.dark, FIXED, false);
    expect(look.hairline).toBe('rgba(200,240,49,0.16)');
    expect(look.still).toBe('rgba(200,240,49,0.7)');
    expect(look.beam).toEqual([...BEAM.slice(0, -1).map(() => '#C8F031'), '#F2FFC2']);
  });

  it('leaves the edge to the surface’s line.border outline with High Contrast', () => {
    const light = borderLook('light', palettes.lightHC, FIXED, true);
    expect(light.hairline).toBeNull();
    expect(light.still).toBe(palettes.lightHC.accent.text);
    expect(light.beam[BEAM.length - 1]).toBe(palettes.lightHC.accent.text);
    expect(borderLook('dark', palettes.darkHC, FIXED, true).hairline).toBeNull();
  });
});
