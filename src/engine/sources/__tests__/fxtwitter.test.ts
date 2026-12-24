import { describe, expect, it } from 'vitest';
import article from '@/engine/__fixtures__/sources/fxtwitter-article.json';
import broadcastLink from '@/engine/__fixtures__/sources/fxtwitter-broadcast-link.json';
import gif from '@/engine/__fixtures__/sources/fxtwitter-gif.json';
import longPost from '@/engine/__fixtures__/sources/fxtwitter-long-post.json';
import missing from '@/engine/__fixtures__/sources/fxtwitter-missing.json';
import poll from '@/engine/__fixtures__/sources/fxtwitter-poll.json';
import reply from '@/engine/__fixtures__/sources/fxtwitter-reply.json';
import suspended from '@/engine/__fixtures__/sources/fxtwitter-suspended.json';
import unavailable from '@/engine/__fixtures__/sources/fxtwitter-unavailable.json';
import video from '@/engine/__fixtures__/sources/fxtwitter-video.json';
import videoAndPhoto from '@/engine/__fixtures__/sources/fxtwitter-video-and-photo.json';
import videoWithCardPicture from '@/engine/__fixtures__/sources/fxtwitter-video-with-card-picture.json';
import videosInCard from '@/engine/__fixtures__/sources/fxtwitter-videos-in-card.json';
import { failureOf, json, network, response } from '@/engine/__tests__/network';
import type { ResponseLike } from '@/engine/http';
import { FXTWITTER_ENDPOINT, fxTwitterSource, readFxTwitter } from '@/engine/sources/fxtwitter';
import type { VideoMedia } from '@/engine/types';

const read = (answer: unknown) => readFxTwitter(answer, '1');
/** `answer` with its post changed. */
const change = (answer: { status: object }, changes: object) => ({ ...answer, status: { ...answer.status, ...changes } });
/** What reading `answer` throws. */
const failure = (answer: unknown) => failureOf(Promise.resolve().then(() => read(answer)));

