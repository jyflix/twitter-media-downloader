/**
 * The steps of the tour (docs/DESIGN.md 7.10): what each one says on this platform, and which one a swipe leads to.
 * Pure rules, which ./use-steps.ts and components/tour.tsx use.
 */
import { copyFor, type Side } from '@/copy';

export interface TourStep {
  /** Its picture (components/picture.tsx). */
  readonly scene: 'share' | 'paste' | 'save';
  readonly title: string;
  readonly text: string;
  /** A small line below, for those who don't find X Downloader among the apps. */
  readonly hint?: string;
  /** All of it, as a screen reader reads it. */
  readonly label: string;
}

export function tourSteps(side: Side): readonly TourStep[] {
  const { t } = copyFor(side);
  const steps: Omit<TourStep, 'label'>[] = [
    { scene: 'share', title: t('tour.share.title'), text: t('tour.share.text'), hint: t('tour.share.hint') },
    { scene: 'paste', title: t('tour.paste.title'), text: t('tour.paste.text') },
    { scene: 'save', title: t('tour.save.title'), text: t('tour.save.text') },
  ];
  return steps.map((step, index) => {
    const text = step.hint ? `${step.text} ${step.hint}` : step.text;
    return { ...step, label: t('a11y.tour.step', { step: `${index + 1}`, total: `${steps.length}`, title: step.title, text }) };
  });
}

/**
 * A second tap this soon after the first belongs to it: Android and iOS wait about as long for a double tap. It isn't meant
 * for what the first one has brought up in the same place, the next step or the Dock.
 */
export const DOUBLE_TAP_MS = 350;

/** Up to this text size (iOS's second step above its normal one) each text takes two lines at most, on every iPhone. */
const TWO_LINES_SCALE = 1.2;
/** In iOS's two largest text sizes "In X Downloader," has no room in one line. */
const HUGE_SCALE = 3;

/**
 * The text as iOS should break it: at the space nearest to its middle, because iOS can't make lines equally long by itself.
 * In larger text it needs more lines, and ends each where the room does: also after "In" where it would otherwise have to
 * end one inside a word.
 */
export function balancedOnIos(text: string, fontScale: number): string {
  if (fontScale > HUGE_SCALE) return text.replace('In\u00a0', 'In ');
  if (fontScale > TWO_LINES_SCALE) return text;
  const offCenter = (at: number) => Math.abs(at - text.length / 2);
  const spaces = Array.from(text.matchAll(/ /g), ({ index }) => index);
  const middle = spaces.reduce((best, at) => (offCenter(at) < offCenter(best) ? at : best));
  return `${text.slice(0, middle)}\n${text.slice(middle + 1)}`;
}

// --- Swipes, on the UI thread. A position is in steps: 0.5 is halfway from the first to the second. ---

/** Past the first and the last step, a drag moves them only this much. */
const EDGE = 0.25;
/** A swipe ends where the finger would be after this many seconds more at its speed. */
const CARRY_S = 0.2;

/** Where a drag that would lead to `position` leads. */
export function dragTo(position: number, last: number): number {
  'worklet';
  const inside = Math.min(last, Math.max(0, position));
  return inside + (position - inside) * EDGE;
}

/** The step a swipe from `step` ends on, let go at `position` with `velocity` (steps per second). It skips none. */
export function stepAfterSwipe(step: number, position: number, velocity: number, last: number): number {
  'worklet';
  const target = Math.round(position + velocity * CARRY_S);
  return Math.min(last, step + 1, Math.max(0, step - 1, target));
}
