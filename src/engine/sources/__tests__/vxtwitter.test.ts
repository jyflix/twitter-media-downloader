import { describe, expect, it } from 'vitest';
import failed from '@/engine/__fixtures__/sources/vxtwitter-failed.json';
import gif from '@/engine/__fixtures__/sources/vxtwitter-gif.json';
import poll from '@/engine/__fixtures__/sources/vxtwitter-poll.json';
import reply from '@/engine/__fixtures__/sources/vxtwitter-reply.json';
import video from '@/engine/__fixtures__/sources/vxtwitter-video.json';
import videoAndPhoto from '@/engine/__fixtures__/sources/vxtwitter-video-and-photo.json';
import { failureOf, json, network, response } from '@/engine/__tests__/network';
import type { ResponseLike } from '@/engine/http';
import { readVxTwitter, VXTWITTER_ENDPOINT, vxTwitterSource } from '@/engine/sources/vxtwitter';

const read = (answer: unknown) => readVxTwitter(answer, '1').post;

describe('readVxTwitter', () => {
  it('reads a video in its one quality', () => {
    expect(read(video)).toMatchObject({
      id: '1732824684683784516',
      url: 'https://x.com/SpaceX/status/1732824684683784516',
      author: { name: 'SpaceX', handle: 'SpaceX' },
      text: 'At dawn from the gateway to Mars, the launch of Starship’s second flight test',
      createdAt: '2023-12-07T18:09:33.000Z',
      media: [
        {
          type: 'video',
          mediaId: '1732820284301058052',
          durationMs: 114_322,
          width: 1920,
          height: 1080,
          variants: [{ label: '1080p', url: expect.stringMatching(/^https:\/\/video\.twimg\.com\/.*\.mp4/) }],
        },
      ],
    });
  });

  it('is never kept for the next time: another source has every quality', () => {
    expect([video, gif, poll].map((answer) => read(answer).provisional)).toEqual([true, true, true]);
  });

  it('leaves the last word on a sensitive post to X’s page, which may hide it', () => {
    expect(readVxTwitter({ ...video, possibly_sensitive: true }, '1').partial).toBe(true);
    expect(readVxTwitter(video, '1').partial).toBeUndefined();
  });

  it('leaves out the picture of a link preview', () => {
    const picture = { type: 'image', url: 'https://pbs.twimg.com/card_img/1/a?format=jpg&name=orig', size: { width: 800, height: 418 } };
    expect(read({ ...poll, media_extended: [picture] }).media).toEqual([]);
  });

  it('keeps videos and photos in the order of the post', () => {
    expect(read(videoAndPhoto).media).toMatchObject([
      { type: 'video', index: 1 },
      { type: 'photo', index: 2, url: expect.stringMatching(/\?format=jpg&name=orig$/) },
    ]);
  });

  it('marks up the links, mentions and hashtags, which come as plain text', () => {
    const post = read(gif);
    expect(post.media).toMatchObject([{ type: 'gif' }]);
    expect(post.segments.map(({ kind }) => kind)).toEqual(['text', 'mention', 'text', 'link']);
    const text = 'Hi @SpaceX, mail me@example.com or see https://example.com/a/very/long/path/to/a/page?x=1&y=2. #Mars <3 &amp;';
    const marked = read({ ...video, text, hashtags: ['Mars'] });
    expect(marked.segments).toEqual([
      { kind: 'text', text: 'Hi ' },
      { kind: 'mention', text: '@SpaceX', handle: 'SpaceX', url: 'https://x.com/SpaceX' },
      { kind: 'text', text: ', mail me@example.com or see ' },
      { kind: 'link', text: 'example.com/a/very/long/path/t…', url: 'https://example.com/a/very/long/path/to/a/page?x=1&y=2' },
      { kind: 'text', text: '. ' },
      { kind: 'hashtag', text: '#Mars', tag: 'Mars', url: 'https://x.com/hashtag/Mars' },
      { kind: 'text', text: ' <3 &amp;' },
    ]);
  });

  it('leaves out the names a reply starts with, and says who it answers', () => {
    expect(read(reply)).toMatchObject({ text: '', replyingTo: 'demo_reply_1', media: [{ type: 'gif' }] });
    expect(read({ ...reply, text: '@demo_reply_1 @SpaceX Thanks @NASA' }).text).toBe('Thanks @NASA');
    // Names at the start of a post that isn't a reply stay.
    expect(read({ ...video, text: '@NASA look' }).text).toBe('@NASA look');
  });

  it('reads the post a repost repeats, like the other sources do', () => {
    const repost = { ...gif, text: 'RT @SpaceX: At dawn', media_extended: [], retweet: video };
    expect(read(repost)).toMatchObject({ id: '1732824684683784516', author: { handle: 'SpaceX' }, media: [{ type: 'video' }] });
  });

  it('takes the media of a quoted post when the post has none', () => {
    expect(read({ ...poll, qrt: video })).toMatchObject({
      author: { handle: 'CAF_Online' },
      mediaSource: { author: { handle: 'SpaceX' } },
      media: [{ type: 'video' }],
    });
  });

  it('reads a post of text only', () => {
    expect(read(poll)).toMatchObject({ media: [], text: expect.stringContaining('trickery & finish') });
    expect(read({ ...poll, possibly_sensitive: true }).media).toEqual([]);
    expect(read({ ...video, possibly_sensitive: true }).sensitive).toBe(true);
  });

  it.each([undefined, null, 'text', [], {}, { error: 'nope' }])('rejects %j', async (answer) => {
    expect((await failureOf(Promise.resolve().then(() => read(answer)))).code).toBe('x_changed');
  });

  it('stays fast on a text made to be slow to read', () => {
    const started = performance.now();
    read({ ...reply, text: `${'@a '.repeat(40_000)}!` });
    read({ ...reply, text: '@a'.repeat(40_000) });
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('vxTwitterSource', () => {
  const ID = '1732824684683784516';
  const load = (answer: ResponseLike) => {
    const fetch = network({ [`${VXTWITTER_ENDPOINT}/${ID}`]: answer });
    return { fetch, found: vxTwitterSource({ fetch }).load(ID, new AbortController().signal) };
  };

  it('asks its public API, without cookies', async () => {
    const { fetch, found } = load(json(video));
    await expect(found).resolves.toMatchObject({ post: { id: ID } });
    expect(VXTWITTER_ENDPOINT).toBe('https://api.vxtwitter.com/i/status');
    expect(fetch).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ credentials: 'omit' }));
  });

  it.each([
    [
      'the page it answers any failure with',
      response(200, failed.body),
      { code: 'x_changed', detail: `vxtwitter: a page instead of ${ID}` },
    ],
    ['an outage', response(500, 'Internal Server Error'), { code: 'network', status: 500 }],
    ['a rate limit', response(429, ''), { code: 'rate_limited' }],
    ['a refusal', response(403, '<html>Just a moment…</html>'), { code: 'x_changed', status: 403 }],
  ])('reads %s', async (_, answer, expected) => {
    expect(await failureOf(load(answer).found)).toMatchObject(expected);
  });
});
