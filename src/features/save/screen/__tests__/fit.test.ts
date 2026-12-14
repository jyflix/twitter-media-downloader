/**
 * The PostCard's fit on the Save canvas (src/features/save/screen/fit.ts) against docs/DESIGN.md 6.7 and 6.17: R0 from
 * the line the save will show, chosen at R, following the viewport while ready, held from Save on.
 */
import { describe, expect, it } from 'vitest';

import { cardFacts, chooseFit, FIT_RESERVE, fitBudget, HERO_MIN } from '@/features/post/layout';
import { activeState, doneState, makePost, readyState, video } from '../../__tests__/fixtures';
import type { SaveState } from '../../machine';
import { expectedLine, type FitBasis, lineShownThisSession, nextFitBasis, noteLineShown, postFit, reserveFor } from '../fit';

const post = makePost([video(1)]);
const FRESH = { shownSharePrivacyLine: false, shownPasteTip: false };

describe('expectedLine (6.17)', () => {
  it('reserves the tip for a paste, a typed or a deep link, and the privacy line for a share', () => {
    expect(expectedLine(readyState(post, { via: 'input' }), FRESH, false)).toBe('tip');
    expect(expectedLine(readyState(post, { via: 'link' }), FRESH, false)).toBe('tip');
    expect(expectedLine(readyState(post, { via: 'share' }), FRESH, false)).toBe('privacy');
    expect(expectedLine(activeState(post, { via: 'share' }), FRESH, false)).toBe('privacy');
  });

  it('reserves none once the line was shown, ever or this session', () => {
    expect(expectedLine(readyState(post, { via: 'input' }), { ...FRESH, shownPasteTip: true }, false)).toBeNull();
    expect(expectedLine(readyState(post, { via: 'share' }), { ...FRESH, shownSharePrivacyLine: true }, false)).toBeNull();
    expect(expectedLine(readyState(post, { via: 'share' }), FRESH, true)).toBeNull();
  });

  it("takes the done state's own line, whatever the flags say now", () => {
    // The flow sets the flag as the line shows; the done state keeps it.
    expect(expectedLine(doneState(post, { line: 'tip' }), { ...FRESH, shownPasteTip: true }, true)).toBe('tip');
    expect(expectedLine(doneState(post, { line: null }), FRESH, false)).toBeNull();
  });

  it('reserves nothing for states without a post', () => {
    const idle: SaveState = { tag: 'idle' };
    expect(expectedLine(idle, FRESH, false)).toBeNull();
  });
});

describe('reserveFor and postFit (6.7)', () => {
  it('maps a line to its R0', () => {
    expect(reserveFor(null)).toBe('none');
    expect(reserveFor('privacy')).toBe('privacy');
    expect(reserveFor('tip')).toBe('tip');
    expect(FIT_RESERVE.tip).toBeGreaterThan(FIT_RESERVE.privacy);
  });

  it('is the fit ladder on B = V − 24 − R0', () => {
    for (const viewport of [420, 560, 640, 760]) {
      for (const reserve of ['none', 'privacy', 'tip'] as const) {
        expect(postFit(post, viewport, 1, reserve)).toEqual(chooseFit(fitBudget(viewport, reserve), cardFacts(post, 1)));
      }
    }
  });

  it('gives a line less room, and level 4 when even level 3 leaves the hero under its minimum', () => {
    expect(postFit(post, 640, 1, 'tip').heroMax).toBeLessThanOrEqual(postFit(post, 640, 1, 'none').heroMax);
    expect(postFit(post, 300, 1, 'tip')).toEqual({ level: 4, heroMax: HERO_MIN });
  });
});

describe('nextFitBasis', () => {
  const basis: FitBasis = { key: 'post:1', viewport: 600, reserve: 'tip' };

  it('takes the current viewport and reserve for a new post', () => {
    expect(nextFitBasis(undefined, 'post:1', true, 600, 'tip')).toEqual(basis);
    expect(nextFitBasis(basis, 'post:2', false, 500, 'none')).toEqual({ key: 'post:2', viewport: 500, reserve: 'none' });
  });

  it('follows the viewport and the reserve while ready', () => {
    expect(nextFitBasis(basis, 'post:1', true, 540, 'tip')).toEqual({ key: 'post:1', viewport: 540, reserve: 'tip' });
    expect(nextFitBasis(basis, 'post:1', true, 600, 'none')).toEqual({ key: 'post:1', viewport: 600, reserve: 'none' });
  });

  it('holds them from Save on, so the notice and the line never move the card', () => {
    expect(nextFitBasis(basis, 'post:1', false, 480, 'none')).toBe(basis);
  });

  it('returns the held basis itself when nothing changes, or before the canvas is measured', () => {
    expect(nextFitBasis(basis, 'post:1', true, 600, 'tip')).toBe(basis);
    expect(nextFitBasis(basis, undefined, true, 600, 'tip')).toBe(basis);
    expect(nextFitBasis(basis, 'post:2', true, undefined, 'tip')).toBe(basis);
    expect(nextFitBasis(undefined, 'post:1', true, undefined, 'tip')).toBeUndefined();
  });
});

describe('the session flag (6.17)', () => {
  it('turns on once a line shows, and stays on', () => {
    expect(lineShownThisSession()).toBe(false);
    noteLineShown();
    expect(lineShownThisSession()).toBe(true);
    noteLineShown();
    expect(lineShownThisSession()).toBe(true);
  });
});
