/**
 * What the Save canvas, the area above the Dock, shows in each state (docs/DESIGN.md 7.1), and what the PostCard shows of
 * the choice before a save. Pure rules: the Save screen (src/app/index.tsx) draws them.
 *
 * The PostCard is on the canvas only while `ready`; from Save on, the downloads list takes over.
 */
import type { Post, VideoVariant } from '@/engine/types';

import { chosenVariant, type ReadyState, type SaveState } from '../machine';

/**
 * The canvas content. `home`: the calm brand mark, with nothing on the list (before the first save, or once every row is
 * cleared). `post`: the PostCard, while choosing what to save. `list`: the downloads list with the History, from Save on,
 * and whenever the canvas has no post while something is listed (src/features/downloads/use-list.ts).
 */
export type CanvasKind = 'home' | 'skeleton' | 'post' | 'list' | 'error';

/**
 * The canvas for a state. `card`: the state's error is drawn as a card on the canvas, as every resolve error is (6.18).
 * `listed`: the downloads list or the History has a row.
 */
export function canvasKind(state: SaveState, card: boolean, listed: boolean): CanvasKind {
  const rest: CanvasKind = listed ? 'list' : 'home';
  switch (state.tag) {
    case 'idle':
    case 'typing':
      return rest;
    case 'resolving':
      return 'skeleton';
    case 'failedResolve':
      return card ? 'error' : rest;
    case 'ready':
      return 'post';
    // The saving batch has rows, until each leaves the list.
    case 'active':
      return 'list';
    default:
      return rest;
  }
}

/** The key of the canvas content: a new key fades the old content out and the new one in (4.3). */
export function canvasKey(kind: CanvasKind, post: Post | undefined): string {
  return kind === 'post' && post ? `${kind}:${post.id}` : kind;
}

/** The variant each item of the PostCard would save in, for the MediaList's detail line (6.13). Photos have none. */
export function itemVariants({ post, quality }: Pick<ReadyState, 'post' | 'quality'>): (VideoVariant | undefined)[] {
  return post.media.map((media) => chosenVariant(media, quality));
}
