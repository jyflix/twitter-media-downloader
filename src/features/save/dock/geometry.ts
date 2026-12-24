/**
 * The SaveDock's geometry (docs/DESIGN.md 6.1): its width, the field, the action row's slots, how far it can be touched
 * over the keyboard, the primary's label fit, and the Charge's fill, sheen, done disc, check and ring. The Charge is
 * the Save button as its own progress bar; what it reads per frame is a worklet.
 */

/** The Dock box: the screen's hero, radius 40 (`radius.dock`). */
export const DOCK = {
  /** Never wider, centered on tablets and landscape. */
  maxWidth: 560,
  /** 12 pt from each window edge: `min(windowWidth − 24, 560)`. */
  screenInset: 12,
  /** The field (radius 24) sits concentric inside the card's 40. */
  padding: 16,
  gap: 8,
  /** The bottom margin in the Save screen's safe-area column, above the home indicator or navigation bar. */
  bottomGap: 12,
  /** The caption row while a hint shows. Without one it collapses, and the Dock reflows with `spring.smooth`. */
  captionRow: 18,
  /** The caption's text starts here, in line with the field's text. */
  captionInset: 20,
  captionIcon: 16,
  captionIconGap: 6,
} as const;

/** The SmartInput's box (6.2): 56 tall (it grows with the uncapped `body` text), concentric inside the Dock. */
export const FIELD = {
  height: 56,
  radius: 24,
  /** The text starts 20 in; the clear disc's 44 pt target ends 6 in. */
  paddingLeft: 20,
  paddingRight: 6,
} as const;

/** The action row (6.4): the 60 pt primary and the 56 pt side buttons, centered beside it. */
export const ACTION = {
  height: 60,
  side: 56,
  gap: 8,
  /** The primary's label: `title3` at 700 (25 pt lines, scaled up to 2.0) inside 20 pt side and 14 pt vertical padding. */
  label: { role: 'title3', weight: 700 },
  paddingX: 20,
  paddingY: 14,
  lineHeight: 25,
  maxScale: 2,
  icon: 22,
  iconGap: 8,
} as const;

/** From this font scale the side buttons move to a second row. */
export const SIDE_ROW_SCALE = 1.3;

/**
 * How far above its place the Dock can still be touched: more than any keyboard lifts it. On Android a multiple of 160
 * is a whole number of pixels at every density, so the reach doesn't move the Dock by even one.
 */
export const LIFT_REACH = 800;

/**
 * How the view that holds the Dock reaches up to where the keyboard lifts it (14.1). A touch is only looked for in
 * views it is inside of, and the keyboard moves the Dock out of the view that holds it.
 *
 * - **iOS** counts a view's hit slop as inside. The view itself stays where the Dock rests: VoiceOver goes by position.
 * - **Android** does so only for React Native's own touches. The text field gets its touches from Android, and TalkBack
 *   cuts the bounds of a control to those of the view around it. So there the view really is that tall, and its margin
 *   takes the room back.
 * - **Web**: nothing, since the Dock never leaves its place.
 */
export function liftReach(os: string): {
  readonly hitSlop?: { readonly top: number };
  readonly style?: { readonly paddingTop: number; readonly marginTop: number };
} {
  if (os === 'ios') return { hitSlop: { top: LIFT_REACH } };
  if (os === 'android') return { style: { paddingTop: LIFT_REACH, marginTop: -LIFT_REACH } };
  return {};
}

export function dockWidth(windowWidth: number): number {
  return Math.max(0, Math.min(windowWidth - 2 * DOCK.screenInset, DOCK.maxWidth));
}

/** What the notice, input, caption and action row get: 337 on the 393 pt reference phone. */
export function dockInnerWidth(windowWidth: number): number {
  return Math.max(0, dockWidth(windowWidth) - 2 * DOCK.padding);
}

