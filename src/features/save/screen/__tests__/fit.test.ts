/** The PostCard's fit on the Save canvas (src/features/save/screen/fit.ts) against docs/DESIGN.md 6.7. */
import { describe, expect, it } from 'vitest';

import { cardFacts, chooseFit, fitBudget, HERO_MIN } from '@/features/post/layout';
import { makePost, video } from '../../__tests__/fixtures';
import { postFit } from '../fit';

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
