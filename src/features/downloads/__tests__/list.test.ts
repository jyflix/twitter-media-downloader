import { describe, expect, it } from 'vitest';

import type { DownloadJob, RowState } from '@/core/downloads';
import type { Post } from '@/engine/types';
import { job, photo, post, video } from '@/features/transfers/__tests__/fixtures';

import {
  addSaved,
  clearable,
  HISTORY_CAP,
  hasRows,
  isSavedItem,
  kindLabel,
  type ListJob,
  listRows,
  type SavedItem,
  savedItemOf,
  shortLink,
} from '../list';

const MB = 1_000_000;

function author(name = 'Kai Moreno', handle = 'kai'): Post['author'] {
  return { name, handle, avatarShape: 'circle', profileUrl: `https://x.com/${handle}` };
}

function postOf(media: Post['media'], id = '1234567890123456789'): Post {
  return { ...post(media), id, url: `https://x.com/kai/status/${id}`, author: author() };
}

function live(target: DownloadJob, state: RowState, source: Post, progress?: number): ListJob {
  return { job: target, state, progress, post: source };
}

function saved(id: string, startedAt: number, fields: Partial<SavedItem> = {}): SavedItem {
  return {
    id,
    postUrl: 'https://x.com/kai/status/42',
    author: { name: 'Kai Moreno', handle: 'kai', avatarShape: 'circle' },
    media: { key: `42:${id}`, type: 'video', index: 1, durationMs: 31_000, thumbnail: { small: '', medium: '', large: '' } },
    total: 1,
    bytes: 23 * MB,
    startedAt,
    savedAt: startedAt + 5000,
    ...fields,
  };
}

describe('shortLink', () => {
  it('drops the scheme and cuts a long status id to its first digits', () => {
    expect(shortLink('https://x.com/kai/status/1234567890123456789')).toBe('x.com/kai/status/123…');
    expect(shortLink('https://www.x.com/kai/status/1234567890?s=20')).toBe('x.com/kai/status/123…');
  });

  it('keeps a short id whole, and anything else without its scheme', () => {
    expect(shortLink('https://x.com/demo/status/1001')).toBe('x.com/demo/status/1001');
    expect(shortLink('https://x.com/kai')).toBe('x.com/kai');
  });
});

describe('kindLabel', () => {
  it('numbers the item when the post has several', () => {
    expect(kindLabel(video(2), 3, 'ios')).toBe('Video 2 of 3');
    expect(kindLabel(photo(4), 4, 'android')).toBe('Photo 4 of 4');
  });

  it('names a single item alone', () => {
    expect(kindLabel(video(1), 1, 'ios')).toBe('Video');
  });
});

describe('listRows', () => {
  const single = postOf([video(1)]);

  it('shows a downloading item with its percent, the author, the short link and Cancel', () => {
    const target = job(video(1), { status: 'downloading', bytesWritten: 4.6 * MB, totalBytes: 10 * MB, createdAt: 10 });
    const [row] = listRows([live(target, 'downloading', single, 0.46)], [], new Set(), 'ios');
    expect(row).toMatchObject({
      id: target.id,
      live: true,
      name: 'Kai Moreno',
      handle: '@kai',
      kind: undefined,
      link: 'x.com/kai/status/123…',
      url: single.url,
      status: { kind: 'progress', progress: 0.46, text: '46%' },
      action: { kind: 'cancel', icon: 'x', accessibilityLabel: 'Cancel download' },
      removable: false,
      accessibilityLabel: 'Video from Kai Moreno, 46 percent',
    });
  });

  it('shows the size so far while no size is known', () => {
    const target = job(video(1), { status: 'downloading', bytesWritten: 2.6 * MB });
    const [row] = listRows([live(target, 'downloading', single, undefined)], [], new Set(), 'ios');
    expect(row?.status).toEqual({ kind: 'progress', progress: undefined, text: '2.6 MB' });
    expect(row?.accessibilityLabel).toBe('Video from Kai Moreno, 2.6 megabytes');
  });

  it('names the item of a post with several, and offers Share once it is saved', () => {
    const several = postOf([video(1), video(2), photo(3)]);
    const target = job(video(2), { status: 'done', savedToPhotos: true, totalBytes: 23 * MB, finishedAt: 50 });
    const [row] = listRows([live(target, 'saved', several)], [], new Set(), 'ios');
    expect(row).toMatchObject({
      kind: 'Video 2 of 3',
      status: { kind: 'saved', text: 'Saved to Photos · 23 MB' },
      action: { kind: 'share', icon: 'share', accessibilityLabel: 'Share video' },
      removable: true,
      accessibilityLabel: 'Video 2 of 3 from Kai Moreno, Saved, 23 megabytes',
    });
    const [android] = listRows([live(target, 'saved', several)], [], new Set(), 'android');
    expect(android?.status).toEqual({ kind: 'saved', text: 'Saved to Gallery · 23 MB' });
    expect(android?.action?.icon).toBe('share-2');
  });

  it('offers Retry on a failed item and Cancel while one waits', () => {
    const failed = job(video(1), { status: 'failed' });
    const waiting = job(video(1), { status: 'queued' });
    const [failedRow] = listRows([live(failed, 'failed', single)], [], new Set(), 'ios');
    const [waitingRow] = listRows([live(waiting, 'waiting', single)], [], new Set(), 'ios');
    expect(failedRow).toMatchObject({
      status: { kind: 'note', text: 'Failed', color: 'status.danger' },
      action: { kind: 'retry', icon: 'rotate-ccw', accessibilityLabel: 'Retry video 1' },
      removable: true,
      accessibilityLabel: 'Video from Kai Moreno, Failed',
    });
    expect(waitingRow).toMatchObject({ status: { kind: 'note', text: 'Waiting' }, action: { kind: 'cancel' }, removable: false });
  });

  it('leaves out cancelled items and items held for a cancel’s Undo', () => {
    const held = job(video(1), { status: 'paused', pauseReason: 'cancel' });
    const cancelled = job(video(2), { id: 'job-c', status: 'cancelled' });
    expect(listRows([live(held, 'paused', single), live(cancelled, 'canceled', single)], [], new Set(), 'ios')).toEqual([]);
  });

  it('lists saved items whose job is gone, newest first, the job winning over its saved copy', () => {
    const target = job(video(1), { id: 'a', status: 'downloading', createdAt: 300 });
    const rows = listRows(
      [live(target, 'downloading', single, 0.1)],
      [saved('a', 300), saved('b', 100), saved('c', 200)],
      new Set(),
      'ios',
    );
    expect(rows.map((row) => [row.id, row.live])).toEqual([
      ['a', true],
      ['c', false],
      ['b', false],
    ]);
    expect(rows[1]).toMatchObject({
      status: { kind: 'saved', text: 'Saved to Photos · 23 MB' },
      link: 'x.com/kai/status/42',
      action: { kind: 'share' },
    });
  });

  it('keeps a post’s items in its order, and leaves hidden rows out', () => {
    const several = postOf([video(1), video(2)]);
    const first = job(video(1), { id: 'one', status: 'done', createdAt: 5 });
    const second = job(video(2), { id: 'two', status: 'done', createdAt: 5 });
    const rows = listRows([live(second, 'saved', several), live(first, 'saved', several)], [], new Set(), 'ios');
    expect(rows.map((row) => row.id)).toEqual(['one', 'two']);
    expect(listRows([live(first, 'saved', several)], [saved('b', 1)], new Set(['one', 'b']), 'ios')).toEqual([]);
  });

  it('says "Saved to Photos" alone while no size is measured', () => {
    const [row] = listRows([], [saved('a', 1, { bytes: undefined })], new Set(), 'ios');
    expect(row?.status).toEqual({ kind: 'saved', text: 'Saved to Photos' });
    expect(row?.accessibilityLabel).toBe('Video from Kai Moreno, Saved');
  });
});

