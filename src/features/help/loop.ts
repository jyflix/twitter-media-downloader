/**
 * The illustration's loop (docs/DESIGN.md 6.28.1). One clock, in ms, runs from 0 to `CYCLE` and starts over. A
 * cycle is two passes, each a calm 7–8 s ending in a rest on the finished save:
 *
 * - `share` (way 1): Share is tapped on X's post, X's share menu slides up, X Video's tile is picked, X Video opens
 *   with the post, Save is tapped and the charge fills to a check.
 * - `copy` (way 2): Share is tapped, Copy link is picked, X Video opens, Paste is tapped and the link and post
 *   arrive, Save is tapped and the charge fills to a check.
 *
 * Everything the illustration draws is a keyframe track sampled at the clock, and the list's highlight is a time
 * window per step, so the picture and the step it shows can't drift apart. X Video's scene is opaque and sits above
 * X's, so X's scene resets underneath it. Plain TypeScript: what a frame reads is a worklet.
 */
import { motion } from '@/theme';

import type { StepId } from './guide';
import { type Point, TARGETS, type TargetId } from './scene';

export type PassId = 'share' | 'copy';

/** The passes' lengths, in ms. */
export const PASS_LENGTH: Readonly<Record<PassId, number>> = { share: 7200, copy: 8000 };

export const CYCLE = PASS_LENGTH.share + PASS_LENGTH.copy;

/** Reduce Motion's still frame (4.5): the share menu up with X Video's tile picked, while step 2 of way 1 is lit. */
export const STILL = 2000;

/** A step's highlight fades in over this after its window opens, and out over this after it closes. */
export const STEP_RAMP = 200;

/** A touch: in, held, then lifted as a widening ripple. */
export const TOUCH = { in: 140, hold: 120, out: 300 } as const;
const TOUCH_LENGTH = TOUCH.in + TOUCH.hold + TOUCH.out;

export type Curve = 'linear' | 'standard' | 'enter' | 'exit' | 'inOut';

/** A keyframe: the track's value at `time` (ms into the pass), reached from the previous key along `curve`. Two keys at one time make a jump. */
export type Key = readonly [time: number, value: number, curve?: Curve];
export type Track = readonly Key[];

export type TrackName =
  // X Video's scene, which covers X's.
  | 'app'
  // X's scene: the press on Share, the scrim, the share menu.
  | 'shareHot'
  | 'scrim'
  | 'sheet'
  // The picked app tile: its ring, its press, and its growth as X Video opens.
  | 'tileRing'
  | 'tilePress'
  | 'launch'
  // The Copy link row: its ring, its press, and its link glyph turning into a check.
  | 'rowRing'
  | 'rowPress'
  | 'copied'
  // X Video's scene: the primary's press, the link field filling, the post arriving and the primary's two labels.
  | 'press'
  | 'input'
  | 'card'
  | 'pasteLabel'
  | 'saveLabel'
  // The charge: the fill (1 = full width), the pill closing to a disc, the check and its ring.
  | 'fill'
  | 'disc'
  | 'check'
  | 'ring';

/** The tracks whose parts are in X Video's scene; every other track is in X's. */
export const APP_TRACKS: readonly TrackName[] = ['press', 'input', 'card', 'pasteLabel', 'saveLabel', 'fill', 'disc', 'check', 'ring'];

/** The beats both passes share: X's part, then X Video's opening. */
export const BEAT = {
  shareTouch: 500,
  /** The share menu starts up, and settles. */
  rise: 1000,
  risen: 1360,
  /** The picked item's ring draws in. */
  pick: 1500,
  picked: 1720,
  pickTouch: 2100,
  /** X Video fades in over X. */
  open: 2600,
  opened: 2900,
  /** X's scene, covered now, snaps back to its start. */
  reset: 3000,
  /** The first touch in X Video. */
  appTouch: 3200,
} as const;

/** The second Save touch of the copy pass, after Paste. */
const COPY_SAVE_TOUCH = 4300;

