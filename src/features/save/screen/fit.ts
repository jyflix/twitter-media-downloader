/**
 * The PostCard's fit on the Save canvas (docs/DESIGN.md 6.7): how many of its rows show (the level) and how tall its
 * media may be (heroMax) come from the canvas's height. They follow it while the card shows, as the Dock settles into its
 * new size.
 */
import type { Post } from '@/engine/types';
import { cardFacts, chooseFit, type Fit, fitBudget, HERO_CAP } from '@/features/post/layout';

/**
 * The fit level and heroMax for a post on a canvas `viewport` tall. A post of text only has no hero to make room
 * for: its text is what it holds, so it keeps every row at level 1 and the canvas scrolls.
 */
export function postFit(post: Post, viewport: number, fontScale: number): Fit {
  if (post.media.length === 0) return { level: 1, heroMax: HERO_CAP };
  return chooseFit(fitBudget(viewport), cardFacts(post, fontScale));
}