describe('clearable and hasRows', () => {
  it('clears only finished rows', () => {
    const single = postOf([video(1)]);
    const running = listRows([live(job(video(1), { status: 'downloading' }), 'downloading', single, 0.5)], [], new Set(), 'ios');
    expect(clearable(running)).toBe(false);
    expect(clearable(listRows([], [saved('a', 1)], new Set(), 'ios'))).toBe(true);
  });

  it('has rows while a job or a saved item is listed', () => {
    expect(hasRows([], [], [])).toBe(false);
    expect(hasRows([{ id: 'a', status: 'downloading' }], [], [])).toBe(true);
    expect(hasRows([{ id: 'a', status: 'paused', pauseReason: 'cancel' }], [], [])).toBe(false);
    expect(hasRows([{ id: 'a', status: 'cancelled' }], [], [])).toBe(false);
    expect(hasRows([], [{ id: 'b' }], [])).toBe(true);
    expect(hasRows([{ id: 'a', status: 'done' }], [{ id: 'b' }], ['a', 'b'])).toBe(false);
  });
});

describe('the saved history', () => {
  it('keeps what a row and Share need once a save finishes', () => {
    const source = postOf([video(1), video(2)]);
    const target = job(video(2), { status: 'done', totalBytes: 9 * MB, createdAt: 7, finishedAt: 70, assetId: 'ph://1' });
    expect(savedItemOf(target, source)).toEqual({
      id: target.id,
      postUrl: source.url,
      author: { name: 'Kai Moreno', handle: 'kai', avatarShape: 'circle' },
      media: { key: target.media.key, type: 'video', index: 2, durationMs: 87_000, thumbnail: target.media.thumbnail },
      total: 2,
      bytes: 9 * MB,
      startedAt: 7,
      savedAt: 70,
      assetId: 'ph://1',
    });
    expect(savedItemOf(job(video(1), { status: 'downloading' }), source)).toBeUndefined();
  });

  it('adds newest first, replaces an item saved again, and keeps the last 50', () => {
    const history = Array.from({ length: HISTORY_CAP }, (_, index) => saved(`old-${index}`, index));
    const next = addSaved(history, [saved('new', 1000), saved('old-3', 999)]);
    expect(next).toHaveLength(HISTORY_CAP);
    expect(next.slice(0, 2).map((item) => item.id)).toEqual(['new', 'old-3']);
    expect(next.filter((item) => item.id === 'old-3')).toHaveLength(1);
    // The oldest left to make room.
    expect(next.some((item) => item.id === 'old-0')).toBe(false);
  });

  it('reads back only stored values that are saved items', () => {
    expect(isSavedItem(saved('a', 1))).toBe(true);
    expect(isSavedItem(JSON.parse(JSON.stringify(saved('a', 1))))).toBe(true);
    expect(isSavedItem({ ...saved('a', 1), media: null })).toBe(false);
    expect(isSavedItem({ id: 'a' })).toBe(false);
    expect(isSavedItem('a')).toBe(false);
  });
});
