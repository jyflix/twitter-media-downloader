/**
 * The PostCard's fit on the Save canvas (docs/DESIGN.md 6.7): the level and heroMax come from the canvas viewport V
 * and the room R0 kept for the notice that follows the save. They are chosen at R, follow the viewport while the post
 * is `ready` (the Dock settles into its ready rows then), and are held from Save on, so the notice that arrives at D
 * never moves or scrolls the card.
 */
import type { Post } from '@/engine/types';
import { cardFacts, chooseFit, type Fit, fitBudget, HERO_CAP } from '@/features/post/layout';

/**
 * The fit level and heroMax for a post on a canvas `viewport` tall (6.7). A post of text only (a Telegram post) has no
 * hero to make room for: its text is what it holds, so it keeps every row at level 1 and the canvas scrolls.
 */
export function postFit(post: Post, viewport: number, fontScale: number): Fit {
  if (post.media.length === 0) return { level: 1, heroMax: HERO_CAP };
  return chooseFit(fitBudget(viewport), cardFacts(post, fontScale));
}

/** What a post's fit was chosen from. */
export interface FitBasis {
  /** The canvas content's key (`post:<id>`). */
  readonly key: string;
  readonly viewport: number;
}

/**
 * The basis to keep after this render: a new post takes the current viewport; a `ready` post (`live`) follows it;
 * from Save on it is held. Returns `held` itself when nothing changes, so the screen only stores a new basis when
 * there is one.
 */
export function nextFitBasis(
  held: FitBasis | undefined,
  key: string | undefined,
  live: boolean,
  viewport: number | undefined,
): FitBasis | undefined {
  if (key === undefined || viewport === undefined) return held;
  if (held?.key !== key) return { key, viewport };
  if (live && held.viewport !== viewport) return { key, viewport };
  return held;
}
