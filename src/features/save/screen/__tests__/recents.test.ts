/**
 * The recents on the Save canvas (src/features/save/screen/recents.ts) against docs/DESIGN.md 6.25 (compact rows,
 * the meta line), 7.1 (at most 5) and 12.1 (each row one element, read in the Library row's words).
 */
import { describe, expect, it } from 'vitest';

import type { LibraryItem } from '@/core/library';

import { metaLine, RECENTS_MAX, recentRows, rowLabel, SNIPPET_MAX, snippet } from '../recents';

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 14, 12, 0, 0);
const TEXT = 'Liftoff! Watch the full launch from Kennedy Space Center.';

function item(extra: Partial<LibraryItem> = {}): LibraryItem {
  return {
    id: '1867:1:1080p',
    postId: '1867',
    postUrl: 'https://x.com/nasa/status/1867',
    mediaKey: '1867:1',
    mediaIndex: 1,
    mediaCount: 1,
    type: 'video',
    quality: '1080p',
    aspectRatio: 16 / 9,
    durationMs: 87_000,
    bytes: 24_000_000,
    author: { name: 'NASA', handle: 'nasa', avatarShape: 'circle' },
    text: TEXT,
    thumbnailUrl: 'https://pbs.twimg.com/media/thumb.jpg',
    sourceUrl: 'https://video.twimg.com/a.mp4',
    fileName: 'a.mp4',
    fileUri: 'file:///library/a.mp4',
    savedToPhotos: true,
    savedAt: NOW - 2 * HOUR,
    ...extra,
  };
}

describe('snippet', () => {
  it('keeps a short text, on one line', () => {
    expect(snippet('Liftoff!\n\nWatch  it')).toBe('Liftoff! Watch it');
    expect(snippet('   ')).toBe('');
  });

  it('cuts a long text at a word, with an ellipsis and no trailing punctuation', () => {
    const long = `${'word '.repeat(15)}tail, and more words after the cut`;
    const cut = snippet(long);
    expect(cut.endsWith('…')).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(SNIPPET_MAX + 1);
    expect(cut).not.toMatch(/[\s,]…$/);
    expect(long.startsWith(cut.slice(0, -1))).toBe(true);
  });

  it('cuts a text without spaces at the limit', () => {
    expect(snippet('x'.repeat(100))).toBe(`${'x'.repeat(SNIPPET_MAX)}…`);
  });
});

describe('metaLine (6.25)', () => {
  it('reads type, quality and size', () => {
    expect(metaLine(item(), 'ios')).toBe('Video · 1080p · 24 MB');
    expect(metaLine(item({ type: 'gif', quality: undefined, bytes: 3_100_000 }), 'ios')).toBe('GIF · 3.1 MB');
    expect(metaLine(item({ type: 'photo', quality: undefined, bytes: 1_200_000 }), 'ios')).toBe('Photo · 1.2 MB');
  });

  it('adds the position for an item of a multi-item post', () => {
    expect(metaLine(item({ type: 'photo', quality: undefined, bytes: 1_200_000, mediaIndex: 2, mediaCount: 4 }), 'ios')).toBe(
      'Photo · 1.2 MB · 2 of 4',
    );
  });

  it('leaves out what it does not know, with its separator', () => {
    expect(metaLine(item({ quality: undefined }), 'ios')).toBe('Video · 24 MB');
    expect(metaLine(item({ bytes: undefined }), 'ios')).toBe('Video · 1080p');
    expect(metaLine(item({ type: 'photo', quality: undefined, bytes: undefined }), 'ios')).toBe('Photo');
  });
});

describe('rowLabel (12.1)', () => {
  it("reads the Library row's words, Photos on iOS and Gallery on Android", () => {
    expect(rowLabel(item(), NOW, 'ios')).toBe(`Video, 1 minute 27 seconds, by NASA, 2 hours ago. ${TEXT} 24 megabytes, saved to Photos.`);
    expect(rowLabel(item(), NOW, 'android')).toBe(
      `Video, 1 minute 27 seconds, by NASA, 2 hours ago. ${TEXT} 24 megabytes, saved to Gallery.`,
    );
  });

  it('leaves out a missing duration, size, text or save to Photos with their separators', () => {
    expect(rowLabel(item({ durationMs: undefined, savedToPhotos: false }), NOW, 'ios')).toBe(
      `Video, by NASA, 2 hours ago. ${TEXT} 24 megabytes.`,
    );
    expect(rowLabel(item({ type: 'photo', text: '', bytes: 1_200_000 }), NOW, 'ios')).toBe(
      'Photo, by NASA, 2 hours ago. 1.2 megabytes, saved to Photos.',
    );
  });

  it("never doubles the snippet's own punctuation when it ends the sentence", () => {
    expect(rowLabel(item({ type: 'gif', text: 'Liftoff!', bytes: undefined, savedToPhotos: false }), NOW, 'ios')).toBe(
      'GIF, by NASA, 2 hours ago. Liftoff!',
    );
    expect(rowLabel(item({ type: 'gif', text: 'Liftoff', bytes: undefined, savedToPhotos: false }), NOW, 'ios')).toBe(
      'GIF, by NASA, 2 hours ago. Liftoff.',
    );
  });

  it("keeps the post's own words as they are", () => {
    const label = rowLabel(item({ author: { name: 'Dr. . Who', handle: 'who', avatarShape: 'circle' }, text: 'Wait.. what' }), NOW, 'ios');
    expect(label).toBe('Video, 1 minute 27 seconds, by Dr. . Who, 2 hours ago. Wait.. what 24 megabytes, saved to Photos.');
  });

  it('falls back to the handle without a name', () => {
    expect(rowLabel(item({ author: { name: '  ', handle: 'nasa', avatarShape: 'circle' } }), NOW, 'ios')).toContain('by nasa,');
  });
});

describe('recentRows (6.25, 7.1)', () => {
  it('shows the newest 5 items', () => {
    const items = Array.from({ length: 8 }, (_, index) => item({ id: `item-${index}`, savedAt: NOW - index * HOUR }));
    const rows = recentRows(items, NOW, 'ios');
    expect(RECENTS_MAX).toBe(5);
    expect(rows.map((row) => row.id)).toEqual(['item-0', 'item-1', 'item-2', 'item-3', 'item-4']);
  });

  it('draws "NASA · 2h", the meta line and the thumbnail', () => {
    const [row] = recentRows([item()], NOW, 'ios');
    expect(row).toMatchObject({
      name: 'NASA',
      time: ' · 2h',
      meta: 'Video · 1080p · 24 MB',
      thumbnail: 'https://pbs.twimg.com/media/thumb.jpg',
      type: 'video',
      removed: false,
      accessibilityHint: 'Opens the player',
    });
    expect(row?.accessibilityLabel).toBe(rowLabel(item(), NOW, 'ios'));
  });

  it("loads thumbnails only from X's media servers, or the web preview's own images", () => {
    const foreign = item({ thumbnailUrl: 'https://example.com/thumb.jpg' });
    expect(recentRows([foreign], NOW, 'ios')[0]?.thumbnail).toBeUndefined();
    const local = item({ thumbnailUrl: '/assets/demo/thumb.jpg' });
    expect(recentRows([local], NOW, 'ios', ['/assets/demo/thumb.jpg'])[0]?.thumbnail).toBe('/assets/demo/thumb.jpg');
  });

  it('marks a removed file, which the Player offers to download again', () => {
    const [row] = recentRows([item({ fileUri: undefined })], NOW, 'ios');
    expect(row?.removed).toBe(true);
    expect(row?.accessibilityHint).toBe('Opens the player');
  });
});
