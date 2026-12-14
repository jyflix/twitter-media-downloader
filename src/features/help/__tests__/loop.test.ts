import { describe, expect, it } from 'vitest';

import { motion } from '@/theme';

import { guideWays, type StepId } from '../guide';
import {
  APP_TRACKS,
  activeStep,
  CYCLE,
  cubicBezier,
  ease,
  PASS_LENGTH,
  type PassId,
  passAt,
  REST,
  STEP_RAMP,
  STEP_WINDOWS,
  STILL,
  sample,
  stepEmphasis,
  TOUCH,
  TOUCHES,
  TRACKS,
  type TrackName,
  touchAt,
  trackAt,
} from '../loop';
import { FRAME, TARGET_RECTS, TARGETS, type TargetId } from '../scene';

const PASSES: readonly PassId[] = ['share', 'copy'];
const START: Readonly<Record<PassId, number>> = { share: 0, copy: PASS_LENGTH.share };
const TRACK_NAMES = Object.keys(TRACKS.share) as TrackName[];
const ALL_STEPS: readonly StepId[] = ['share.1', 'share.2', 'share.3', 'copy.1', 'copy.2', 'copy.3', 'type.1', 'type.2'];

/** Clock times across one whole cycle, every `step` ms. */
const times = (step = 10) => Array.from({ length: Math.ceil(CYCLE / step) }, (_, index) => index * step);
const at = (pass: PassId, local: number) => START[pass] + local;

describe('the cycle', () => {
  it('is the share pass, then the copy pass, each 6 to 8 s', () => {
    expect(CYCLE).toBe(PASS_LENGTH.share + PASS_LENGTH.copy);
    for (const pass of PASSES) {
      expect(PASS_LENGTH[pass]).toBeGreaterThanOrEqual(6000);
      expect(PASS_LENGTH[pass]).toBeLessThanOrEqual(8000);
    }
  });

  it('maps clock times to passes, wrapping at the end of the cycle', () => {
    expect(passAt(0)).toEqual({ pass: 'share', local: 0 });
    expect(passAt(PASS_LENGTH.share - 1)).toEqual({ pass: 'share', local: PASS_LENGTH.share - 1 });
    expect(passAt(PASS_LENGTH.share)).toEqual({ pass: 'copy', local: 0 });
    expect(passAt(CYCLE - 1)).toEqual({ pass: 'copy', local: PASS_LENGTH.copy - 1 });
    expect(passAt(CYCLE)).toEqual({ pass: 'share', local: 0 });
    expect(passAt(CYCLE + 2500)).toEqual({ pass: 'share', local: 2500 });
  });

  it('rests at least 1 s on the finished save before X Video fades out', () => {
    for (const pass of PASSES) {
      expect(REST[pass].to - REST[pass].from).toBeGreaterThanOrEqual(1000);
      expect(sample(TRACKS[pass].check, REST[pass].from)).toBe(1);
      expect(sample(TRACKS[pass].app, REST[pass].to)).toBe(1);
    }
  });
});

