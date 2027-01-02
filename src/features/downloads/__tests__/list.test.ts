import { describe, expect, it } from 'vitest';

import type { DownloadJob, RowState } from '@/core/downloads';
import type { Post } from '@/engine/types';
import { job, photo, post, video } from '@/features/transfers/__tests__/fixtures';

import { clearable, isListed, kindLabel, type ListJob, listRows, shortLink } from '../list';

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
    const [row] = listRows([live(target, 'downloading', single, 0.46)], 'ios');
    expect(row).toMatchObject({
      id: target.id,
      name: 'Kai Moreno',
      handle: '@kai',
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
    const [row] = listRows([live(target, 'downloading', single, undefined)], 'ios');
    expect(row?.status).toEqual({ kind: 'progress', progress: undefined, text: '2.6 MB' });
    expect(row?.accessibilityLabel).toBe('Video from Kai Moreno, 2.6 megabytes');
  });

  it('speaks the item of a post with several without showing it, and offers Share once it is saved', () => {
    const several = postOf([video(1), video(2), photo(3)]);
    const target = job(video(2), { status: 'done', savedToPhotos: true, totalBytes: 23 * MB });
    const [row] = listRows([live(target, 'saved', several)], 'ios');
    expect(row).not.toHaveProperty('kind');
    expect(row).not.toHaveProperty('author');
    expect(row).toMatchObject({
      status: { kind: 'saved', text: 'Saved to Photos · 23 MB' },
      action: { kind: 'share', icon: 'share', accessibilityLabel: 'Share video' },
      removable: true,
      accessibilityLabel: 'Video 2 of 3 from Kai Moreno, Saved, 23 megabytes',
    });
    const [android] = listRows([live(target, 'saved', several)], 'android');
    expect(android?.status).toEqual({ kind: 'saved', text: 'Saved to Gallery · 23 MB' });
    expect(android?.action?.icon).toBe('share-2');
  });

  it('offers Retry on a failed item and Cancel while one waits', () => {
    const failed = job(video(1), { status: 'failed' });
    const waiting = job(video(1), { status: 'queued' });
    const [failedRow] = listRows([live(failed, 'failed', single)], 'ios');
    const [waitingRow] = listRows([live(waiting, 'waiting', single)], 'ios');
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
    expect(listRows([live(held, 'paused', single), live(cancelled, 'canceled', single)], 'ios')).toEqual([]);
  });

  it('lists the items of every link saved, newest save first', () => {
    const other = postOf([video(1)], '42');
    const rows = listRows(
      [
        live(job(video(1), { id: 'b', status: 'done', totalBytes: 23 * MB, createdAt: 100 }), 'saved', other),
        live(job(video(1), { id: 'a', status: 'downloading', createdAt: 300 }), 'downloading', single, 0.1),
        live(job(video(1), { id: 'c', status: 'failed', createdAt: 200 }), 'failed', single),
      ],
      'ios',
    );
    expect(rows.map((row) => row.id)).toEqual(['a', 'c', 'b']);
    expect(rows[2]).toMatchObject({
      status: { kind: 'saved', text: 'Saved to Photos · 23 MB' },
      link: 'x.com/kai/status/42',
      action: { kind: 'share' },
    });
  });

  it('keeps the row object of an item that did not change, so only the changed row renders again', () => {
    const done = live(job(video(1), { id: 'done', status: 'done', totalBytes: 23 * MB, createdAt: 2 }), 'saved', single, 1);
    const running = job(video(1), { id: 'run', status: 'downloading', bytesWritten: MB, totalBytes: 10 * MB, createdAt: 1 });
    const [doneRow, firstRow] = listRows([done, live(running, 'downloading', single, 0.1)], 'ios');
    const later = live({ ...running, bytesWritten: 2 * MB }, 'downloading', single, 0.2);
    const [sameRow, nextRow] = listRows([{ ...done }, later], 'ios');
    expect(sameRow).toBe(doneRow);
    expect(firstRow?.status).toMatchObject({ text: '10%' });
    expect(nextRow?.status).toMatchObject({ text: '20%' });
    // The clock alone can change a row too: a download that stopped getting bytes.
    const [, stalled] = listRows([done, { ...later, state: 'stalled' }], 'ios');
    expect(stalled?.status).toMatchObject({ text: 'Waiting for the file…' });
    // And the wording is the platform's.
    expect(listRows([done], 'android')[0]?.status).toMatchObject({ text: 'Saved to Gallery · 23 MB' });
  });

  it('keeps a post’s items in its order', () => {
    const several = postOf([video(1), video(2)]);
    const first = job(video(1), { id: 'one', status: 'done', createdAt: 5 });
    const second = job(video(2), { id: 'two', status: 'done', createdAt: 5 });
    const rows = listRows([live(second, 'saved', several), live(first, 'saved', several)], 'ios');
    expect(rows.map((row) => row.id)).toEqual(['one', 'two']);
  });

  it('shares a finished file that Photos refused, as the Dock does (8.7)', () => {
    const refused = {
      status: 'failed',
      stage: 'save',
      fileUri: 'file:///cache/a.mp4',
      error: { code: 'save_failed', message: 'x' },
    } as const;
    const [row] = listRows([live(job(video(1), refused), 'failed', single)], 'android');
    expect(row).toMatchObject({
      status: { kind: 'note', text: 'Failed' },
      action: { kind: 'share', icon: 'share-2', accessibilityLabel: 'Share video' },
      removable: true,
    });
    // Without its file there's nothing to share, and a refused permission can be given.
    for (const changes of [{ fileUri: undefined }, { error: { code: 'permission_denied', message: 'x' } }] as const) {
      const [other] = listRows([live(job(video(1), { ...refused, ...changes }), 'failed', single)], 'android');
      expect(other?.action).toMatchObject({ kind: 'retry' });
    }
  });

  it('says of a sensitive post that it is one, so that its picture is blurred (6.9)', () => {
    const sensitiveOf = (source: Post) => listRows([live(job(video(1)), 'saved', source)], 'android')[0]?.sensitive;
    expect(sensitiveOf(single)).toBe(false);
    expect(sensitiveOf({ ...single, sensitive: true })).toBe(true);
  });

  it('says "Saved to Photos" alone while no size is measured', () => {
    const target = job(video(1), { status: 'done', savedToPhotos: true, bytesWritten: 0, totalBytes: undefined });
    const [row] = listRows([live(target, 'saved', single)], 'ios');
    expect(row?.status).toEqual({ kind: 'saved', text: 'Saved to Photos' });
    expect(row?.accessibilityLabel).toBe('Video from Kai Moreno, Saved');
  });
});

