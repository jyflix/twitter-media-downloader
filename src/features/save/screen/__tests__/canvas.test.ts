/**
 * The Save canvas rules (src/features/save/screen/canvas.ts) against docs/DESIGN.md 7.1 (what each state shows and
 * where), 4.3 (a return keeps the done post) and 6.10–6.17 (what the PostCard draws of the batch).
 */
import { describe, expect, it } from 'vitest';
import { activeState, doneState, engineError, gif, LINK, makePost, photo, readyState, video } from '../../__tests__/fixtures';
import type { SaveState } from '../../machine';
import {
  canvasKey,
  canvasKind,
  type HomeFacts,
  homeKind,
  isBottomAligned,
  itemTransfer,
  itemTransfers,
  itemVariants,
  positionOf,
  positionsOf,
  shownSelection,
  showsBatchCard,
  showsTransfers,
  type TileJob,
  wearsSavedBadge,
} from '../canvas';

const single = makePost([video(1)]);
const multi = makePost([video(1), video(2), photo(3), gif(4)]);

const EMPTY: HomeFacts = { firstRun: false, items: 0, libraryLoaded: true };
const RECENTS: HomeFacts = { firstRun: false, items: 3, libraryLoaded: true };
const FIRST_RUN: HomeFacts = { firstRun: true, items: 0, libraryLoaded: true };

const idle: SaveState = { tag: 'idle' };
const firstRun: SaveState = { tag: 'firstRun' };
const typing: SaveState = { tag: 'typing', text: 'x.com/nasa', submitted: false };
const resolving: SaveState = { tag: 'resolving', input: LINK, via: 'input', at: 1000, rateLimitRetries: 0 };
const failed: SaveState = {
  tag: 'failedResolve',
  input: LINK,
  via: 'input',
  at: 1000,
  rateLimitRetries: 0,
  error: engineError('unavailable', { unavailableReason: 'protected' }),
  failedAt: 2000,
  quiet: false,
};
const kept = (post = single): SaveState => ({ tag: 'idle', kept: { post, batchId: 'b1' } });

function transferStates(post = multi) {
  const { tag: _tag, phase: _phase, since: _since, auto: _auto, autoSaveNotice: _notice, ...context } = activeState(post);
  const failedTransfer: SaveState = { ...context, tag: 'failedTransfer', error: engineError('download_failed'), at: 5000 };
  const partial: SaveState = { ...context, tag: 'partial', saved: 1, failed: 1, total: 2, failedWhile: 'download', at: 5000 };
  return { failedTransfer, partial };
}

describe('homeKind (7.1)', () => {
  it('shows the first-run page, the recents, the teaching block, or nothing before the Library loads', () => {
    expect(homeKind(FIRST_RUN)).toBe('onboarding');
    expect(homeKind(RECENTS)).toBe('recents');
    expect(homeKind(EMPTY)).toBe('teach');
    expect(homeKind({ firstRun: false, items: 0, libraryLoaded: false })).toBe('none');
  });
});

describe('canvasKind (7.1)', () => {
  it('draws the onboarding page in firstRun, and typing over it leaves it', () => {
    expect(canvasKind(firstRun, FIRST_RUN, false)).toBe('onboarding');
    expect(canvasKind(typing, FIRST_RUN, false)).toBe('onboarding');
  });

  it('draws the recents or the teaching block while idle or typing', () => {
    expect(canvasKind(idle, RECENTS, false)).toBe('recents');
    expect(canvasKind(typing, RECENTS, false)).toBe('recents');
    expect(canvasKind(idle, EMPTY, false)).toBe('teach');
    expect(canvasKind(typing, EMPTY, false)).toBe('teach');
  });

  it('never draws the first-run page for idle: the flow already told them apart', () => {
    expect(canvasKind(idle, FIRST_RUN, false)).toBe('teach');
  });

  it('keeps the done post a return kept until the user taps (4.3)', () => {
    expect(canvasKind(kept(), RECENTS, false)).toBe('post');
    expect(canvasKind({ ...kept(), tag: 'firstRun' }, FIRST_RUN, false)).toBe('post');
  });

  it('draws the skeleton while resolving and ErrorCard A for a failed resolve', () => {
    expect(canvasKind(resolving, RECENTS, false)).toBe('skeleton');
    expect(canvasKind(failed, RECENTS, true)).toBe('error');
    // An error that isn't a canvas card leaves the home content.
    expect(canvasKind(failed, RECENTS, false)).toBe('recents');
  });

  it('draws the PostCard from ready to partial', () => {
    const { failedTransfer, partial } = transferStates();
    for (const state of [readyState(multi), activeState(multi), doneState(multi), failedTransfer, partial]) {
      expect(canvasKind(state, RECENTS, false)).toBe('post');
    }
  });
});

