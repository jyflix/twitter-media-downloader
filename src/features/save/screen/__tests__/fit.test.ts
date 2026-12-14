/**
 * The PostCard's fit on the Save canvas (src/features/save/screen/fit.ts) against docs/DESIGN.md 6.7: chosen at R,
 * following the viewport while ready, held from Save on.
 */
import { describe, expect, it } from 'vitest';

import { cardFacts, chooseFit, fitBudget, HERO_MIN } from '@/features/post/layout';
import { makePost, video } from '../../__tests__/fixtures';
import { type FitBasis, nextFitBasis, postFit } from '../fit';

const post = makePost([video(1)]);

describe('postFit (6.7)', () => {
  it('is the fit ladder on B = V − 24 − R0', () => {
    for (const viewport of [420, 560, 640, 760]) {
      expect(postFit(post, viewport, 1)).toEqual(chooseFit(fitBudget(viewport), cardFacts(post, 1)));
    }
  });

  it('gives a smaller canvas less room, and level 4 when even level 3 leaves the hero under its minimum', () => {
    expect(postFit(post, 560, 1).heroMax).toBeLessThanOrEqual(postFit(post, 640, 1).heroMax);
    expect(postFit(post, 300, 1)).toEqual({ level: 4, heroMax: HERO_MIN });
  });
});

describe('nextFitBasis', () => {
  const basis: FitBasis = { key: 'post:1', viewport: 600 };

  it('takes the current viewport for a new post', () => {
    expect(nextFitBasis(undefined, 'post:1', true, 600)).toEqual(basis);
    expect(nextFitBasis(basis, 'post:2', false, 500)).toEqual({ key: 'post:2', viewport: 500 });
  });

  it('follows the viewport while ready', () => {
    expect(nextFitBasis(basis, 'post:1', true, 540)).toEqual({ key: 'post:1', viewport: 540 });
  });

  it('holds it from Save on, so the notice never moves the card', () => {
    expect(nextFitBasis(basis, 'post:1', false, 480)).toBe(basis);
  });

  it('returns the held basis itself when nothing changes, or before the canvas is measured', () => {
    expect(nextFitBasis(basis, 'post:1', true, 600)).toBe(basis);
    expect(nextFitBasis(basis, undefined, true, 600)).toBe(basis);
    expect(nextFitBasis(basis, 'post:2', true, undefined)).toBe(basis);
    expect(nextFitBasis(undefined, 'post:1', true, undefined)).toBeUndefined();
  });
});