describe('readFxTwitter: posts', () => {
  it('reads a video with every quality', () => {
    const { post } = read(video);
    expect(post.provisional).toBeUndefined();
    expect(post).toMatchObject({
      id: '1732824684683784516',
      url: 'https://x.com/SpaceX/status/1732824684683784516',
      author: { name: 'SpaceX', handle: 'SpaceX', verified: 'business', avatarShape: 'square' },
      text: 'At dawn from the gateway to Mars, the launch of Starship’s second flight test',
      createdAt: '2023-12-07T18:09:33.000Z',
      lang: 'en',
      sensitive: false,
      media: [{ type: 'video', index: 1, mediaId: '1732820284301058052', width: 1920, height: 1080, durationMs: 114_322 }],
    });
    expect(post.author.avatarUrl).toMatch(/^https:\/\/pbs\.twimg\.com\/.*_200x200\./);
    const [item] = post.media as [VideoMedia];
    expect(item.variants.map(({ label, bitrate }) => [label, bitrate])).toEqual([
      ['1080p', 10_368_000],
      ['720p', 2_176_000],
      ['360p', 832_000],
      ['270p', 256_000],
    ]);
    expect(item.variants.every(({ url }) => url.startsWith('https://video.twimg.com/'))).toBe(true);
    expect(item.thumbnail.small).toMatch(/^https:\/\/pbs\.twimg\.com\/.*name=small$/);
    expect(item.hlsUrl).toMatch(/\.m3u8/);
    expect(Object.values(post.stats).filter((value) => typeof value === 'number')).toHaveLength(3);
  });

  it('reads the videos inside a card, and not the card’s own picture', () => {
    expect(read(videosInCard).post.media.map(({ type, mediaId }) => [type, mediaId])).toEqual([
      ['video', '1578400766095654915'],
      ['video', '1578391494028890119'],
    ]);
    expect(videoWithCardPicture.status.media.all.map(({ type }) => type)).toEqual(['video', 'photo']);
    expect(read(videoWithCardPicture).post.media.map(({ type }) => type)).toEqual(['video']);
  });

  it('reads GIFs, mentions and links', () => {
    const { post } = read(gif);
    expect(post.media).toMatchObject([{ type: 'gif', variant: { label: 'GIF' }, width: 800, height: 800 }]);
    expect(post.author).toMatchObject({ verified: 'government', avatarShape: 'square' });
    expect(post.segments.map(({ kind }) => kind)).toEqual(['text', 'mention', 'text', 'link']);
    expect(post.segments[1]).toMatchObject({ handle: 'NASARoman', text: '@NASARoman' });
    expect(post.segments[3]).toMatchObject({ url: 'https://www.nasa.gov/RomanFirstImages', text: 'nasa.gov/RomanFirstImag…' });
  });

  it('keeps videos and photos in the order of the post', () => {
    expect(read(videoAndPhoto).post.media).toMatchObject([
      { type: 'video', index: 1 },
      { type: 'photo', index: 2, format: 'jpg', url: expect.stringMatching(/\?format=jpg&name=orig$/) },
    ]);
  });

  it('reads a long post whole, without its media link', () => {
    const { post } = read(longPost);
    expect(post.text).toMatch(/^The Developer E𝕏hibit just got a major upgrade\. 🚀\n\n/);
    expect(post.text).toContain('Submit Grok Bot templates & agent skill files');
    expect(post.text).toMatch(/Explore it now: developer\.x\.com\/exhibit$/);
    expect(post.media).toHaveLength(1);
    // Long posts come as typed. "&amp;" is what the author typed then, not an escaped "&".
    const typed = change(longPost, { raw_text: { text: 'Write &amp; for <b>', display_text_range: [0, 19], facets: [] } });
    expect(read(typed).post.text).toBe('Write &amp; for <b>');
  });

  it('decodes every other text, which X hands out HTML-escaped', () => {
    const { post } = read(poll);
    expect(post.text).toContain("Augustine Mulenga's trickery & finish");
    expect(post.media).toEqual([]);
    expect(post.author.verified).toBe('blue');
  });

  it('leaves out the names a reply starts with, and says who it answers', () => {
    const { post } = read(reply);
    expect(post).toMatchObject({ text: '', replyingTo: 'demo_reply_1', media: [{ type: 'gif' }] });
  });

  it('shows an article by its title and opening lines', () => {
    const { post } = read(article);
    expect(post.text).toMatch(/^X API \+ Hermes via xurl skill\n\nHermes is an open-source AI agent .*,…$/s);
    expect(post.media).toEqual([]);
  });

  it('takes the media of a quoted post when the post has none', () => {
    const quote = change(poll, { poll: undefined, quote: video.status });
    expect(read(quote).post).toMatchObject({
      author: { handle: 'CAF_Online' },
      mediaSource: { id: '1732824684683784516', author: { handle: 'SpaceX' } },
      media: [{ type: 'video', key: '1732824684683784516:1' }],
    });
    const gone = change(poll, { quote: { type: 'tombstone', reason: 'deleted' } });
    expect(read(gone).post.mediaSource).toBeUndefined();
  });

  it('prefers H.264, and takes another codec only when there is nothing else', () => {
    const [item] = video.status.media.all;
    const formats = [
      { container: 'mp4', codec: 'hevc', bitrate: 9_000_000, url: 'https://video.twimg.com/ext_tw_video/1/pu/vid/hevc/1920x1080/a.mp4' },
      { container: 'mp4', codec: 'h264', bitrate: 2_000_000, url: 'https://video.twimg.com/ext_tw_video/1/pu/vid/avc1/1280x720/b.mp4' },
    ];
    const labels = (list: object[]) => {
      const { post } = read(change(video, { media: { all: [{ ...item, formats: list }] } }));
      return (post.media as VideoMedia[]).flatMap(({ variants }) => variants.map(({ label }) => label));
    };
    expect(labels(formats)).toEqual(['720p']);
    expect(labels(formats.slice(0, 1))).toEqual(['1080p']);
    // Without a list of files there is still the main one.
    expect(labels([])).toEqual(['1080p']);
  });

  it('never takes media from anywhere but X’s media servers', async () => {
    const elsewhere = { type: 'video', url: 'https://cdn.example.com/a.mp4', formats: [] };
    expect(await failure(change(video, { media: { all: [elsewhere] } }))).toMatchObject({
      code: 'x_changed',
      detail: 'media for 1732824684683784516 is on https://cdn.example.com',
    });
  });

  it('never shows a post as text only when the text links to media the answer does not have', async () => {
    expect(video.status.raw_text.facets.some(({ type }) => type === 'media')).toBe(true);
    // Whether X is hiding it isn't for FxTwitter to say, so a sensitive post is no different.
    for (const more of [{}, { possibly_sensitive: true }]) {
      expect(await failure(change(video, { media: {}, ...more }))).toMatchObject({
        code: 'x_changed',
        detail: 'fxtwitter: media missing for 1',
      });
    }
  });

  it('passes on that a post is sensitive, and leaves the last word on it to X’s page, which may hide it', () => {
    expect(read(change(video, { possibly_sensitive: true }))).toMatchObject({
      post: { sensitive: true, media: [{ type: 'video' }] },
      partial: true,
    });
    expect(read(video).partial).toBeUndefined();
    expect(read(change(poll, { possibly_sensitive: true, poll: undefined })).post.media).toEqual([]);
  });

  it.each([null, [], 'text', 7, { all: 'none' }, { all: [null, 3, { type: 'mosaic_photo', url: 'x' }] }])(
    'survives odd values where the media should be (%j)',
    (media) => {
      expect(read(change(poll, { media })).post.media).toEqual([]);
    },
  );
});

