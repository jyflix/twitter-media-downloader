/**
 * The first-run page's fit and steps (src/features/save/screen/onboarding.ts) against docs/DESIGN.md 6.28: 450 pt at
 * font scale 1.0, 332 compact, Full when page + 24 ≤ V, the illustration only ever collapsing while mounted, and the
 * steps in each platform's words (12.1 labels).
 */
import { describe, expect, it } from 'vitest';

import { HEAD_GAP, onboardingSteps, PAGE_BOTTOM, type PageParts, pageFit, pageHeight } from '../onboarding';

/** 6.28 at font scale 1.0: the headline (80), the illustration block (72 + 8 + 18 + 20) and the rest (232). */
const REFERENCE: PageParts = { head: 80, extras: 118, rest: 232 };

describe('pageHeight', () => {
  it('is 450 pt in full and 332 compact at font scale 1.0', () => {
    expect(HEAD_GAP).toBe(20);
    expect(pageHeight(REFERENCE, false)).toBe(450);
    expect(pageHeight(REFERENCE, true)).toBe(332);
  });
});

describe('pageFit', () => {
  it('is Full while the page and its 24 pt fit', () => {
    expect(PAGE_BOTTOM).toBe(24);
    expect(pageFit(474, REFERENCE, false)).toEqual({ collapsed: false, scroll: false });
    expect(pageFit(900, REFERENCE, false)).toEqual({ collapsed: false, scroll: false });
  });

  it('is Compact a point below that, then Scroll once even compact does not fit', () => {
    expect(pageFit(473, REFERENCE, false)).toEqual({ collapsed: true, scroll: false });
    expect(pageFit(356, REFERENCE, false)).toEqual({ collapsed: true, scroll: false });
    expect(pageFit(355, REFERENCE, false)).toEqual({ collapsed: true, scroll: true });
  });

  it('stays compact once collapsed, however much room comes back', () => {
    expect(pageFit(900, REFERENCE, true)).toEqual({ collapsed: true, scroll: false });
  });

  it('follows the measured parts at large text sizes', () => {
    const large: PageParts = { head: 160, extras: 150, rest: 420 };
    expect(pageFit(800, large, false)).toEqual({ collapsed: false, scroll: false });
    expect(pageFit(700, large, false)).toEqual({ collapsed: true, scroll: false });
    expect(pageFit(600, large, false)).toEqual({ collapsed: true, scroll: true });
  });
});

describe('onboardingSteps (6.28, 12.1)', () => {
  it('reads each step as one element, in the iOS words', () => {
    expect(onboardingSteps('ios')).toEqual([
      { number: '1', text: 'In X, tap Share on a post', accessibilityLabel: 'Step 1 of 3. In X, tap Share on a post.' },
      {
        number: '2',
        text: 'Choose X Video, or copy the link and tap Paste here',
        accessibilityLabel: 'Step 2 of 3. Choose X Video, or copy the link and tap Paste here.',
      },
      { number: '3', text: 'It lands in Photos', accessibilityLabel: 'Step 3 of 3. It lands in Photos.' },
    ]);
  });

  it('says "tap Paste link" and Gallery on Android', () => {
    const steps = onboardingSteps('android');
    expect(steps.map((step) => step.text)).toEqual([
      'In X, tap Share on a post',
      'Choose X Video, or copy the link and tap Paste link here',
      'It lands in Gallery',
    ]);
    expect(steps[2]?.accessibilityLabel).toBe('Step 3 of 3. It lands in Gallery.');
  });
});