describe('canvasKey and isBottomAligned', () => {
  it('keys a post by its id, so the same post stays mounted from ready to done', () => {
    expect(canvasKey('post', single)).toBe(`post:${single.id}`);
    expect(canvasKey('skeleton', undefined)).toBe('skeleton');
    expect(canvasKey('post', undefined)).toBe('post');
  });

  it('bottom-aligns only the first-run page and the teaching block (7.1)', () => {
    expect(isBottomAligned('onboarding')).toBe(true);
    expect(isBottomAligned('teach')).toBe(true);
    for (const kind of ['recents', 'skeleton', 'post', 'error', 'none'] as const) expect(isBottomAligned(kind)).toBe(false);
  });
});

describe('showsTransfers', () => {
  it('draws the batch from Save on and on the kept post, never while selecting', () => {
    const { failedTransfer, partial } = transferStates();
    for (const state of [activeState(multi), doneState(multi), failedTransfer, partial, kept()]) expect(showsTransfers(state)).toBe(true);
    for (const state of [readyState(multi), idle, firstRun, typing, resolving, failed]) expect(showsTransfers(state)).toBe(false);
  });
});

describe('itemTransfer and itemTransfers (6.10, 6.12, 9.7)', () => {
  const job = (status: TileJob['status'], key = multi.media[0]?.key ?? ''): TileJob => ({ media: { key }, status });

  it('draws each job status as its tile does', () => {
    expect(itemTransfer(job('queued'), undefined)).toEqual({ status: 'queued' });
    expect(itemTransfer(job('downloading'), 0.62)).toEqual({ status: 'downloading', progress: 0.62 });
    expect(itemTransfer(job('downloading'), undefined)).toEqual({ status: 'downloading', progress: 0 });
    expect(itemTransfer(job('paused'), 0.4)).toEqual({ status: 'paused', progress: 0.4 });
    // A full ring while it saves.
    expect(itemTransfer(job('saving'), 1)).toEqual({ status: 'downloading', progress: 1 });
    expect(itemTransfer(job('ready'), 1)).toEqual({ status: 'downloading', progress: 1 });
    expect(itemTransfer(job('done'), 1)).toEqual({ status: 'saved' });
    expect(itemTransfer(job('failed'), 0.3)).toEqual({ status: 'failed' });
    expect(itemTransfer(job('interrupted'), 0.3)).toEqual({ status: 'failed' });
    expect(itemTransfer(job('cancelled'), 0.3)).toBeUndefined();
  });

  it('matches jobs to positions by media key; positions without a job draw nothing', () => {
    const jobs = [job('done', multi.media[2]?.key), job('downloading', multi.media[0]?.key)];
    const progress = (candidate: TileJob) => (candidate.status === 'downloading' ? 0.5 : 1);
    expect(itemTransfers(multi, jobs, progress)).toEqual([
      { status: 'downloading', progress: 0.5 },
      undefined,
      { status: 'saved' },
      undefined,
    ]);
  });
});

