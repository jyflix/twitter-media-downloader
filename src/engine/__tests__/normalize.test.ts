import { describe, expect, it } from 'vitest';
import broadcastCard from '@/engine/__fixtures__/broadcast-card.json';
import gif from '@/engine/__fixtures__/gif.json';
import linkCard from '@/engine/__fixtures__/link-card.json';
import mediaUnavailable from '@/engine/__fixtures__/media-unavailable.json';
import mixed from '@/engine/__fixtures__/mixed-video-gif-photo.json';
import photos from '@/engine/__fixtures__/photos-2.json';
import poll from '@/engine/__fixtures__/poll.json';
import sensitiveNoMedia from '@/engine/__fixtures__/sensitive-no-media.json';
import spaceCard from '@/engine/__fixtures__/space-card.json';
import streamOnly from '@/engine/__fixtures__/stream-only.json';
import textOnly from '@/engine/__fixtures__/text-only.json';
import tombstoneAge from '@/engine/__fixtures__/tombstone-age-restricted.json';
import tombstoneDeleted from '@/engine/__fixtures__/tombstone-deleted.json';
import tombstoneOther from '@/engine/__fixtures__/tombstone-other.json';
import tombstoneProtected from '@/engine/__fixtures__/tombstone-protected.json';
import tombstoneSuspended from '@/engine/__fixtures__/tombstone-suspended.json';
import tombstoneViolated from '@/engine/__fixtures__/tombstone-violated.json';
import tombstoneWithheld from '@/engine/__fixtures__/tombstone-withheld.json';
import quoted from '@/engine/__fixtures__/video-in-quoted-post.json';
import spacex from '@/engine/__fixtures__/video-landscape-spacex.json';
import square from '@/engine/__fixtures__/video-multi2-square-primevideo.json';
import vertical from '@/engine/__fixtures__/video-multi2-vertical.json';
import multi4 from '@/engine/__fixtures__/video-multi4.json';
import { EngineError } from '@/engine/errors';
import { normalizePost } from '@/engine/normalize';
import type { Post } from '@/engine/types';