describe('tracks', () => {
  it('start at 0 ms, keep their keys in order and inside the pass, and stay in range', () => {
    for (const pass of PASSES) {
      for (const name of TRACK_NAMES) {
        const track = TRACKS[pass][name];
        expect(track[0][0], `${pass} ${name}`).toBe(0);
        for (let i = 1; i < track.length; i++) expect(track[i][0], `${pass} ${name}`).toBeGreaterThanOrEqual(track[i - 1][0]);
        expect(track[track.length - 1][0], `${pass} ${name}`).toBeLessThanOrEqual(PASS_LENGTH[pass]);
        for (const [, value] of track) {
          expect(value).toBeGreaterThanOrEqual(0);
          // Only the check overshoots, to 1.08, as it pops in.
          expect(value).toBeLessThanOrEqual(name === 'check' ? 1.08 : 1);
        }
      }
    }
  });

  it('jump only while their scene is hidden: X’s under X Video, X Video’s while it is faded out', () => {
    for (const pass of PASSES) {
      for (const name of TRACK_NAMES) {
        const track = TRACKS[pass][name];
        for (let i = 1; i < track.length; i++) {
          if (track[i][0] !== track[i - 1][0] || track[i][1] === track[i - 1][1]) continue;
          const coveredBy = sample(TRACKS[pass].app, track[i][0]);
          expect(coveredBy, `${pass} ${name} at ${track[i][0]}`).toBe(APP_TRACKS.includes(name) ? 0 : 1);
        }
      }
    }
  });

  it('meet seamlessly where one pass ends and the next starts', () => {
    for (const [from, to] of [
      ['share', 'copy'],
      ['copy', 'share'],
    ] as const) {
      // X Video is faded out at the seam, so only X's scene and the touch can show.
      expect(sample(TRACKS[from].app, PASS_LENGTH[from])).toBe(0);
      expect(sample(TRACKS[to].app, 0)).toBe(0);
      for (const name of TRACK_NAMES.filter((track) => !APP_TRACKS.includes(track))) {
        expect(sample(TRACKS[to][name], 0), `${from} → ${to}: ${name}`).toBe(sample(TRACKS[from][name], PASS_LENGTH[from]));
      }
    }
    for (const t of [0, PASS_LENGTH.share - 1, PASS_LENGTH.share, CYCLE - 1]) expect(touchAt(t).opacity).toBe(0);
  });

  it('keeps X Video’s scene in its pass’s start state before it fades in', () => {
    for (const pass of PASSES) {
      for (const name of APP_TRACKS) {
        const first = sample(TRACKS[pass][name], 0);
        for (let local = 0; local <= 2900; local += 10) expect(sample(TRACKS[pass][name], local), `${pass} ${name}`).toBe(first);
      }
    }
  });

  it('fills the charge without going back, and closes it to a disc only once it is full', () => {
    for (const pass of PASSES) {
      const track = TRACKS[pass];
      const seeded = track.fill.find(([, value]) => value === 0)?.[0] ?? 0;
      let previous = 0;
      for (let local = seeded; local <= PASS_LENGTH[pass]; local += 10) {
        const fill = sample(track.fill, local);
        expect(fill).toBeGreaterThanOrEqual(previous - 1e-9);
        previous = fill;
        if (sample(track.disc, local) > 0) expect(fill).toBe(1);
        if (sample(track.check, local) > 0) expect(sample(track.disc, local)).toBeGreaterThan(0);
      }
    }
  });

  it('turns the primary from Paste into Save in the copy pass, never showing both at full strength', () => {
    expect(trackAt('pasteLabel', at('copy', 3000))).toBe(1);
    expect(trackAt('saveLabel', at('copy', 3000))).toBe(0);
    expect(trackAt('pasteLabel', at('copy', 4000))).toBe(0);
    expect(trackAt('saveLabel', at('copy', 4000))).toBe(1);
    for (const t of times()) expect(trackAt('pasteLabel', t) + trackAt('saveLabel', t)).toBeLessThanOrEqual(1.25);
    // The shared post arrives with its link: Save from the start.
    expect(trackAt('saveLabel', at('share', 3000))).toBe(1);
    expect(trackAt('pasteLabel', at('share', 3000))).toBe(0);
  });
});

describe('touches', () => {
  const inside = (target: TargetId) => {
    const rect = TARGET_RECTS[target];
    const point = TARGETS[target];
    return point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
  };

  it('land inside their targets, and every target sits inside the frame', () => {
    for (const target of Object.keys(TARGETS) as TargetId[]) {
      expect(inside(target), target).toBe(true);
      const rect = TARGET_RECTS[target];
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.y).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.width).toBeLessThanOrEqual(FRAME.width);
      expect(rect.y + rect.height).toBeLessThanOrEqual(FRAME.height);
    }
  });

  it('press only what shows at that moment', () => {
    for (const pass of PASSES) {
      for (const touch of TOUCHES[pass]) {
        const t = at(pass, touch.at + TOUCH.in);
        const app = trackAt('app', t);
        const sheet = trackAt('sheet', t);
        if (touch.target === 'share') expect([app, sheet]).toEqual([0, 0]);
        else if (touch.target === 'primary') expect(app).toBe(1);
        else expect([app, sheet]).toEqual([0, 1]);
      }
    }
    expect(TOUCHES.share.map((touch) => touch.target)).toEqual(['share', 'tile', 'primary']);
    expect(TOUCHES.copy.map((touch) => touch.target)).toEqual(['share', 'copyRow', 'primary', 'primary']);
  });

  it('never overlap, and end inside their pass', () => {
    const length = TOUCH.in + TOUCH.hold + TOUCH.out;
    for (const pass of PASSES) {
      const touches = TOUCHES[pass];
      for (let i = 1; i < touches.length; i++) expect(touches[i].at).toBeGreaterThanOrEqual(touches[i - 1].at + length);
      expect(touches[touches.length - 1].at + length).toBeLessThanOrEqual(PASS_LENGTH[pass]);
    }
  });

  it('grow in, hold, then widen as they fade', () => {
    const start = at('share', TOUCHES.share[1].at);
    expect(touchAt(start - 1).opacity).toBe(0);
    expect(touchAt(start + TOUCH.in / 2).opacity).toBeGreaterThan(0);
    expect(touchAt(start + TOUCH.in + 10)).toEqual({ ...TARGETS.tile, opacity: 1, scale: 1 });
    const lifting = touchAt(start + TOUCH.in + TOUCH.hold + TOUCH.out / 2);
    expect(lifting.opacity).toBeLessThan(1);
    expect(lifting.scale).toBeGreaterThan(1);
  });

  it('come with the press of what they land on', () => {
    for (const [pass, track, target] of [
      ['share', 'shareHot', 'share'],
      ['share', 'tilePress', 'tile'],
      ['copy', 'rowPress', 'copyRow'],
      ['copy', 'press', 'primary'],
    ] as const) {
      for (const touch of TOUCHES[pass].filter((each) => each.target === target)) {
        expect(trackAt(track, at(pass, touch.at + TOUCH.in + 10)), `${pass} ${track}`).toBe(1);
      }
    }
  });
});