describe('readFxTwitter: no post', () => {
  it('passes on why a post is gone', async () => {
    expect(await failure(suspended)).toMatchObject({ code: 'unavailable', unavailableReason: 'suspended', detail: 'fxtwitter: suspended' });
    const tombstone = (reason: string) => ({ code: 404, status: { type: 'tombstone', reason } });
    expect(await failure(tombstone('deleted'))).toMatchObject({ unavailableReason: 'deleted' });
    expect(await failure(tombstone('private'))).toMatchObject({ unavailableReason: 'protected' });
  });

  it('gives no reason when the trouble may be its own', async () => {
    expect(await failure(unavailable)).toMatchObject({ code: 'unavailable', unavailableReason: 'other' });
    for (const reason of ['blocked', 'unavailable', 'something new', undefined]) {
      expect(await failure({ status: { type: 'tombstone', reason } })).toMatchObject({ unavailableReason: 'other' });
    }
  });

  it('reads what a post holds instead of a file', async () => {
    expect(await failure(broadcastLink)).toMatchObject({ code: 'no_media', noMediaKind: 'broadcast' });
    const live = change(poll, { poll: undefined, media: { broadcast: { url: 'https://x.com/i/broadcasts/1' } } });
    expect(await failure(live)).toMatchObject({ code: 'no_media', noMediaKind: 'broadcast' });
  });

  it.each([undefined, null, 'text', [], {}, { status: null }, { status: { type: 'thread' } }])('rejects %j', async (answer) => {
    expect((await failure(answer)).code).toBe('x_changed');
  });
});

describe('fxTwitterSource', () => {
  const ID = '1732824684683784516';
  const load = (answer: ResponseLike) => {
    const fetch = network({ [`${FXTWITTER_ENDPOINT}/${ID}`]: answer });
    return { fetch, found: fxTwitterSource({ fetch }).load(ID, new AbortController().signal) };
  };

  it('asks its public API, without cookies', async () => {
    const { fetch, found } = load(json(video));
    await expect(found).resolves.toMatchObject({ post: { id: ID } });
    expect(FXTWITTER_ENDPOINT).toBe('https://api.fxtwitter.com/2/status');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ credentials: 'omit' }));
  });

  it.each([
    ['a tombstone', json(suspended, 404), { code: 'unavailable', unavailableReason: 'suspended' }],
    ['a missing post', json(missing, 404), { code: 'not_found', status: 404 }],
    ['a missing post under HTTP 200', json(missing), { code: 'not_found', status: 404 }],
    ['a protected post', json({ code: 401, status: null }, 401), { code: 'unavailable', unavailableReason: 'protected', status: 401 }],
    // Not about the post, so the next source has to be asked. A protected post's answer says `code: 401` itself.
    ['a refusal of an app it can’t identify', json({ error: 'You must identify yourself' }, 401), { code: 'x_changed', status: 401 }],
    ['a rate limit', response(429, '', { 'Retry-After': '20' }), { code: 'rate_limited', retryAfterMs: 20_000 }],
    ['an outage', json({ code: 500, message: 'API_FAIL' }, 500), { code: 'network', status: 500 }],
    ['an outage page', response(502, '<html>Bad gateway</html>'), { code: 'network', status: 502 }],
    ['a refusal', response(403, 'Forbidden'), { code: 'x_changed', status: 403 }],
    ['a web page', response(200, '<html>Just a moment…</html>'), { code: 'x_changed', status: 200 }],
    ['nothing', response(200, ''), { code: 'x_changed', status: 200 }],
  ])('reads %s', async (_, answer, expected) => {
    expect(await failureOf(load(answer).found)).toMatchObject(expected);
  });
});
