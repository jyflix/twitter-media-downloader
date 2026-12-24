/**
 * The Dock's moving border (docs/DESIGN.md 6.1, "Look and moving border"): a light that runs along the card's rounded
 * outline, over a calm hairline, while the Dock offers Paste link or Save. These are its rules: the outline's geometry,
 * the light's dash pattern, its lap clock (a worklet), when it runs and what it paints with. DockBorder
 * (../components/dock-border.tsx) only draws them.
 *
 * - **Outline.** The card's rounded rect inset by half the stroke, its corners concentric with the card's, so the
 *   stroke lies just inside the edge and follows its lines exactly. The path starts at the top-left corner's end and
 *   runs clockwise, the same on every platform.
 * - **Light.** A beam of stacked dashes, each one dash per perimeter. Their fronts sit together at the head and their
 *   tails reach back further the fainter they are, so the light brightens toward its head and fades behind it, a
 *   comet. Each dash's offset follows the head; one lap is exactly one perimeter, so the loop has no seam.
 * - **When.** Only while the Dock offers Paste link (or the iOS Paste control) or Save, ready to tap, with no Dock
 *   moment of its own under way, the app in front and the Save screen focused, and only for three laps each time.
 *   Reduce Motion: a still accent outline instead. Otherwise the hairline rests alone.
 */
import type { ColorTokens, FixedTokens, Scheme } from '@/theme';
import { mixColor, withAlpha } from '@/ui/color';

import type { DockPrimary } from '../dock-model';

export const BORDER = {
  /** The light's stroke. */
  stroke: 2,
  /** The calm hairline under it. */
  hairline: 1,
  /** Reduce Motion's still accent outline. */
  still: 1.5,
  /** One lap of the outline, at a constant speed. */
  lapMs: 3600,
  /** Then the light rests: on Android each frame redraws the whole outline, which would keep an idle phone busy. */
  laps: 3,
  /** The light fades in when it starts, and out when it stops; it keeps its place on the lap. */
  fadeIn: 360,
  fadeOut: 160,
  /** While the card's size changes, the light steps out at once (90) and comes back once the reflow has settled. */
  stepOut: 90,
  settleMs: 450,
  /** The clock never moves further than this in one frame, so a hitch or a resume never makes the light jump. */
  maxStepMs: 48,
} as const;

/** One dash of the beam: from `tail` behind the head up to the head, in fractions of the perimeter. */
export interface BeamDash {
  readonly tail: number;
  readonly opacity: number;
  /** Where it sits in the tail, 0 (faintest) to 1 (next to the core): how far the light scheme tints it. */
  readonly tone: number;
  /** The bright head: the core color, opaque, with round caps. */
  readonly core: boolean;
}

/**
 * The beam, faintest first: seven tail dashes and a bright core 3.5% of the outline long. Where they overlap their
 * alphas compound, so the tail rises in seven even steps of about 0.115, from nothing 29% behind the head to 0.81 at
 * the core, along an ease-in ramp (`0.95 × (1 − d / 0.34)^1.5`): a smooth comet, not a striped one.
 */
export const BEAM: readonly BeamDash[] = [
  { tail: 0.287, opacity: 0.115, tone: 0, core: false },
  { tail: 0.231, opacity: 0.13, tone: 1 / 6, core: false },
  { tail: 0.186, opacity: 0.15, tone: 2 / 6, core: false },
  { tail: 0.148, opacity: 0.176, tone: 3 / 6, core: false },
  { tail: 0.113, opacity: 0.214, tone: 4 / 6, core: false },
  { tail: 0.08, opacity: 0.272, tone: 5 / 6, core: false },
  { tail: 0.05, opacity: 0.374, tone: 1, core: false },
  { tail: 0.035, opacity: 1, tone: 1, core: true },
];

/** How far the light scheme tints the tail toward the head's `accent.text`, so the comet reads on white. */
export const LIGHT_TINT = 0.6;

// --- The outline ---------------------------------------------------------------------------------

export interface Outline {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The corners' radius, concentric with the card's. */
  readonly radius: number;
  /** Its length: where one lap ends and every dash pattern repeats. */
  readonly perimeter: number;
}

/** A corner radius as SVG draws it: never more than half the shorter side, never negative. */
function cornerRadius(width: number, height: number, radius: number): number {
  return Math.max(0, Math.min(radius, width / 2, height / 2));
}

/** A rounded rect's perimeter: its four straight runs, and its four corners, one full circle. */
export function roundedRectPerimeter(width: number, height: number, radius: number): number {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  const r = cornerRadius(w, h, radius);
  return 2 * (w - 2 * r) + 2 * (h - 2 * r) + 2 * Math.PI * r;
}

/** Where a stroke runs inside a `width` × `height` card with corner `radius`: inset by half the stroke, concentric. */
export function outline(width: number, height: number, radius: number, stroke: number = BORDER.stroke): Outline {
  const inset = stroke / 2;
  const w = Math.max(0, width - stroke);
  const h = Math.max(0, height - stroke);
  const r = cornerRadius(w, h, radius - inset);
  return { x: inset, y: inset, width: w, height: h, radius: r, perimeter: roundedRectPerimeter(w, h, r) };
}

