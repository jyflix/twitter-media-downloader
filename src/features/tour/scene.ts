/**
 * The pictures of the tour (docs/DESIGN.md 7.10): where things are in them, and when they move.
 *
 * One clock runs a picture, from 0 to its `end`, and everything in it is drawn from where the clock is. So a picture can
 * be shown at any moment. Its last moment is the one it rests on, and has to explain the step by itself.
 */

/** A stretch of a scene, in ms from its start. */
export type Span = readonly [from: number, to: number];

/** What happens in a scene, in this order: a number is a tap, a span is something that moves. `end` is the last moment. */
type Timeline = Readonly<Record<string, number | Span>> & { readonly end: number };

/** Every scene starts with a tap, at this moment: by then the eye has followed the step in. */
const FIRST_TAP = 750;
/** How long the ring of a tap grows and fades. */
export const TAP_MS = 620;

/**
 * The stage every picture is drawn on, in pt. It's as large as a picture ever gets, and scaled down as a whole to the room
 * there is, because phones blur a view that is scaled up.
 */
export const STAGE = { width: 480, height: 480 } as const;
/** How much larger things are on the stage than in the app. */
export const ENLARGED = 1.5;
/** The sheet, the Dock and the saved row, the widest things in the pictures. */
const WIDEST = 468;

/** The post on top, the same in every picture, and the middle of the Share button under it. */
export const POST = { left: 48, top: 0, width: 384, height: 300 } as const;
export const SHARE_BUTTON = { x: 396, y: 258 } as const;

/** 1. A tap on Share under the post, the phone's sheet comes up, a tap on X Downloader. */
export const SHARE = {
  tapShare: FIRST_TAP,
  sheet: [1000, 1450],
  tapApp: 1950,
  end: 2600,
} as const satisfies Timeline;

/** On an iPhone, X's own menu comes up first, and Share via in it leads to the phone's sheet. */
export const SHARE_IOS = {
  tapShare: FIRST_TAP,
  sheet: [1000, 1450],
  tapVia: 1850,
  menuGoes: [2050, 2170],
  appsCome: [2170, 2420],
  tapApp: 2900,
  end: 3550,
} as const satisfies Timeline;

/** The sheet, and the middle of the first of its four places. The others stand `pitch` apart. */
export const SHEET = {
  box: { left: 6, top: 291, width: 468, height: 189 },
  place: { x: 75, y: 78, size: 81, pitch: 106 },
} as const;

/** 2. Share leads to Copy link, which turns into the link. A tap on Paste brings that into the field of the Dock. */
export const PASTE = {
  tapShare: FIRST_TAP,
  rise: [900, 1150],
  tapCopy: 1600,
  copied: [1750, 1970],
  tapPaste: 2450,
  fly: [2650, 3150],
  land: [3150, 3310],
  end: 3350,
} as const satisfies Timeline;

/** In the place of the sheet, and as large. */
export const DOCK_BOX = SHEET.box;
export const DOCK_FIELD = { left: 18, top: 18, width: 432, height: 66 } as const;
export const DOCK_BUTTON = { left: 18, top: 99, width: 432, height: 72 } as const;
/** The chip that carries the link. Before it does, it says Copy link, and is only as wide as that. */
export const CHIP = { width: 324, height: 54, copyWidth: 162 } as const;

/** 3. Save gets the tap and fills up as the Charge does. The full button shrinks to the check that ends the saved row. */
export const SAVE = {
  tapSave: FIRST_TAP,
  empty: [800, 980],
  fill: [1020, 1800],
  shrink: [1800, 2260],
  check: [2180, 2440],
  end: 2500,
} as const satisfies Timeline;

export const SAVE_BUTTON = { left: 30, top: 351, width: 420, height: 78 } as const;
export const SAVED_ROW = { left: 6, top: 324, width: 468, height: 132, radius: 39 } as const;
/** The disc with the check, in the row. */
export const DONE = { size: 66, right: 21 } as const;

/** How much of a span has passed at `now`: 0 before it, 1 after it. */
export function during(now: number, [from, to]: Span): number {
  'worklet';
  return Math.min(1, Math.max(0, (now - from) / (to - from)));
}

/** `amount` of the way from `a` to `b`. */
export function between(a: number, b: number, amount: number): number {
  'worklet';
  return a + (b - a) * amount;
}

/** Smaller than this, a picture says nothing anymore. */
const MIN_SCALE = 1 / 3;

/**
 * How large a picture is drawn in the room the text leaves, as a scale of the stage: as wide as the button under it, if the
 * height allows. 0 where it would be too small.
 */
export function pictureScale(room: number, buttonWidth: number): number {
  const scale = Math.min(1, buttonWidth / WIDEST, room / STAGE.height);
  return scale < MIN_SCALE ? 0 : scale;
}
