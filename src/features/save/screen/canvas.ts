/**
 * What the Save canvas shows in each state (docs/DESIGN.md 7.1, 2.5), where it sits in the viewport, and what the
 * PostCard draws of the batch on screen. Pure rules: the Save screen draws them and the tests pin them.
 */
import type { Post, VideoVariant } from '@/engine/types';
import { LARGE_TEXT_SCALE } from '@/features/post/layout';
import type { ItemTransfer } from '@/features/post/media';

import { chosenVariant, type SaveState } from '../machine';

/** The canvas content of 7.1's table. `none`: an empty canvas, while the Library hasn't loaded. */
export type CanvasKind = 'onboarding' | 'recents' | 'teach' | 'skeleton' | 'post' | 'error' | 'none';

/** What the canvas shows when no post is on screen. */
export interface HomeFacts {
  /** The first-run page shows: the Library loaded empty and onboarding isn't done (2.5). */
  readonly firstRun: boolean;
  /** Items in the Library. */
  readonly items: number;
  /** The Library has loaded, so an empty one is really empty. */
  readonly libraryLoaded: boolean;
}

/** The first-run page, the recents, or the teaching block once onboarding is done and the history is empty (7.1). */
export function homeKind(home: HomeFacts): CanvasKind {
  if (home.firstRun) return 'onboarding';
  if (home.items > 0) return 'recents';
  return home.libraryLoaded ? 'teach' : 'none';
}

/**
 * The canvas for a state (7.1). Typing leaves the canvas as it was, and so does a hint; `card` says the error is the
 * canvas card (variant A, 6.18), which every resolve error is.
 */
export function canvasKind(state: SaveState, home: HomeFacts, card: boolean): CanvasKind {
  switch (state.tag) {
    // A return keeps the done post until the user taps (4.3).
    case 'firstRun':
      return state.kept ? 'post' : 'onboarding';
    case 'idle':
      // The flow already told `idle` from `firstRun`.
      return state.kept ? 'post' : homeKind({ ...home, firstRun: false });
    case 'typing':
      return homeKind(home);
    case 'resolving':
      return 'skeleton';
    case 'failedResolve':
      return card ? 'error' : homeKind(home);
    default:
      return 'post';
  }
}

/** The key of the canvas content: a new key fades the old content out and the new one in (4.3). */
export function canvasKey(kind: CanvasKind, post: Post | undefined): string {
  return kind === 'post' && post ? `post:${post.id}` : kind;
}

/** The first-run page and the teaching block end 24 pt above the Dock; everything else starts at the top (7.1). */
export function isBottomAligned(kind: CanvasKind): boolean {
  return kind === 'onboarding' || kind === 'teach';
}

// --- The batch on the PostCard (6.10, 6.12, 6.17) ------------------------------------------------

/** The fields of a DownloadJob (src/core/downloads.ts) the tiles read. */
export interface TileJob {
  readonly media: { readonly key: string };
  readonly status: 'queued' | 'downloading' | 'paused' | 'saving' | 'ready' | 'done' | 'failed' | 'cancelled' | 'interrupted';
}

/** Whether the PostCard draws the batch: from Save on, and the done post a return kept. Never while selecting. */
export function showsTransfers(state: SaveState): boolean {
  switch (state.tag) {
    case 'active':
    case 'done':
    case 'failedTransfer':
    case 'partial':
      return true;
    case 'idle':
    case 'firstRun':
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
 * A post of two or more items at font scale ≥ 1.5, or with a screen reader on, shows its batch as a DownloadCard
 * under the PostCard (3.2, 6.16): its rows say each item's state in words. The card's list rows (6.13) then leave
 * the transfer out, so nothing is shown or read twice. A one-item post keeps its hero.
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

/** The 0-based position of a job's item in the post, for a row's Retry (8.8); -1 when the post doesn't hold it. */
export function positionOf(post: Pick<Post, 'media'>, job: { readonly media: { readonly key: string } }): number {
  return post.media.findIndex((media) => media.key === job.media.key);
}

/** The positions a batch saved or tried to save: the kept post's selection, which its state doesn't carry. */
export function positionsOf(post: Pick<Post, 'media'>, jobs: readonly TileJob[]): number[] {
  return post.media.flatMap((media, position) => (jobs.some((job) => job.media.key === media.key) ? [position] : []));
}

/**
 * The selection the card shows: the state's, or for the kept post the items its batch saved. Outside the selection
 * an item keeps its veil (6.10), so a saved batch still shows what it left out.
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

/** A one-item post after its save wears the hero's "Saved" badge (6.17); grids show check discs instead. */
export function wearsSavedBadge(state: SaveState, post: Pick<Post, 'media'>): boolean {
  if (post.media.length !== 1) return false;
  return state.tag === 'done' || ((state.tag === 'idle' || state.tag === 'firstRun') && state.kept !== undefined);
}