/** The outline as SVG path data: from the top-left corner's end, clockwise, closed. */
export function outlinePath({ x, y, width, height, radius: r }: Outline): string {
  const right = x + width;
  const bottom = y + height;
  const n = (value: number) => Math.round(value * 1000) / 1000;
  const arc = (toX: number, toY: number) => (r > 0 ? `A${n(r)} ${n(r)} 0 0 1 ${n(toX)} ${n(toY)}` : '');
  return [
    `M${n(x + r)} ${n(y)}`,
    `H${n(right - r)}`,
    arc(right, y + r),
    `V${n(bottom - r)}`,
    arc(right - r, bottom),
    `H${n(x + r)}`,
    arc(x, bottom - r),
    `V${n(y + r)}`,
    arc(x + r, y),
    'Z',
  ].join('');
}

// --- The light -----------------------------------------------------------------------------------

/** A dash's pattern on an outline this long: the dash, then the rest of the perimeter, so it repeats once a lap. */
export function dashArray(dash: BeamDash, perimeter: number): [number, number] {
  const p = Math.max(0, perimeter);
  const length = Math.min(p, Math.max(0, dash.tail * p));
  return [length, p - length];
}

/**
 * A dash's `strokeDashoffset` with the head `head` of the way round (0–1): the dash spans from `tail` behind it up
 * to it. Kept in [0, perimeter), so every platform reads it the same way.
 */
export function dashOffset(dash: BeamDash, head: number, perimeter: number): number {
  'worklet';
  if (!(perimeter > 0) || !Number.isFinite(head)) return 0;
  const offset = ((dash.tail - head) * perimeter) % perimeter;
  return offset < 0 ? offset + perimeter : offset;
}

/** The head one frame later: `elapsedMs` further round a lap of `lapMs`, never more than `BORDER.maxStepMs`. */
export function advanceLap(head: number, elapsedMs: number | null, lapMs: number = BORDER.lapMs): number {
  'worklet';
  const from = Number.isFinite(head) ? head : 0;
  if (elapsedMs === null || !(elapsedMs > 0) || !(lapMs > 0)) return from - Math.floor(from);
  const next = from + Math.min(elapsedMs, BORDER.maxStepMs) / lapMs;
  return next - Math.floor(next);
}

// --- When it runs --------------------------------------------------------------------------------

/** `running`: the light laps the outline. `still`: Reduce Motion's accent outline. `resting`: the hairline alone. */
export type BorderMode = 'running' | 'still' | 'resting';

export interface BorderScene {
  /** The Dock model's primary. */
  readonly primary: DockPrimary;
  /** A Dock moment draws its own primary for now: the done morph, or a cancel's or a transfer error's hold. */
  readonly moment: boolean;
  readonly motionReduced: boolean;
  /** The app is in the foreground and the Save screen in front, with no sheet over it. */
  readonly inFront: boolean;
}

/** The Dock offers Paste link (or the iOS Paste control) or Save, ready to tap. */
export function offersPasteOrSave(primary: DockPrimary): boolean {
  if (primary.kind === 'pasteControl') return true;
  if (primary.kind !== 'button' || primary.disabled || primary.loading) return false;
  return primary.action.type === 'pasteLink' || primary.action.type === 'save';
}

export function borderMode({ primary, moment, motionReduced, inFront }: BorderScene): BorderMode {
  if (moment || !offersPasteOrSave(primary)) return 'resting';
  if (motionReduced) return 'still';
  return inFront ? 'running' : 'resting';
}

// --- What it paints with -------------------------------------------------------------------------

export interface BorderLook {
  /** The calm hairline. Null with High Contrast, whose `line.border` outline the Dock surface draws (3.1.3). */
  readonly hairline: string | null;
  /** Reduce Motion's still outline. */
  readonly still: string;
  /** Each BEAM dash's color, in BEAM's order. */
  readonly beam: readonly string[];
}

/**
 * The brand's light in both schemes, the Volt of the mark. Light: a Volt tail deepening toward an `accent.text` head
 * (`LIGHT_TINT`), so the comet reads on white, over an Ink hairline at 8%; the still outline in `accent.text`. Dark:
 * a Volt tail with an `accent.spark` head, a neon line on the dark card, over a Volt hairline at 16%; the still
 * outline Volt at 70%.
 */
export function borderLook(
  scheme: Scheme,
  colors: Pick<ColorTokens, 'accent'>,
  fixed: Pick<FixedTokens, 'brand'>,
  highContrast: boolean,
): BorderLook {
  const { volt, ink } = fixed.brand;
  if (scheme === 'light') {
    const head = colors.accent.text;
    return {
      hairline: highContrast ? null : withAlpha(ink, 0.08),
      still: head,
      beam: BEAM.map((dash) => (dash.core ? head : mixColor(volt, head, LIGHT_TINT * dash.tone))),
    };
  }
  return {
    hairline: highContrast ? null : withAlpha(volt, 0.16),
    still: withAlpha(volt, 0.7),
    beam: BEAM.map((dash) => (dash.core ? colors.accent.spark : volt)),
  };
}
