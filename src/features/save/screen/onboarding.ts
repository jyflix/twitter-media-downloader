/**
 * The first-run page and the teaching block (docs/DESIGN.md 6.28, 7.1): their steps, and how the page fits the canvas.
 *
 * The page is measured in three parts: the headline, the illustration block (the share-row illustration, 8, the
 * platform tip and the 20 below it: 118 at font scale 1.0) and the rest (steps, privacy promise, How sharing works:
 * 232). With the 20 pt gap under the headline that is 450 pt, or 332 without the illustration block.
 */
import { copyFor, type Side } from '@/copy';
import { formatInteger } from '@/engine/format';

/** The first-run page and the teaching block end this far above the Dock (7.1). */
export const PAGE_BOTTOM = 24;
/** Under the headline (6.28). */
export const HEAD_GAP = 20;

/** The page's measured parts, in pt. */
export interface PageParts {
  readonly head: number;
  /** The illustration block, which compact hides. */
  readonly extras: number;
  readonly rest: number;
}

/** The page's height with or without its illustration block. */
export function pageHeight(parts: PageParts, collapsed: boolean): number {
  return parts.head + HEAD_GAP + (collapsed ? 0 : parts.extras) + parts.rest;
}

/** How the page sits (6.28): Full, Compact (`collapsed`), or top-aligned and scrolling (`scroll`). */
export interface PageFit {
  readonly collapsed: boolean;
  readonly scroll: boolean;
}

/**
 * The page's fit in a canvas `viewport` tall: Full when page + 24 ≤ V, else Compact, else Scroll. While the page is
 * mounted the illustration only ever collapses (`collapsedBefore`), so a notice that comes and goes never makes it
 * flicker.
 */
export function pageFit(viewport: number, parts: PageParts, collapsedBefore: boolean): PageFit {
  const collapsed = collapsedBefore || pageHeight(parts, false) + PAGE_BOTTOM > viewport;
  return { collapsed, scroll: pageHeight(parts, collapsed) + PAGE_BOTTOM > viewport };
}

/** One step of 6.28: its text, and what a screen reader says for the row. */
export interface Step {
  readonly number: string;
  readonly text: string;
  readonly accessibilityLabel: string;
}

/** The three steps, in the platform's words: "tap Paste" (iOS) or "tap Paste link" (Android), Photos or Gallery. */
export function onboardingSteps(side: Side): Step[] {
  const { t } = copyFor(side);
  return [t('onboarding.step1'), t('onboarding.step2'), t('onboarding.step3')].map((text, position) => {
    const number = formatInteger(position + 1);
    return { number, text, accessibilityLabel: t('a11y.onboarding.step', { index: number, text }) };
  });
}