describe('clearable', () => {
  it('clears only finished rows', () => {
    const single = postOf([video(1)]);
    const running = listRows([live(job(video(1), { status: 'downloading' }), 'downloading', single, 0.5)], 'ios');
    expect(clearable(running)).toBe(false);
    expect(clearable(listRows([live(job(video(1), { status: 'done' }), 'saved', single)], 'ios'))).toBe(true);
  });
});

describe('isListed', () => {
  const VISIT = 1000;

  it('lists what runs, waits, failed or was saved in this visit', () => {
    for (const status of ['queued', 'downloading', 'saving', 'ready', 'failed'] as const) {
      expect(isListed({ id: 'a', status }, [], VISIT)).toBe(true);
    }
    expect(isListed({ id: 'a', status: 'done', savedAt: VISIT }, [], VISIT)).toBe(true);
  });

  it('leaves what was saved before this visit to the History', () => {
    expect(isListed({ id: 'a', status: 'done', savedAt: VISIT - 1 }, [], VISIT)).toBe(false);
    // A failed one isn't in the History, however old it is.
    expect(isListed({ id: 'a', status: 'failed' }, [], VISIT)).toBe(true);
  });

  it('leaves out what was canceled, also while its Undo is offered, and what was taken off the list', () => {
    expect(isListed({ id: 'a', status: 'cancelled' }, [], VISIT)).toBe(false);
    expect(isListed({ id: 'a', status: 'paused', pauseReason: 'cancel' }, [], VISIT)).toBe(false);
    expect(isListed({ id: 'a', status: 'paused', pauseReason: 'offline' }, [], VISIT)).toBe(true);
    expect(isListed({ id: 'a', status: 'done', savedAt: VISIT }, ['a'], VISIT)).toBe(false);
  });
});
