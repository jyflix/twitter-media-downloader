/** The clock of the tour's pictures (docs/DESIGN.md 7.10), and the room they get. */
import { describe, expect, it } from 'vitest';

import { dockInnerWidth } from '@/features/save/dock/geometry';

import { between, DOCK_BOX, during, PASTE, pictureScale, SAVE, SAVED_ROW, SHARE, SHARE_IOS, SHEET, STAGE, TAP_MS } from '../scene';

/** When each thing in a scene starts and ends, in the order it is written. */
function moments({ end: _end, ...scene }: Readonly<Record<string, number | readonly [number, number]>>) {
  return Object.entries(scene).map(([name, when]): [name: string, from: number, to: number] =>
    typeof when === 'number' ? [name, when, when + TAP_MS] : [name, ...when],
  );
}

describe.each([
  ['share', SHARE],
  ['share, on an iPhone', SHARE_IOS],
  ['paste', PASTE],
  ['save', SAVE],
])('the scene: %s', (_name, scene) => {
  it('is over when its clock ends, so that it rests on its last picture, and not long before', () => {
    const last = Math.max(...moments(scene).map(([, , to]) => to));
    for (const [name, from, to] of moments(scene)) expect(to, name).toBeGreaterThan(from);
    expect(last).toBeLessThanOrEqual(scene.end);
    expect(last).toBeGreaterThan(scene.end - 200);
  });

  it('starts with a tap, once the eye has followed the step that slid in, and goes on one thing after the other', () => {
    const starts = moments(scene).map(([, from]) => from);
    expect(starts[0]).toBe(750);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });
});

describe('during', () => {
  it('is 0 before a span and 1 after it', () => {
    expect([0, 100, 150, 200, 900].map((now) => during(now, [100, 200]))).toEqual([0, 0, 0.5, 1, 1]);
    expect(between(10, 20, 0.5)).toBe(15);
  });
});

describe('pictureScale', () => {
  const BUTTON = dockInnerWidth(412);

  it('draws the sheet, the Dock and the saved row as wide as the button under the picture', () => {
    for (const { width } of [SHEET.box, DOCK_BOX, SAVED_ROW]) expect(width * pictureScale(900, BUTTON)).toBeCloseTo(BUTTON);
  });

  it('never draws the stage larger than it is, or phones would blur it', () => {
    expect(pictureScale(900, dockInnerWidth(1180))).toBe(1);
  });

  it('draws it smaller in less room, and not at all when it would say nothing', () => {
    expect(pictureScale(240, BUTTON)).toBe(240 / STAGE.height);
    expect(pictureScale(160, BUTTON)).toBeCloseTo(1 / 3);
    expect(pictureScale(159, BUTTON)).toBe(0);
    expect(pictureScale(-80, BUTTON)).toBe(0);
  });
});