describe('showsBatchCard and positionOf (3.2, 6.16, 8.8)', () => {
  const jobs: TileJob[] = [
    { media: { key: multi.media[0]?.key ?? '' }, status: 'downloading' },
    { media: { key: multi.media[2]?.key ?? '' }, status: 'failed' },
  ];
  const LARGE = { fontScale: 1.5, screenReader: false };
  const READER = { fontScale: 1, screenReader: true };
  const REGULAR = { fontScale: 1.3, screenReader: false };

  it('shows a batch as a DownloadCard at font scale 1.5 and up, or with a screen reader on', () => {
    const { failedTransfer, partial } = transferStates();
    for (const state of [activeState(multi), doneState(multi), failedTransfer, partial, kept(multi)]) {
      expect(showsBatchCard(state, multi, jobs, LARGE)).toBe(true);
      expect(showsBatchCard(state, multi, jobs, READER)).toBe(true);
      expect(showsBatchCard(state, multi, jobs, REGULAR)).toBe(false);
    }
  });

  it('never while selecting, for a one-item post (its hero), or before the batch has jobs', () => {
    expect(showsBatchCard(readyState(multi), multi, jobs, LARGE)).toBe(false);
    expect(showsBatchCard(activeState(single), single, jobs.slice(0, 1), LARGE)).toBe(false);
    expect(showsBatchCard(activeState(multi), multi, [], LARGE)).toBe(false);
  });

  it("finds a row's item in the post for its Retry", () => {
    expect(positionOf(multi, { media: { key: multi.media[2]?.key ?? '' } })).toBe(2);
    expect(positionOf(multi, { media: { key: 'elsewhere' } })).toBe(-1);
  });
});

describe('positionsOf and shownSelection', () => {
  const jobs: TileJob[] = [
    { media: { key: multi.media[3]?.key ?? '' }, status: 'done' },
    { media: { key: multi.media[1]?.key ?? '' }, status: 'done' },
  ];

  it('gives the kept post the positions its batch saved, in post order', () => {
    expect(positionsOf(multi, jobs)).toEqual([1, 3]);
    expect(shownSelection(kept(multi), multi, jobs)).toEqual([1, 3]);
  });

  it("uses the state's own selection from ready on", () => {
    expect(shownSelection(readyState(multi, { selected: [0, 2] }), multi, jobs)).toEqual([0, 2]);
    expect(shownSelection(activeState(multi, { selected: [2] }), multi, jobs)).toEqual([2]);
  });
});

describe('itemVariants (6.13)', () => {
  it('shows the chosen quality while ready, with per-item overrides; photos have none', () => {
    const post = makePost([video(1), video(2), photo(3), gif(4)]);
    const state = readyState(post, { quality: { all: 'best', overrides: { [post.media[1]?.key ?? '']: '720p' } } });
    const labels = itemVariants(state, post, []).map((variant) => variant?.label);
    expect(labels).toEqual(['1080p', '720p', undefined, 'GIF']);
  });

  it('ignores held jobs while ready: the choice on screen wins', () => {
    const post = makePost([video(1)]);
    const held = [
      { media: { key: post.media[0]?.key ?? '' }, variant: post.media[0]?.type === 'video' ? post.media[0].variants[3] : undefined },
    ];
    expect(itemVariants(readyState(post), post, held)[0]?.label).toBe('1080p');
  });

  it("shows each job's own variant from Save on (a smaller retry), else the choice", () => {
    const post = makePost([video(1), video(2)]);
    const first = post.media[0];
    const smaller = first?.type === 'video' ? first.variants[2] : undefined;
    const jobs = [{ media: { key: first?.key ?? '' }, variant: smaller }];
    expect(itemVariants(activeState(post), post, jobs).map((variant) => variant?.label)).toEqual(['480p', '1080p']);
  });

  it("shows the kept post's saved variants", () => {
    const post = makePost([video(1), video(2)]);
    const second = post.media[1];
    const jobs = [{ media: { key: second?.key ?? '' }, variant: second?.type === 'video' ? second.variants[1] : undefined }];
    expect(itemVariants(kept(post), post, jobs).map((variant) => variant?.label)).toEqual([undefined, '720p']);
  });
});

describe('wearsSavedBadge (6.17)', () => {
  it('puts the "Saved" badge on a one-item post once saved, and on the kept one', () => {
    expect(wearsSavedBadge(doneState(single), single)).toBe(true);
    expect(wearsSavedBadge(kept(single), single)).toBe(true);
  });

  it('never before the save, and never on a grid (its tiles show check discs)', () => {
    expect(wearsSavedBadge(readyState(single), single)).toBe(false);
    expect(wearsSavedBadge(activeState(single), single)).toBe(false);
    expect(wearsSavedBadge(doneState(multi), multi)).toBe(false);
  });
});