/** A touch's press on what it lands on: down with the finger, up as it lifts. */
function pressAt(at: number): Key[] {
  return [
    [at, 0],
    [at + motion.dur.press, 1, 'standard'],
    [at + TOUCH.in + TOUCH.hold, 1],
    [at + TOUCH.in + TOUCH.hold + motion.dur.fast, 0, 'standard'],
  ];
}

/** A highlight that comes on with a touch and fades with its ripple. */
function glowAt(at: number): Key[] {
  return [
    [at, 0],
    [at + TOUCH.in, 1, 'standard'],
    [at + TOUCH.in + TOUCH.hold, 1],
    [at + TOUCH_LENGTH, 0, 'standard'],
  ];
}

/** Something that draws in at `from` over `duration`, holds, and snaps back to 0 at `reset` while covered. */
function onUntilReset(from: number, duration: number, curve: Curve, reset: number = BEAT.reset): Key[] {
  return [
    [0, 0],
    [from, 0],
    [from + duration, 1, curve],
    [reset, 1],
    [reset, 0],
  ];
}

interface Charge {
  /** The finger lifts off Save. */
  readonly lift: number;
  readonly fill: Track;
  readonly disc: Track;
  readonly check: Track;
  readonly ring: Track;
  /** The check has settled: the rest starts. */
  readonly settled: number;
}

/**
 * The charge after a Save touch at `at`, like the Dock's (4.3) but shorter: the face closes to a seed as the finger
 * lifts, fills in 1.24 s, closes to a disc, and the check pops in with its ring.
 */
function chargeFrom(at: number): Charge {
  const lift = at + TOUCH.in + TOUCH.hold;
  const seeded = lift + motion.dur.fast;
  const full = seeded + 1240;
  return {
    lift,
    fill: [
      [0, 1],
      [lift, 1],
      [seeded, 0, 'exit'],
      [full, 1, 'inOut'],
    ],
    disc: [
      [0, 0],
      [full, 0],
      [full + motion.dur.base + 20, 1, 'standard'],
    ],
    check: [
      [0, 0],
      [full + 100, 0],
      [full + 300, 1.08, 'enter'],
      [full + 460, 1, 'standard'],
    ],
    ring: [
      [0, 0],
      [full + 200, 0],
      [full + 800, 1, 'standard'],
    ],
    settled: full + 460,
  };
}

const SHARE_SAVE = chargeFrom(BEAT.appTouch);
const COPY_SAVE = chargeFrom(COPY_SAVE_TOUCH);

/** X Video fades out over X's reset scene at the end of each pass. */
const SHARE_CLOSE = 6700;
const COPY_CLOSE = 7500;

/** X's part, the same in both passes. */
const X_PART = {
  shareHot: [[0, 0], ...glowAt(BEAT.shareTouch)],
  scrim: onUntilReset(BEAT.rise, BEAT.risen - BEAT.rise, 'standard'),
  sheet: onUntilReset(BEAT.rise, BEAT.risen - BEAT.rise, 'enter'),
} as const;

const appFade = (close: number): Key[] => [
  [0, 0],
  [BEAT.open, 0],
  [BEAT.opened, 1, 'inOut'],
  [close, 1],
  [close + motion.dur.slow - 20, 0, 'inOut'],
];

const PASTE_LIFT = BEAT.appTouch + TOUCH.in + TOUCH.hold;

