import { describe, expect, it } from 'vitest';

import { mockPost } from '@/engine/mock';
import type { Media, Post } from '@/engine/types';

import {
  badgeLabel,
  handleLine,
  headerLabel,
  listDetail,
  listLabel,
  mediaLabel,
  quotedChipText,
  replyingLine,
  speechLanguage,
  statsLabel,
  statsRow,
  tileLabel,
  tileLabelWithValue,
  tileValue,
  typeBadge,
} from '../labels';

/** Noon, local time, so dates read the same in every time zone. */
const POSTED = new Date(2026, 2, 3, 12, 0, 0);
const NOW = POSTED.getTime() + 2 * 60 * 60 * 1000;

/** SpaceX's launch video (mock 1001), posted at POSTED. */
function launch(changes: Partial<Post> = {}): Post {
  return { ...mockPost('1001'), createdAt: POSTED.toISOString(), ...changes };
}

function withMedia(post: Post, position: number, changes: Partial<Media>): Media {
  return { ...post.media[position], ...changes } as Media;
}

describe('header (6.7, 12.1)', () => {
  it('reads name, badge, handle, time and text as one element', () => {
    expect(headerLabel(launch(), NOW)).toBe(
      'SpaceX, verified organization, at SpaceX, 2 hours ago. At dawn from the gateway to Mars, the launch of Starship’s second flight test',
    );
  });

  it('names each verification kind, and nothing for an unverified author', () => {
    expect(badgeLabel('blue')).toBe(', verified');
    expect(badgeLabel('legacy')).toBe(', verified');
    expect(badgeLabel('business')).toBe(', verified organization');
    expect(badgeLabel('government')).toBe(', government');
    expect(badgeLabel(undefined)).toBe('');
    const post = launch({ author: { ...launch().author, name: 'NASA', handle: 'nasa', verified: 'government' }, text: 'Liftoff!' });
    expect(headerLabel(post, NOW)).toBe('NASA, government, at nasa, 2 hours ago. Liftoff!');
    const plain = launch({ author: { ...launch().author, name: 'Mara', handle: 'maralens', verified: undefined }, text: 'Hi' });
    expect(headerLabel(plain, NOW)).toBe('Mara, at maralens, 2 hours ago. Hi');
  });

  it('never uses the word "account"', () => {
    for (const kind of ['blue', 'business', 'government', 'legacy'] as const) expect(badgeLabel(kind)).not.toMatch(/account/i);
  });

  it('leaves out a missing time and missing text with their punctuation', () => {
    expect(headerLabel(launch({ createdAt: undefined, text: 'Hi' }), NOW)).toBe('SpaceX, verified organization, at SpaceX. Hi');
    expect(headerLabel(launch({ text: '' }), NOW)).toBe('SpaceX, verified organization, at SpaceX, 2 hours ago.');
    expect(headerLabel(launch({ text: ' ', createdAt: 'nope' }), NOW)).toBe('SpaceX, verified organization, at SpaceX.');
  });

  it('reads "Replying to" before the text when it shows', () => {
    const reply = launch({ replyingTo: 'esa', text: 'Liftoff!' });
    expect(headerLabel(reply, NOW, { replying: true })).toBe(
      'SpaceX, verified organization, at SpaceX, 2 hours ago. Replying to @esa. Liftoff!',
    );
    expect(headerLabel(reply, NOW, { replying: false })).toBe('SpaceX, verified organization, at SpaceX, 2 hours ago. Liftoff!');
    expect(headerLabel({ ...reply, text: '' }, NOW, { replying: true })).toBe(
      'SpaceX, verified organization, at SpaceX, 2 hours ago. Replying to @esa',
    );
  });

  it("never changes the post's own words, whatever they hold", () => {
    const text = 'Odd, · text {name} {time} $& $1 \uE000 \uE003, .';
    const name = 'A, · B \uE001 $&';
    const post = launch({ text, author: { ...launch().author, name, handle: 'h' } });
    expect(headerLabel(post, NOW)).toBe(`${name}, verified organization, at h, 2 hours ago. ${text.trim()}`);
  });

  it('falls back to the handle when the name is blank', () => {
    const post = launch({ author: { ...launch().author, name: '  ', verified: undefined }, text: 'Hi' });
    expect(headerLabel(post, NOW)).toBe('SpaceX, at SpaceX, 2 hours ago. Hi');
  });

  it('writes the handle line with the relative time, or the handle alone', () => {
    expect(handleLine('nasa', POSTED.toISOString(), NOW)).toBe('@nasa · 2h');
    expect(handleLine('nasa', POSTED.toISOString(), POSTED.getTime() + 30_000)).toBe('@nasa · now');
    expect(handleLine('nasa', POSTED.toISOString(), POSTED.getTime() + 5 * 24 * 3600_000)).toBe('@nasa · Mar 3');
    expect(handleLine('nasa', undefined, NOW)).toBe('@nasa');
    expect(handleLine('a$&b', undefined, NOW)).toBe('@a$&b');
    expect(replyingLine('esa')).toBe('Replying to @esa');
  });

  it('reads the post in its language, unless X marks it as none or its own code', () => {
    expect(speechLanguage('en')).toBe('en');
    expect(speechLanguage('pt-BR')).toBe('pt-BR');
    expect(speechLanguage('zh-Hant')).toBe('zh-Hant');
    expect(speechLanguage('in')).toBe('id');
    expect(speechLanguage('iw')).toBe('he');
    for (const lang of [undefined, '', 'und', 'zxx', 'qme', 'qht', 'qam', 'qst', 'qct', 'en_US', '../x', 'english']) {
      expect(speechLanguage(lang)).toBeUndefined();
    }
  });
});

