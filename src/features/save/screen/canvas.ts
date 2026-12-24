/**
 * What the Save canvas, the area above the Dock, shows in each state (docs/DESIGN.md 7.1), and what the PostCard shows of
 * the choice before a save. Pure rules: the Save screen (src/app/index.tsx) draws them.
 *
 * The PostCard is on the canvas only while `ready`; from Save on, the downloads list takes over.
 */
import type { Post, VideoVariant } from '@/engine/types';

import { chosenVariant, type SaveState } from '../machine';

/**
 * The canvas content. `home`: the calm brand mark, with nothing on the list (a cold start, or once every row is
 * cleared). `post`: the PostCard, while choosing what to save. `list`: the downloads list, from Save on, and whenever
 * the canvas has no post while something is listed (src/features/downloads/list.ts).
 */
export type CanvasKind = 'home' | 'skeleton' | 'post' | 'list' | 'error';

/**
 * The canvas for a state. `card`: the state's error is drawn as a card on the canvas, as every resolve error is (6.18).
 * `listed`: the downloads list has a row.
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

// --- The choice on the PostCard ------------------------------------------------------------------

/** The fields of a DownloadJob (src/core/downloads.ts) these rules read. */
export interface CanvasJob {
  readonly media: { readonly key: string };
  readonly variant?: VideoVariant;
}

/** The positions a batch saved or tried to save, for a state that carries no selection. */
export function positionsOf(post: Pick<Post, 'media'>, jobs: readonly CanvasJob[]): number[] {
  return post.media.flatMap((media, position) => (jobs.some((job) => job.media.key === media.key) ? [position] : []));
}

/**
 * The selection the card shows: the state's, or for a state without one the items of its batch. Outside the selection
 * an item keeps its veil (6.10).
 */
export function shownSelection(state: SaveState, post: Pick<Post, 'media'>, jobs: readonly CanvasJob[]): readonly number[] {
  return 'selected' in state ? state.selected : positionsOf(post, jobs);
}

/**
 * The variant each item saves in, for the MediaList's detail line (6.13): the quality chosen while ready; from Save
 * on, the job's own (a smaller retry may differ, 8.7), else the choice. Photos have none.
 */
export function itemVariants(state: SaveState, post: Pick<Post, 'media'>, jobs: readonly CanvasJob[]): (VideoVariant | undefined)[] {
  const quality = 'quality' in state ? state.quality : undefined;
  return post.media.map((media) => {
    const job = state.tag === 'ready' ? undefined : jobs.find((candidate) => candidate.media.key === media.key);
    return job?.variant ?? (quality ? chosenVariant(media, quality) : undefined);
  });
}