export interface Slot {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ActionLayout {
  readonly primary: Slot;
  /** In the model's order: left to right. */
  readonly side: readonly Slot[];
  /** The row's height: the primary's, plus 64 with the side buttons on a second row. */
  readonly height: number;
}

/**
 * Where the primary and the side buttons sit. The primary takes what the side buttons leave: 337, 273 or 209 on the
 * reference phone; the 56 pt side buttons are centered on its 60. From font scale 1.3 the side buttons move to a second
 * row, right-aligned under the primary, and the row grows by 64. Everything is absolutely positioned, so the done morph
 * never reflows a sibling.
 */
export function actionLayout(
  innerWidth: number,
  sideCount: number,
  secondRow: boolean,
  primaryHeight: number = ACTION.height,
): ActionLayout {
  const count = Math.max(0, sideCount);
  const stride = ACTION.side + ACTION.gap;
  if (count === 0) return { primary: { x: 0, y: 0, width: innerWidth, height: primaryHeight }, side: [], height: primaryHeight };
  if (secondRow) {
    const y = primaryHeight + ACTION.gap;
    const side = Array.from({ length: count }, (_, index) => ({
      x: innerWidth - (count - index) * ACTION.side - (count - 1 - index) * ACTION.gap,
      y,
      width: ACTION.side,
      height: ACTION.side,
    }));
    return { primary: { x: 0, y: 0, width: innerWidth, height: primaryHeight }, side, height: y + ACTION.side };
  }
  const width = Math.max(ACTION.side, innerWidth - count * stride);
  const height = Math.max(primaryHeight, ACTION.side);
  const y = (height - ACTION.side) / 2;
  const side = Array.from({ length: count }, (_, index) => ({
    x: width + ACTION.gap + index * stride,
    y,
    width: ACTION.side,
    height: ACTION.side,
  }));
  return { primary: { x: 0, y: (height - primaryHeight) / 2, width, height: primaryHeight }, side, height };
}

/** One line of the primary's label at a font scale: 25 pt, scaled up to 2.0. */
export function labelLineHeight(fontScale: number): number {
  return ACTION.lineHeight * Math.min(Math.max(fontScale, 0), ACTION.maxScale);
}

/** The primary grows with its text: max(60, label height + 2 × 14) (3.2). */
export function primaryHeight(labelHeight: number): number {
  return Math.max(ACTION.height, Math.ceil(labelHeight + 2 * ACTION.paddingY));
}

/** The room the primary's label has beside its padding and its 22 pt icon. */
export function labelRoom(primaryWidth: number, hasIcon: boolean): number {
  return Math.max(0, primaryWidth - 2 * ACTION.paddingX - (hasIcon ? ACTION.icon + ACTION.iconGap : 0));
}

/**
 * Room a label on one line gets beyond its measured width. Left to its own width, React Native on Android can lay out a
 * text in a box a fraction of a pixel too narrow for it, and breaks the line: "Paste" over "link".
 */
export const LABEL_SLACK = 2;

export type LabelFit = { readonly text: 'label' | 'shortLabel'; readonly wraps: boolean };

/**
 * How the primary's label fits (10.3): it never truncates. The whole label when it fits; else without " · {size}"
 * (the spoken label keeps it); else the shorter one wraps to two lines and the button grows.
 */
export function labelFit(room: number, labelWidth: number, shortLabelWidth?: number): LabelFit {
  const fits = (width: number) => width + LABEL_SLACK <= room;
  if (fits(labelWidth)) return { text: 'label', wraps: false };
  if (shortLabelWidth === undefined) return { text: 'label', wraps: true };
  return { text: 'shortLabel', wraps: !fits(shortLabelWidth) };
}

// --- The Charge (6.15) ---------------------------------------------------------------------------

export const CHARGE = {
  /** The fill never gets narrower than its seed, so its leading edge is always a full semicircle; the done disc. */
  seed: ACTION.height,
  radius: ACTION.height / 2,
  /** The labels' inset from the capsule's ends. */
  labelInset: 20,
  /** The least room between the left and the right label; with less, the right one steps aside. */
  labelGap: 12,
  /** The sheen band, slanted 14° with its top edge leading. */
  sheenBand: 72,
  sheenSkew: 14,
} as const;

function clamp01(p: number): number {
  'worklet';
  if (!Number.isFinite(p) || p <= 0) return 0;
  return Math.min(p, 1);
}

/** The fill's visible width at progress `p` (0–1) of a capsule `width` wide: never less than the seed. */
export function fillWidth(p: number, width: number): number {
  'worklet';
  return Math.min(Math.max(width, CHARGE.seed), Math.max(CHARGE.seed, clamp01(p) * width));
}

/** The fill clip's translateX; the inverted labels move by the opposite to stay on the base labels. */
export function fillOffset(p: number, width: number): number {
  'worklet';
  return -(Math.max(width, CHARGE.seed) - fillWidth(p, width));
}

/** How far a slanted band's corners reach past its box: half its height × tan 14°, about 7.5 pt at 60. */
export function sheenOverhang(height: number): number {
  'worklet';
  return (height / 2) * Math.tan((CHARGE.sheenSkew * Math.PI) / 180);
}

/**
 * The band's left edge in capsule coordinates at eased pass position `t` (0–1): from wholly left of the capsule to
 * wholly past the fill's edge `fill`, so a pass always crosses the whole fill and the clip hides the rest.
 */
export function sheenX(t: number, fill: number, height: number): number {
  'worklet';
  const overhang = sheenOverhang(height);
  const from = -(CHARGE.sheenBand + overhang);
  const to = fill + overhang;
  return from + (to - from) * clamp01(t);
}

/**
 * The primary's frame through the done morph: the capsule as it was when the save finished collapses to the 60 pt disc
 * around its center as `disc` runs 0 → 1, then the disc expands to the done primary's frame as `expand` does. Both
 * springs are clamped (0–1), so the frame never reaches past the capsule it starts from or the frame it ends on.
 */
export function morphFrame(
  capsuleX: number,
  capsuleWidth: number,
  targetX: number,
  targetWidth: number,
  disc: number,
  expand: number,
): { x: number; width: number } {
  'worklet';
  const discX = capsuleX + (capsuleWidth - CHARGE.seed) / 2;
  const x = capsuleX + (discX - capsuleX) * disc;
  const width = capsuleWidth + (CHARGE.seed - capsuleWidth) * disc;
  return { x: x + (targetX - x) * expand, width: width + (targetWidth - width) * expand };
}

/** The done check: lucide's `check` in a 24 pt box, stroke 3, round caps, drawn with its dash offset. */
export const CHECK = {
  size: 24,
  stroke: 3,
  points: [
    [20, 6],
    [9, 17],
    [4, 12],
  ],
} as const;

export function checkPath(): { d: string; length: number } {
  const [first, ...rest] = CHECK.points;
  const d = `M${first[0]} ${first[1]}${rest.map(([x, y]) => `L${x} ${y}`).join('')}`;
  let length = 0;
  for (let index = 1; index < CHECK.points.length; index++) {
    const [x0, y0] = CHECK.points[index - 1];
    const [x1, y1] = CHECK.points[index];
    length += Math.hypot(x1 - x0, y1 - y0);
  }
  return { d, length };
}

/** The ring that leaves the disc as it pops: it grows and fades out. */
export const RING = { from: CHARGE.radius, to: 48, stroke: 2, opacity: 0.6 } as const;

/** The ring's canvas, with room for the stroke. */
export function ringCanvas(): number {
  return 2 * (RING.to + RING.stroke);
}