describe('quoted-source chip (6.7)', () => {
  it('names the kind of media and the quoted author', () => {
    expect(quotedChipText(mockPost('1006'))).toBe("Video from @jonahreyes's quoted post");
    const gif = mockPost('1003');
    const source = { id: '1', url: 'https://x.com/a/status/1', author: { ...gif.author, handle: 'devmood' } };
    expect(quotedChipText({ ...gif, mediaSource: source })).toBe("GIF from @devmood's quoted post");
    expect(quotedChipText({ ...mockPost('1004'), mediaSource: source })).toBe("Photo from @devmood's quoted post");
    // A video among the items wins.
    expect(quotedChipText({ ...mockPost('1005'), mediaSource: source })).toBe("Video from @devmood's quoted post");
  });

  it('is absent when the media is the post’s own', () => {
    expect(quotedChipText(mockPost('1001'))).toBeUndefined();
  });
});

describe('stats row (6.7)', () => {
  it('shows likes, replies and the date, and reads the exact counts', () => {
    const post = launch({ stats: { likes: 33_703, replies: 1_200, reposts: 9, views: 100_000 } });
    expect(statsRow(post, NOW)).toEqual({ likes: '33.7K', replies: '1.2K', date: 'Mar 3' });
    expect(statsLabel(post, NOW)).toBe('33,703 likes, 1,200 replies, posted March 3');
  });

  it('omits what is missing, and reads singular counts', () => {
    expect(statsLabel(launch({ stats: { likes: 1 } }), NOW)).toBe('1 like, posted March 3');
    expect(statsLabel(launch({ stats: { replies: 1 } }), NOW)).toBe('1 reply, posted March 3');
    expect(statsLabel(launch({ stats: {} }), NOW)).toBe('posted March 3');
    expect(statsRow(launch({ stats: {} }), NOW)).toEqual({ likes: undefined, replies: undefined, date: 'Mar 3' });
    expect(statsLabel(launch({ stats: { likes: 0, replies: 5 }, createdAt: undefined }), NOW)).toBe('0 likes, 5 replies');
  });

  it('shows the date only while the header’s time is relative, so it never shows twice', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const at = (ago: number) => launch({ stats: { likes: 2 }, createdAt: new Date(NOW - ago).toISOString() });
    // Under a day the header says "23h", which doesn't name the day.
    expect(handleLine('SpaceX', at(DAY - 60_000).createdAt, NOW)).toBe('@SpaceX · 23h');
    expect(statsRow(at(DAY - 60_000), NOW)).toEqual({ likes: '2', replies: undefined, date: 'Mar 2' });
    expect(statsLabel(at(DAY - 60_000), NOW)).toBe('2 likes, posted March 2');
    // From a day old the header shows the date, and the stats row leaves it out.
    expect(handleLine('SpaceX', at(DAY).createdAt, NOW)).toBe('@SpaceX · Mar 2');
    expect(statsRow(at(DAY), NOW)).toEqual({ likes: '2', replies: undefined, date: undefined });
    expect(statsLabel(at(DAY), NOW)).toBe('2 likes');
  });

  it('leaves an older date, its year whole, to the header', () => {
    const post = launch({ createdAt: new Date(2024, 2, 3, 12).toISOString(), stats: { likes: 2 } });
    expect(handleLine('SpaceX', post.createdAt, NOW)).toBe('@SpaceX · Mar 3, 2024');
    expect(headerLabel(post, NOW)).toContain('at SpaceX, March 3, 2024.');
    expect(statsRow(post, NOW)?.date).toBeUndefined();
    expect(statsLabel(post, NOW)).toBe('2 likes');
    // With no counts either, there is no row at all.
    expect(statsRow({ ...post, stats: {} }, NOW)).toBeUndefined();
    expect(statsLabel({ ...post, stats: {} }, NOW)).toBeUndefined();
  });

  it('has no row and no label when nothing shows', () => {
    const post = launch({ stats: { reposts: 4, views: 10 }, createdAt: undefined });
    expect(statsRow(post, NOW)).toBeUndefined();
    expect(statsLabel(post, NOW)).toBeUndefined();
    expect(statsLabel(launch({ stats: { likes: Number.NaN, replies: -1 }, createdAt: undefined }), NOW)).toBeUndefined();
  });
});