export const TRACKS: Readonly<Record<PassId, Readonly<Record<TrackName, Track>>>> = {
  share: {
    app: appFade(SHARE_CLOSE),
    ...X_PART,
    tileRing: onUntilReset(BEAT.pick, BEAT.picked - BEAT.pick, 'standard'),
    tilePress: [[0, 0], ...pressAt(BEAT.pickTouch)],
    launch: onUntilReset(BEAT.open, BEAT.opened - BEAT.open, 'standard'),
    rowRing: [[0, 0]],
    rowPress: [[0, 0]],
    copied: [[0, 0]],
    // The shared link arrives with the post: Save shows from the start.
    press: [[0, 0], ...pressAt(BEAT.appTouch)],
    input: [[0, 1]],
    card: [[0, 1]],
    pasteLabel: [[0, 0]],
    saveLabel: [
      [0, 1],
      [SHARE_SAVE.lift, 1],
      [SHARE_SAVE.lift + motion.dur.micro, 0, 'standard'],
    ],
    fill: SHARE_SAVE.fill,
    disc: SHARE_SAVE.disc,
    check: SHARE_SAVE.check,
    ring: SHARE_SAVE.ring,
  },
  copy: {
    app: appFade(COPY_CLOSE),
    ...X_PART,
    tileRing: [[0, 0]],
    tilePress: [[0, 0]],
    launch: [[0, 0]],
    rowRing: onUntilReset(BEAT.pick, BEAT.picked - BEAT.pick, 'standard'),
    rowPress: [[0, 0], ...pressAt(BEAT.pickTouch)],
    copied: onUntilReset(BEAT.pickTouch + TOUCH.in, motion.dur.fast, 'standard'),
    // X Video opens empty: Paste, then the link and the post arrive and the primary turns into Save.
    press: [[0, 0], ...pressAt(BEAT.appTouch), ...pressAt(COPY_SAVE_TOUCH)],
    input: [
      [0, 0],
      [PASTE_LIFT, 0],
      [PASTE_LIFT + 240, 1, 'standard'],
    ],
    card: [
      [0, 0],
      [PASTE_LIFT + 40, 0],
      [PASTE_LIFT + 360, 1, 'enter'],
    ],
    pasteLabel: [
      [0, 1],
      [PASTE_LIFT + 100, 1],
      [PASTE_LIFT + 260, 0, 'standard'],
    ],
    saveLabel: [
      [0, 0],
      [PASTE_LIFT + 180, 0],
      [PASTE_LIFT + 360, 1, 'standard'],
      [COPY_SAVE.lift, 1],
      [COPY_SAVE.lift + motion.dur.micro, 0, 'standard'],
    ],
    fill: COPY_SAVE.fill,
    disc: COPY_SAVE.disc,
    check: COPY_SAVE.check,
    ring: COPY_SAVE.ring,
  },
};

/** The touches of each pass, in order. */
export const TOUCHES: Readonly<Record<PassId, readonly { readonly at: number; readonly target: TargetId }[]>> = {
  share: [
    { at: BEAT.shareTouch, target: 'share' },
    { at: BEAT.pickTouch, target: 'tile' },
    { at: BEAT.appTouch, target: 'primary' },
  ],
  copy: [
    { at: BEAT.shareTouch, target: 'share' },
    { at: BEAT.pickTouch, target: 'copyRow' },
    { at: BEAT.appTouch, target: 'primary' },
    { at: COPY_SAVE_TOUCH, target: 'primary' },
  ],
};

/** When each step of the list is the one the illustration shows: from `from` until `to`, in ms into its pass. */
export const STEP_WINDOWS: Readonly<Record<PassId, readonly { readonly id: StepId; readonly from: number; readonly to: number }[]>> = {
  share: [
    { id: 'share.1', from: 0, to: BEAT.rise },
    { id: 'share.2', from: BEAT.rise, to: BEAT.open },
    { id: 'share.3', from: BEAT.open, to: SHARE_CLOSE + motion.dur.slow - 20 },
  ],
  copy: [
    { id: 'copy.1', from: 0, to: BEAT.open },
    { id: 'copy.2', from: BEAT.open, to: COPY_SAVE_TOUCH - 300 },
    { id: 'copy.3', from: COPY_SAVE_TOUCH - 300, to: COPY_CLOSE + motion.dur.slow - 20 },
  ],
};

/** When the finished save starts resting in each pass, and when X Video starts fading out. */
export const REST: Readonly<Record<PassId, { readonly from: number; readonly to: number }>> = {
  share: { from: SHARE_SAVE.settled, to: SHARE_CLOSE },
  copy: { from: COPY_SAVE.settled, to: COPY_CLOSE },
};

const CURVES = {
  standard: motion.ease.standard,
  enter: motion.ease.enter,
  exit: motion.ease.exit,
  inOut: motion.ease.inOut,
} as const;