describe('steps', () => {
  it('are lit one after another through each pass, in the guide’s order', () => {
    expect(STEP_WINDOWS.share.map((span) => span.id)).toEqual(['share.1', 'share.2', 'share.3']);
    expect(STEP_WINDOWS.copy.map((span) => span.id)).toEqual(['copy.1', 'copy.2', 'copy.3']);
    for (const pass of PASSES) {
      const spans = STEP_WINDOWS[pass];
      expect(spans[0].from).toBe(0);
      for (let i = 1; i < spans.length; i++) expect(spans[i].from).toBe(spans[i - 1].to);
      for (const span of spans) expect(span.to).toBeGreaterThan(span.from);
      expect(spans[spans.length - 1].to + STEP_RAMP).toBeLessThanOrEqual(PASS_LENGTH[pass]);
    }
  });

  it('name steps the guide has, on both platforms', () => {
    for (const side of ['ios', 'android'] as const) {
      const ids = guideWays(side).flatMap((way) => way.steps.map((step) => step.id));
      expect(ids).toEqual(ALL_STEPS);
      for (const pass of PASSES) for (const span of STEP_WINDOWS[pass]) expect(ids).toContain(span.id);
    }
  });

  it('light the step the picture shows', () => {
    expect(activeStep(at('share', 700))).toBe('share.1');
    expect(activeStep(at('share', 2100))).toBe('share.2');
    expect(activeStep(at('share', 3200))).toBe('share.3');
    expect(activeStep(at('copy', 2100))).toBe('copy.1');
    expect(activeStep(at('copy', 3200))).toBe('copy.2');
    expect(activeStep(at('copy', 4300))).toBe('copy.3');
    expect(activeStep(at('share', PASS_LENGTH.share - 1))).toBeNull();
  });

  it('cross-fade, so the list is never lit more than once over', () => {
    for (const t of times()) {
      let sum = 0;
      for (const id of ALL_STEPS) {
        const value = stepEmphasis(id, t);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
        sum += value;
      }
      expect(sum).toBeLessThanOrEqual(1 + 1e-9);
      const active = activeStep(t);
      const { local } = passAt(t);
      const span = active ? STEP_WINDOWS[passAt(t).pass].find((each) => each.id === active) : undefined;
      if (span && local >= span.from + STEP_RAMP) expect(stepEmphasis(span.id, t)).toBe(1);
    }
    // Way 3 has no pass: it is never lit.
    for (const t of times(50)) expect(stepEmphasis('type.1', t) + stepEmphasis('type.2', t)).toBe(0);
  });
});

describe('the Reduce Motion still frame', () => {
  it('shows the share menu up with X Video picked, no touch, and step 2 of way 1 lit', () => {
    expect(passAt(STILL).pass).toBe('share');
    expect(trackAt('app', STILL)).toBe(0);
    expect(trackAt('sheet', STILL)).toBe(1);
    expect(trackAt('scrim', STILL)).toBe(1);
    expect(trackAt('tileRing', STILL)).toBe(1);
    expect(trackAt('tilePress', STILL)).toBe(0);
    expect(touchAt(STILL).opacity).toBe(0);
    expect(activeStep(STILL)).toBe('share.2');
    expect(stepEmphasis('share.2', STILL)).toBe(1);
  });
});

describe('easing', () => {
  it('follows the motion tokens from 0 to 1 without going back', () => {
    for (const curve of ['linear', 'standard', 'enter', 'exit', 'inOut'] as const) {
      expect(ease(curve, 0)).toBe(0);
      expect(ease(curve, 1)).toBe(1);
      let previous = 0;
      for (let x = 0; x <= 1; x += 0.01) {
        const y = ease(curve, x);
        expect(y).toBeGreaterThanOrEqual(previous - 1e-6);
        previous = y;
      }
    }
    expect(ease('linear', 0.3)).toBeCloseTo(0.3, 10);
  });

  it('solves a cubic bezier: symmetric curves pass through the middle, and points on the curve come back', () => {
    const [x1, y1, x2, y2] = motion.ease.inOut;
    expect(cubicBezier(x1, y1, x2, y2, 0.5)).toBeCloseTo(0.5, 5);
    // The point at parameter s = 0.25 on ease.standard.
    const [a, b, c, d] = motion.ease.standard;
    const s = 0.25;
    const bx = 3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s ** 2 * c + s ** 3;
    const by = 3 * (1 - s) ** 2 * s * b + 3 * (1 - s) * s ** 2 * d + s ** 3;
    expect(cubicBezier(a, b, c, d, bx)).toBeCloseTo(by, 5);
  });

  it('samples tracks along their keys, with two keys at one time making a jump', () => {
    const track = [
      [0, 0],
      [100, 1],
      [200, 1],
      [200, 0],
    ] as const;
    expect(sample(track, -5)).toBe(0);
    expect(sample(track, 50)).toBeCloseTo(0.5, 10);
    expect(sample(track, 199)).toBe(1);
    expect(sample(track, 200)).toBe(0);
    expect(sample(track, 900)).toBe(0);
  });
});