describe('media labels (6.9, 6.12, 6.13)', () => {
  const video = launch().media[0];
  const gif = mockPost('1003').media[0];
  const photo = mockPost('1011').media[0];

  it('badges videos with their duration and GIFs with "GIF", photos with nothing', () => {
    expect(typeBadge(video)).toEqual({ kind: 'video', duration: '1:54' });
    expect(typeBadge(withMedia(launch(), 0, { durationMs: undefined } as Partial<Media>))).toEqual({ kind: 'video', duration: undefined });
    expect(typeBadge(gif)).toEqual({ kind: 'gif', text: 'GIF' });
    expect(typeBadge(photo)).toBeUndefined();
  });

  it('labels the hero, with ", saved" after a save', () => {
    expect(mediaLabel(video)).toBe('Video, 1 minute 54 seconds');
    expect(mediaLabel(video, { saved: true })).toBe('Video, 1 minute 54 seconds, saved');
    expect(mediaLabel(withMedia(launch(), 0, { durationMs: undefined } as Partial<Media>))).toBe('Video');
    expect(mediaLabel(gif)).toBe('GIF');
    expect(mediaLabel(photo, { saved: true })).toBe('Photo, saved');
  });

  it('labels tiles by position, and unavailable ones without their duration', () => {
    const four = mockPost('1007');
    expect(tileLabel(four.media[1], 1, 4)).toBe('Video 2 of 4, 2 seconds');
    expect(tileLabel(gif, 2, 4)).toBe('GIF 3 of 4');
    expect(tileLabel(photo, 3, 4)).toBe('Photo 4 of 4');
    const gone = mockPost('1012');
    expect(tileLabel(gone.media[1], 1, 2)).toBe('Video 2 of 2, unavailable');
    expect(tileLabel({ ...photo, available: false }, 0, 2)).toBe('Photo 1 of 2, unavailable');
  });

  it('gives tiles a value only during and after a transfer', () => {
    expect(tileValue(undefined)).toBeUndefined();
    expect(tileValue({ status: 'downloading', progress: 0.624 })).toBe('62 percent');
    expect(tileValue({ status: 'downloading', progress: 0.999 })).toBe('99 percent');
    expect(tileValue({ status: 'paused', progress: 0.3 })).toBe('30 percent');
    expect(tileValue({ status: 'saved' })).toBe('Saved');
    expect(tileValue({ status: 'queued' })).toBe('Waiting');
    expect(tileValue({ status: 'failed' })).toBe('Failed');
  });

  it('ends a tile’s web label with its value, which the web has no other place for (12.1)', () => {
    const label = tileLabel(mockPost('1007').media[1], 1, 4);
    expect(tileLabelWithValue(label, tileValue({ status: 'downloading', progress: 0.624 }))).toBe('Video 2 of 4, 2 seconds, 62 percent');
    expect(tileLabelWithValue(label, tileValue({ status: 'saved' }))).toBe('Video 2 of 4, 2 seconds, Saved');
    expect(tileLabelWithValue(label, tileValue(undefined))).toBe(label);
  });

  it('titles list rows "Video 1 · 1:27", "GIF 2", "Photo 3"', () => {
    expect(listLabel(video, 0)).toBe('Video 1 · 1:54');
    expect(listLabel(withMedia(launch(), 0, { durationMs: undefined } as Partial<Media>), 0)).toBe('Video 1');
    expect(listLabel(gif, 1)).toBe('GIF 2');
    expect(listLabel(photo, 2)).toBe('Photo 3');
  });

  it('details list rows with the quality and approximate size through the 9.4 formatters', () => {
    expect(listDetail(video)).toBe('1080p · ~148 MB');
    expect(listDetail(video, (video as Extract<Media, { type: 'video' }>).variants[2])).toBe('360p · ~12 MB');
    const unsized = {
      ...video,
      variants: [{ ...(video as Extract<Media, { type: 'video' }>).variants[0], estimatedBytes: undefined }],
    } as Media;
    expect(listDetail(unsized)).toBe('1080p');
    expect(listDetail(gif)).toBeUndefined();
    const sizedGif = { ...gif, variant: { ...(gif as Extract<Media, { type: 'gif' }>).variant, estimatedBytes: 2_400_000 } } as Media;
    expect(listDetail(sizedGif)).toBe('~2.4 MB');
    expect(listDetail(photo)).toBeUndefined();
  });
});