function clamp01(value: number): number {
  'worklet';
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

/** A cubic-bezier easing at progress `x`, solved by bisection: the curves' x is monotonic, so this always converges. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
  'worklet';
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let low = 0;
  let high = 1;
  let s = x;
  for (let i = 0; i < 24; i++) {
    s = (low + high) / 2;
    const u = 1 - s;
    const at = 3 * u * u * s * x1 + 3 * u * s * s * x2 + s * s * s;
    if (at < x) low = s;
    else high = s;
  }
  const u = 1 - s;
  return 3 * u * u * s * y1 + 3 * u * s * s * y2 + s * s * s;
}

/** A motion token's curve (4.2) at progress `x`. */
export function ease(curve: Curve, x: number): number {
  'worklet';
  if (curve === 'linear') return clamp01(x);
  const [x1, y1, x2, y2] = CURVES[curve];
  return cubicBezier(x1, y1, x2, y2, x);
}

/** A track's value `local` ms into its pass. */
export function sample(track: Track, local: number): number {
  'worklet';
  if (local < track[0][0]) return track[0][1];
  for (let i = 1; i < track.length; i++) {
    const next = track[i];
    if (local < next[0]) {
      const previous = track[i - 1];
      const progress = (local - previous[0]) / (next[0] - previous[0]);
      return previous[1] + (next[1] - previous[1]) * ease(next[2] ?? 'linear', progress);
    }
  }
  return track[track.length - 1][1];
}

/** The pass a clock time falls in, and how far into it. */
export function passAt(t: number): { pass: PassId; local: number } {
  'worklet';
  const time = ((t % CYCLE) + CYCLE) % CYCLE;
  return time < PASS_LENGTH.share ? { pass: 'share', local: time } : { pass: 'copy', local: time - PASS_LENGTH.share };
}

/** A track's value at clock time `t`. */
export function trackAt(name: TrackName, t: number): number {
  'worklet';
  const { pass, local } = passAt(t);
  return sample(TRACKS[pass][name], local);
}

/** How lit a step's row is at clock time `t`, 0 to 1. Neighbors cross-fade, so the list's light never sums past 1. */
export function stepEmphasis(id: StepId, t: number): number {
  'worklet';
  const { pass, local } = passAt(t);
  const windows = STEP_WINDOWS[pass];
  for (let i = 0; i < windows.length; i++) {
    const span = windows[i];
    if (span.id === id) {
      return Math.min(clamp01((local - span.from) / STEP_RAMP), clamp01((span.to + STEP_RAMP - local) / STEP_RAMP));
    }
  }
  return 0;
}

/** The step the illustration shows at clock time `t`, or null in the short gap at the end of a pass. */
export function activeStep(t: number): StepId | null {
  'worklet';
  const { pass, local } = passAt(t);
  const windows = STEP_WINDOWS[pass];
  for (let i = 0; i < windows.length; i++) {
    if (local >= windows[i].from && local < windows[i].to) return windows[i].id;
  }
  return null;
}

export interface TouchLook extends Point {
  readonly opacity: number;
  readonly scale: number;
}

/** The touch circle at clock time `t`: it grows in, holds, then widens and fades as the finger lifts. */
export function touchAt(t: number): TouchLook {
  'worklet';
  const { pass, local } = passAt(t);
  const touches = TOUCHES[pass];
  for (let i = 0; i < touches.length; i++) {
    const since = local - touches[i].at;
    if (since < 0 || since >= TOUCH_LENGTH) continue;
    const { x, y } = TARGETS[touches[i].target];
    if (since < TOUCH.in) {
      const p = ease('standard', since / TOUCH.in);
      return { x, y, opacity: p, scale: 0.7 + 0.3 * p };
    }
    if (since < TOUCH.in + TOUCH.hold) return { x, y, opacity: 1, scale: 1 };
    const p = ease('standard', (since - TOUCH.in - TOUCH.hold) / TOUCH.out);
    return { x, y, opacity: 1 - p, scale: 1 + 0.5 * p };
  }
  return { x: 0, y: 0, opacity: 0, scale: 1 };
}
