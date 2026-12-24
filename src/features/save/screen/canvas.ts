/**
 * What the Save canvas shows in each state (docs/DESIGN.md 7.1, 2.5), and what the PostCard shows of the choice before
 * a save. Pure rules: the Save screen draws them and the tests pin them.
 *
 * From Save on the canvas shows the downloads list, so the PostCard never draws a batch. The rules for one that does
 * have no user in the app: `showsTransfers()`, `itemTransfer()`, `itemTransfers()`, `showsBatchCard()`, `positionOf()`.
 */
import type { Post, VideoVariant } from '@/engine/types';
import { LARGE_TEXT_SCALE } from '@/features/post/layout';
import type { ItemTransfer } from '@/features/post/media';

import { chosenVariant, type SaveState } from '../machine';

/**
 * The canvas content of 7.1's table. `home`: the calm brand mark, with nothing on the list (a cold start, or once
 * every row is cleared). `post`: the PostCard, while choosing what to save. `list`: the downloads list, from Save on,
 * and whenever the canvas has no post while something is listed (src/features/downloads/list.ts).
 */
export type CanvasKind = 'home' | 'skeleton' | 'post' | 'list' | 'error';

/**
 * The canvas for a state (7.1). Typing leaves the canvas as it was, and so does a hint; `card` says the error is the
 * canvas card (variant A, 6.18), which every resolve error is. `listed`: the downloads list has a row.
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

// --- The batch on the PostCard (6.10, 6.12, 6.17) ------------------------------------------------

/** The fields of a DownloadJob (src/core/downloads.ts) the tiles read. */
export interface TileJob {
  readonly media: { readonly key: string };
  readonly status: 'queued' | 'downloading' | 'paused' | 'saving' | 'ready' | 'done' | 'failed' | 'cancelled' | 'interrupted';
}

/** Whether the state has a batch to draw on its post: from Save on, and for the done post a return kept. */
export function showsTransfers(state: SaveState): boolean {
  switch (state.tag) {
    case 'active':
    case 'done':
    case 'failedTransfer':
    case 'partial':
      return true;
    case 'idle':
      return state.kept !== undefined;
    default:
      return false;
  }
}

/**
 * One job as its tile or list row draws it: a ring while it downloads (full while it saves, 9.7), frozen while
 * paused, the check once saved, the retry disc once it failed. A cancelled item draws nothing.
 */
export function itemTransfer(job: TileJob, progress: number | undefined): ItemTransfer | undefined {
  switch (job.status) {
    case 'queued':
      return { status: 'queued' };
    case 'downloading':
      return { status: 'downloading', progress: progress ?? 0 };
    case 'paused':
      return { status: 'paused', progress: progress ?? 0 };
    case 'saving':
    case 'ready':
      return { status: 'downloading', progress: 1 };
    case 'done':
      return { status: 'saved' };
    case 'failed':
    case 'interrupted':
      return { status: 'failed' };
    case 'cancelled':
      return undefined;
  }
}

/** Each position of `post.media` with its job's part, matched by media key; positions without a job draw nothing. */
export function itemTransfers<J extends TileJob>(
  post: Pick<Post, 'media'>,
  jobs: readonly J[],
  progressOf: (job: J) => number | undefined,
): (ItemTransfer | undefined)[] {
  return post.media.map((media) => {
    const job = jobs.find((candidate) => candidate.media.key === media.key);
    return job ? itemTransfer(job, progressOf(job)) : undefined;
  });
}

/**
 * Whether a batch reads better as rows of words than on the PostCard (3.2): a post of two or more items, at font
 * scale ≥ 1.5 or with a screen reader on. A one-item post keeps its hero.
 */
export function showsBatchCard(
  state: SaveState,
  post: Pick<Post, 'media'>,
  jobs: readonly TileJob[],
  reading: { readonly fontScale: number; readonly screenReader: boolean },
): boolean {
  const large = reading.fontScale >= LARGE_TEXT_SCALE || reading.screenReader;
  return large && post.media.length > 1 && jobs.length > 0 && showsTransfers(state);
}

/** The 0-based position of a job's item in the post; -1 when the post doesn't hold it. */
export function positionOf(post: Pick<Post, 'media'>, job: { readonly media: { readonly key: string } }): number {
  return post.media.findIndex((media) => media.key === job.media.key);
}

/** The positions a batch saved or tried to save, for a state that carries no selection. */
export function positionsOf(post: Pick<Post, 'media'>, jobs: readonly TileJob[]): number[] {
  return post.media.flatMap((media, position) => (jobs.some((job) => job.media.key === media.key) ? [position] : []));
}

/**
 * The selection the card shows: the state's, or for a state without one the items of its batch. Outside the selection
 * an item keeps its veil (6.10).
 */
export function shownSelection(state: SaveState, post: Pick<Post, 'media'>, jobs: readonly TileJob[]): readonly number[] {
  return 'selected' in state ? state.selected : positionsOf(post, jobs);
}

/** The fields of a DownloadJob the list's detail line reads. */
export interface VariantJob {
  readonly media: { readonly key: string };
  readonly variant?: VideoVariant;
}

/**
 * The variant each item saves in, for the MediaList's detail line (6.13): the quality chosen while ready; from Save
 * on, the job's own (a smaller retry may differ, 8.7), else the choice. Photos have none.
 */
export function itemVariants(state: SaveState, post: Pick<Post, 'media'>, jobs: readonly VariantJob[]): (VideoVariant | undefined)[] {
  const quality = 'quality' in state ? state.quality : undefined;
  return post.media.map((media) => {
    const job = state.tag === 'ready' ? undefined : jobs.find((candidate) => candidate.media.key === media.key);
    return job?.variant ?? (quality ? chosenVariant(media, quality) : undefined);
  });
}
