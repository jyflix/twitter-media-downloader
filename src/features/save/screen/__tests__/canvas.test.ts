/**
 * The Save canvas rules (src/features/save/screen/canvas.ts) against docs/DESIGN.md 7.1 (what each state shows and
 * where) and 6.10–6.13 (the selection and the qualities on the PostCard).
 */
import { describe, expect, it } from 'vitest';
import { activeState, doneState, engineError, gif, LINK, makePost, photo, readyState, video } from '../../__tests__/fixtures';
import type { SaveState } from '../../machine';
import { type CanvasJob, canvasKey, canvasKind, itemVariants, positionsOf, shownSelection } from '../canvas';

const single = makePost([video(1)]);
const multi = makePost([video(1), video(2), photo(3), gif(4)]);

const idle: SaveState = { tag: 'idle' };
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

function transferStates(post = multi) {
  const { tag: _tag, phase: _phase, since: _since, ...context } = activeState(post);
  const failedTransfer: SaveState = { ...context, tag: 'failedTransfer', error: engineError('download_failed'), at: 5000 };
  const partial: SaveState = { ...context, tag: 'partial', saved: 1, failed: 1, total: 2, failedWhile: 'download', at: 5000 };
  return { failedTransfer, partial };
}

describe('canvasKind (7.1)', () => {
  it('draws the home canvas while idle or typing with nothing listed', () => {
    expect(canvasKind(idle, false, false)).toBe('home');
    expect(canvasKind(typing, false, false)).toBe('home');
  });

  it('draws the downloads list while idle or typing with something listed', () => {
    expect(canvasKind(idle, false, true)).toBe('list');
    expect(canvasKind(typing, false, true)).toBe('list');
  });

  it('draws the skeleton while resolving and ErrorCard A for a failed resolve', () => {
    expect(canvasKind(resolving, false, true)).toBe('skeleton');
    expect(canvasKind(failed, true, true)).toBe('error');
    // An error that isn't a canvas card leaves the canvas as it was.
    expect(canvasKind(failed, false, false)).toBe('home');
    expect(canvasKind(failed, false, true)).toBe('list');
  });

  it('draws the PostCard while ready, and the downloads list from Save on', () => {
    expect(canvasKind(readyState(multi), false, true)).toBe('post');
    expect(canvasKind(activeState(multi), false, false)).toBe('list');
    const { failedTransfer, partial } = transferStates();
    for (const state of [activeState(multi), doneState(multi), failedTransfer, partial]) {
      expect(canvasKind(state, false, true)).toBe('list');
    }
  });

  it('goes home once every row of a finished save left the list', () => {
    const { failedTransfer, partial } = transferStates();
    for (const state of [doneState(multi), failedTransfer, partial]) {
      expect(canvasKind(state, false, false)).toBe('home');
    }
  });
});

describe('canvasKey', () => {
  it('keys the PostCard by the post, and the list once, so new rows join it in place', () => {
    expect(canvasKey('post', single)).toBe(`post:${single.id}`);
    expect(canvasKey('list', single)).toBe('list');
    expect(canvasKey('skeleton', undefined)).toBe('skeleton');
    expect(canvasKey('home', undefined)).toBe('home');
    expect(canvasKey('post', undefined)).toBe('post');
  });
});

describe('positionsOf and shownSelection', () => {
  const jobs: CanvasJob[] = [{ media: { key: multi.media[3]?.key ?? '' } }, { media: { key: multi.media[1]?.key ?? '' } }];

  it('gives a state without a selection the positions of its batch, in post order', () => {
    expect(positionsOf(multi, jobs)).toEqual([1, 3]);
    expect(shownSelection(idle, multi, jobs)).toEqual([1, 3]);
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
});