function expectError(raw: unknown, code: string, fields: Partial<EngineError> = {}) {
  try {
    normalizePost(raw, '1');
  } catch (error) {
    expect(error).toBeInstanceOf(EngineError);
    expect(error).toMatchObject({ code, ...fields });
    return error as EngineError;
  }
  throw new Error(`expected ${code}`);
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe('normalizePost: videos', () => {
  it('normalizes a single landscape video', () => {
    const post = normalizePost(spacex, '1732824684683784516');
    expect(post).toMatchObject({
      id: '1732824684683784516',
      url: 'https://x.com/SpaceX/status/1732824684683784516',
      text: 'At dawn from the gateway to Mars, the launch of Starship’s second flight test',
      createdAt: '2023-12-07T18:09:33.000Z',
      lang: 'en',
      sensitive: false,
      stats: { likes: 33703, replies: 2391 },
      author: {
        name: 'SpaceX',
        handle: 'SpaceX',
        avatarShape: 'square',
        verified: 'business',
        profileUrl: 'https://x.com/SpaceX',
        avatarUrl: 'https://pbs.twimg.com/profile_images/1000000000000000000/SpaceX_200x200.jpg',
      },
    });
    expect(post.media).toHaveLength(1);
    const video = post.media[0];
    if (video?.type !== 'video') throw new Error('expected video');
    expect(video).toMatchObject({
      key: '1732824684683784516:1',
      index: 1,
      mediaId: '1732820284301058052',
      width: 1920,
      height: 1080,
      durationMs: 114_322,
      available: true,
      thumbnail: { small: 'https://pbs.twimg.com/ext_tw_video_thumb/1732820284301058052/pu/img/A-6jgWgxmMJ43_YO?format=jpg&name=small' },
    });
    expect(video.aspectRatio).toBeCloseTo(16 / 9);
    expect(video.variants.map((v) => v.label)).toEqual(['1080p', '720p', '360p', '270p']);
    expect(video.hlsUrl).toContain('.m3u8');
  });

  it('keeps every video of a multi-video post in order', () => {
    const post = normalizePost(multi4, '1866123456789012402');
    expect(post.media.map((m) => m.index)).toEqual([1, 2, 3, 4]);
    expect(new Set(post.media.map((m) => m.key)).size).toBe(4);
    expect(new Set(post.media.map((m) => m.mediaId)).size).toBe(4);
    expect(post.text).toMatch(/^Four quick drone clips/);
  });

  it('handles vertical and square video', () => {
    const tall = normalizePost(vertical, '1866123456789012401');
    expect(tall.media).toHaveLength(2);
    expect(tall.media[0]?.aspectRatio).toBeCloseTo(9 / 16);
    expect(tall.media[0]?.type === 'video' && tall.media[0].variants.map((v) => v.label)).toEqual(['720p', '480p', '320p']);
    expect(tall.segments.filter((s) => s.kind === 'hashtag').map((s) => s.text)).toEqual([
      '#travel',
    ]);

    const box = normalizePost(square, '1578401165338976258');
    expect(box.media[0]?.aspectRatio).toBe(1);
    expect(box.segments.some((s) => s.kind === 'mention' && s.handle === 'primevideo')).toBe(true);
    expect(box.text.endsWith('@primevideo')).toBe(true);
  });

  it('uses media from a quoted post when the post has none of its own', () => {
    const post = normalizePost(quoted, '1866123456789012352');
    expect(post.id).toBe('1866123456789012352');
    expect(post.author.handle).toBe('libbymarsh');
    expect(post.text).toBe('this is me every week');
    expect(post.mediaSource).toMatchObject({
      id: '1866123456789012403',
      url: 'https://x.com/jonahreyes/status/1866123456789012403',
      author: { handle: 'jonahreyes' },
    });
    expect(post.media).toHaveLength(1);
    expect(post.media[0]).toMatchObject({ type: 'video', key: '1866123456789012403:1' });
    expect(post.sensitive).toBe(false);
  });

  it('covers the media of a sensitive quoted post', () => {
    const raw = { ...quoted, quoted_tweet: { ...quoted.quoted_tweet, possibly_sensitive: true } };
    expect(normalizePost(raw, '1866123456789012352').sensitive).toBe(true);
  });
});

describe('normalizePost: GIFs and photos', () => {
  it('normalizes a GIF as a single silent MP4', () => {
    const post = normalizePost(gif, '1866123456789012345');
    const item = post.media[0];
    if (item?.type !== 'gif') throw new Error('expected gif');
    expect(item.variant).toMatchObject({ label: 'GIF', bitrate: 0, url: 'https://video.twimg.com/tweet_video/GdemoGif01AbCdEfGh.mp4' });
    expect(item.variant.estimatedBytes).toBeUndefined();
    expect(item.mediaId).toBe('GdemoGif01AbCdEfGh');
  });

  it('normalizes photos at original size', () => {
    const post = normalizePost(photos, '1866123456789012346');
    expect(post.media.map((m) => m.type)).toEqual(['photo', 'photo']);
    const first = post.media[0];
    if (first?.type !== 'photo') throw new Error('expected photo');
    expect(first.url).toBe('https://pbs.twimg.com/media/GdemoPhoto1xYz?format=jpg&name=orig');
    expect(first.format).toBe('jpg');
    expect(post.media[1]?.aspectRatio).toBeLessThan(1);
  });

  it('keeps mixed media in display order', () => {
    const post = normalizePost(mixed, '1866123456789012347');
    expect(post.media.map((m) => m.type)).toEqual(['video', 'gif', 'photo']);
    expect(post.media[2]?.type === 'photo' && post.media[2].format).toBe('png');
  });

  it('marks individually unavailable media but keeps the rest', () => {
    const raw = clone(mixed);
    (raw.mediaDetails[1] as { ext_media_availability: { status: string; reason?: string } }).ext_media_availability = {
      status: 'Unavailable',
      reason: 'Copyright',
    };
    const post = normalizePost(raw, '1');
    expect(post.media.map((m) => m.available)).toEqual([true, false, true]);
    expect(post.media[1]?.unavailableReason).toBe('Copyright');
  });
});

describe('normalizePost: failures', () => {
  it.each([
    [tombstoneProtected, 'protected', "You're unable to view this Post because this account owner limits who can view their Posts."],
    [tombstoneSuspended, 'suspended', 'This Post is from a suspended account.'],
    // X's "To view this media, you'll need to log in to X." is dropped: the app never asks anyone to log in.
    [tombstoneAge, 'age_restricted', 'Age-restricted adult content. This content might not be appropriate for people under 18 years old.'],
    [tombstoneViolated, 'violated_rules', 'This Post violated the X Rules.'],
    [tombstoneWithheld, 'withheld', 'This Post from @nasa has been withheld in Germany in response to a legal demand.'],
    [tombstoneDeleted, 'deleted', 'This Post was deleted by the Post author.'],
    [tombstoneOther, 'other', 'This media has been disabled in response to a report by the copyright owner.'],
  ] as const)('maps tombstones (%#)', (fixture, reason, xReason) => {
    const error = expectError(fixture, 'unavailable', { unavailableReason: reason, xReason, message: xReason });
    expect(error.xReason).not.toMatch(/Learn more|log ?in|sign ?in|sign ?up/i);
  });

  it('shows no X text when all it says is to log in, but still classifies it', () => {
    const tombstone = (text: string) => ({ __typename: 'TweetTombstone', tombstone: { text: { text } } });
    const error = expectError(tombstone('Log in to see this age-restricted content. Learn more'), 'unavailable', {
      unavailableReason: 'age_restricted',
      message: 'X is not showing this post',
    });
    expect(error.xReason).toBeUndefined();
    expect(expectError(tombstone("You'll need to sign in to X to view this Post."), 'unavailable').xReason).toBeUndefined();
  });

  it('opens posts of text, a link preview or a poll as posts without media: their text is what they hold', () => {
    for (const fixture of [textOnly, linkCard, poll]) {
      const post = normalizePost(fixture, fixture.id_str);
      expect(post.media).toEqual([]);
      expect(post.text.length).toBeGreaterThan(0);
    }
    expect(normalizePost(textOnly, textOnly.id_str)).toMatchObject({
      author: { name: 'Sam Rivera', handle: 'samrivera' },
      text: 'Thoughts on the new release? Honestly the best update in years. What do you all think?',
    });
  });

  it('reports a post with nothing to read or save as no_media', () => {
    const raw = clone(textOnly);
    raw.text = '';
    raw.display_text_range = [0, 0];
    expectError(raw, 'no_media', { noMediaKind: 'text_only' });
  });

  it('recognizes live broadcasts', () => {
    expectError(broadcastCard, 'no_media', { noMediaKind: 'broadcast' });
  });

  it.each([
    [spaceCard, 'space'],
    [streamOnly, 'stream_only'],
  ] as const)('recognizes what a post without media has instead (%#)', (fixture, kind) => {
    expectError(fixture, 'no_media', { noMediaKind: kind });
  });

  it('reports hidden sensitive media as unavailable', () => {
    expectError(sensitiveNoMedia, 'unavailable', { unavailableReason: 'sensitive' });
  });

  it('reports posts whose media X disabled', () => {
    const error = expectError(mediaUnavailable, 'unavailable', { unavailableReason: 'media_removed' });
    expect(error.detail).toContain('Copyright');
  });

  it('reports stream-only video', () => {
    const raw = clone(spacex);
    const info = raw.mediaDetails[0]?.video_info;
    if (info) info.variants = info.variants.filter((v) => v.content_type !== 'video/mp4');
    expectError(raw, 'no_media', { noMediaKind: 'stream_only' });
  });

  it('treats empty responses as not found', () => {
    expectError({}, 'not_found');
  });

  it('treats malformed responses as x_changed', () => {
    expectError(null, 'x_changed');
    expectError('<html>', 'x_changed');
    expectError([], 'x_changed');
    expectError({ __typename: 'Tweet', id_str: '1', text: 'no user' }, 'x_changed');
    expectError({ __typename: 'SomethingNew' }, 'x_changed');
    expectError({ __typename: 'Tweet', id_str: 'abc', user: { screen_name: 'a' } }, 'x_changed');
  });
});

describe('normalizePost: the no-media preview (DESIGN.md 8.5)', () => {
  it.each([
    [broadcastCard, 'SpaceX', 'SpaceX', 'square', 'We are live! Starship Flight 13'],
    [spaceCard, 'Launch Club', 'launchclub', 'square', 'Join our Space before tonight’s launch x.com/i/spaces/1DemoSpac…'],
    [streamOnly, 'Orbit Replays', 'orbitreplays', 'circle', 'Full spacewalk replay, all six hours'],
  ] as const)('shows who posted it and what it says (%#)', (fixture, name, handle, avatarShape, text) => {
    const { preview } = expectError(fixture, 'no_media');
    const avatarUrl = fixture.user.profile_image_url_https.replace('_normal', '_200x200');
    expect(avatarUrl).toMatch(/^https:\/\/pbs\.twimg\.com\/profile_images\/\d+\/\w+_200x200\.jpg$/);
    expect(preview).toEqual({ author: { name, handle, avatarShape, avatarUrl }, text });
  });

  it('matches what the post itself would say', () => {
    const raw = clone(spacex);
    const info = raw.mediaDetails[0]?.video_info;
    if (info) info.variants = info.variants.filter((v) => v.content_type !== 'video/mp4');
    const { preview } = expectError(raw, 'no_media', { noMediaKind: 'stream_only' });
    const post = normalizePost(spacex, '1');
    expect(preview).toEqual({
      author: {
        name: post.author.name,
        handle: post.author.handle,
        avatarUrl: post.author.avatarUrl,
        avatarShape: post.author.avatarShape,
      },
      text: post.text,
    });
  });

  it('leaves out an avatar off X’s image server, and keeps empty text', () => {
    const raw = clone(textOnly);
    raw.user.profile_image_url_https = 'https://abs.twimg.com/sticky/default_profile_images/default_profile_normal.png';
    raw.text = '';
    raw.display_text_range = [0, 0];
    const { preview } = expectError(raw, 'no_media');
    expect(preview?.author.avatarUrl).toBeUndefined();
    expect(preview?.text).toBe('');
  });

  it.each([
    ['a tombstone', tombstoneWithheld],
    ['hidden sensitive media', sensitiveNoMedia],
    ['media X disabled', mediaUnavailable],
  ])('is only there for no_media, not for %s', (_name, fixture) => {
    expect(expectError(fixture, 'unavailable').preview).toBeUndefined();
  });
});

describe('normalizePost: hosts', () => {
  const DEFAULT_AVATAR = 'https://abs.twimg.com/sticky/default_profile_images/default_profile_normal.png';

  it('leaves out X’s default avatar, which is not on pbs.twimg.com', () => {
    const raw = clone(quoted);
    raw.user.profile_image_url_https = DEFAULT_AVATAR;
    raw.quoted_tweet.user.profile_image_url_https = DEFAULT_AVATAR;
    const post = normalizePost(raw, '1');
    expect(post.author).toMatchObject({ handle: 'libbymarsh', avatarShape: 'circle' });
    expect(post.author.avatarUrl).toBeUndefined();
    expect(post.author.avatarUrlLarge).toBeUndefined();
    expect(post.mediaSource?.author.avatarUrl).toBeUndefined();
    expect(post.media).toHaveLength(1);
  });

  it('keeps the media that is on X’s media servers', () => {
    const raw = clone(mixed);
    const [video, gifItem, photo] = raw.mediaDetails;
    if (!video || !gifItem || !photo) throw new Error('expected three items');
    photo.media_url_https = 'https://evil.example/media/a.png';
    for (const variant of gifItem.video_info?.variants ?? [])
      variant.url = variant.url.replace('https://video.twimg.com', 'https://evil.example');
    video.media_url_https = 'https://evil.example/thumb.jpg';
    const post = normalizePost(raw, '1');
    expect(post.media.map((item) => item.type)).toEqual(['video']);
    expect(post.media[0]?.thumbnail.small).toBe('');
  });

  it('reports a post whose media is all elsewhere as a change at X, not as a post without media', () => {
    const raw = clone(spacex);
    for (const variant of raw.mediaDetails[0]?.video_info.variants ?? []) {
      variant.url = variant.url.replace('https://video.twimg.com', 'https://video.x-cdn.example');
    }
    expectError(raw, 'x_changed', { detail: 'media for 1732824684683784516 is on https://video.x-cdn.example' });

    const fromQuote = clone(quoted);
    for (const variant of fromQuote.quoted_tweet.mediaDetails[0]?.video_info.variants ?? [])
      variant.url = variant.url.replace('https:', 'http:');
    expectError(fromQuote, 'x_changed', { detail: 'media for 1866123456789012352 is on http://video.twimg.com' });
  });
});

describe('normalizePost: robustness', () => {
  it('falls back to the simplified video/photos fields', () => {
    const raw = {
      __typename: 'Tweet',
      id_str: '5',
      text: 'clip',
      user: { screen_name: 'someone', name: 'Someone' },
      video: {
        aspectRatio: [9, 16],
        durationMs: 5000,
        poster: 'https://pbs.twimg.com/ext_tw_video_thumb/77/pu/img/p.jpg',
        variants: [
          { type: 'video/mp4', src: 'https://video.twimg.com/ext_tw_video/77/pu/vid/720x1280/a.mp4' },
          { type: 'application/x-mpegURL', src: 'https://video.twimg.com/ext_tw_video/77/pu/pl/a.m3u8' },
        ],
      },
    };
    const post: Post = normalizePost(raw, '5');
    expect(post.media).toHaveLength(1);
    expect(post.media[0]).toMatchObject({ type: 'video', mediaId: '77', durationMs: 5000 });
    expect(post.author.avatarUrl).toBeUndefined();
    expect(post.author.avatarShape).toBe('circle');
  });

  it('ignores junk entries and unknown fields', () => {
    const raw = clone(spacex) as unknown as { mediaDetails: unknown[]; extra: unknown };
    raw.mediaDetails = [null, 42, ...raw.mediaDetails];
    raw.extra = { anything: true };
    expect(normalizePost(raw, '1').media).toHaveLength(1);
  });

  it('uses the display name or falls back to the handle', () => {
    const raw = clone(spacex);
    raw.user.name = '   ';
    expect(normalizePost(raw, '1').author.name).toBe('SpaceX');
  });
});
