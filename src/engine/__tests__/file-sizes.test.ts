import { describe, expect, it, vi } from 'vitest';
import { createXClient } from '@/engine/client';
import { measureFiles } from '@/engine/file-sizes';
import type { FetchLike } from '@/engine/http';
import type { GifMedia, PhotoMedia, Post, VideoMedia, VideoVariant } from '@/engine/types';
import { network, response, silence } from './network';

const variant = (name: string, bytes?: number): VideoVariant => ({
  url: `https://video.twimg.com/${name}.mp4`,
  bitrate: 1,
  label: name,
  ...(bytes === undefined ? {} : { bytes }),
});
const base = { aspectRatio: 1, thumbnail: { small: '', medium: '', large: '' }, available: true };
const video = {
  ...base,
  type: 'video',
  key: '1:1',
  index: 1,
  mediaId: 'v',
  variants: [variant('1080p'), variant('720p')],
} satisfies VideoMedia;
const gif = { ...base, type: 'gif', key: '1:2', index: 2, mediaId: 'g', variant: variant('gif') } satisfies GifMedia;
const photo = {
  ...base,
  type: 'photo',
  key: '1:3',
  index: 3,
  mediaId: 'p',
  url: 'https://pbs.twimg.com/media/p.jpg',
  format: 'jpg',
} satisfies PhotoMedia;
const postWith = (...media: Post['media']) => ({ id: '1', media }) as Post;
const file = (bytes: number) => response(200, '', { 'Content-Length': String(bytes) });

/** Each video's sizes, a GIF's size, and nothing for a photo. */
const sizes = ({ media }: Post) =>
  media.map((item) =>
    item.type === 'video' ? item.variants.map(({ bytes }) => bytes) : item.type === 'gif' ? item.variant.bytes : 'photo',
  );

describe('measureFiles', () => {
  it('asks for the size of every video and GIF, never for the file', async () => {
    const fetch = network({
      [`HEAD ${video.variants[0]?.url}`]: file(21_234_567),
      [`HEAD ${video.variants[1]?.url}`]: file(11_000_000),
      [`HEAD ${gif.variant.url}`]: file(300_000),
    });
    const post = postWith(video, gif, photo);
    const sized = await measureFiles({ fetch }, post);
    expect(sizes(sized)).toEqual([[21_234_567, 11_000_000], 300_000, 'photo']);
    expect(fetch.mock.calls.map(([, init]) => [init?.method, init?.credentials])).toEqual(Array(3).fill(['HEAD', 'omit']));
    // The post it was given stays as it was.
    expect(sizes(post)).toEqual([[undefined, undefined], undefined, 'photo']);
  });

  it('hands on each size as it comes, so a slow answer doesn’t hold back the others', async () => {
    vi.useFakeTimers();
    try {
      const answerIn =
        (ms: number, bytes: number): FetchLike =>
        () =>
          new Promise((done) => setTimeout(() => done(file(bytes)), ms));
      const fetch = network({
        [`HEAD ${video.variants[0]?.url}`]: answerIn(80, 21_000_000),
        [`HEAD ${video.variants[1]?.url}`]: silence,
        [`HEAD ${gif.variant.url}`]: answerIn(500, 300_000),
      });
      const seen: ReturnType<typeof sizes>[] = [];
      const measuring = measureFiles({ fetch }, postWith(video, gif), undefined, (sized) => seen.push(sizes(sized)));
      await vi.advanceTimersByTimeAsync(600);
      expect(seen).toEqual([
        [[21_000_000, undefined], undefined],
        [[21_000_000, undefined], 300_000],
      ]);
      // The one that never answers is given up on.
      await vi.runAllTimersAsync();
      expect(sizes(await measuring)).toEqual(seen.at(-1));
      expect(seen).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves a size unknown that nobody tells', async () => {
    const answers = [
      response(200, ''),
      response(200, '', { 'Content-Length': '0' }),
      response(200, '', { 'Content-Length': 'many' }),
      response(403, 'no', { 'Content-Length': '2' }),
    ];
    for (const answer of answers) {
      const post = postWith(gif);
      expect(await measureFiles({ fetch: async () => answer }, post)).toBe(post);
    }
    const post = postWith(gif, photo);
    expect(await measureFiles({ fetch: () => Promise.reject(new TypeError('Network request failed')) }, post)).toBe(post);
  });

  it('asks only for what is missing', async () => {
    const fetch = vi.fn<FetchLike>(async () => file(5));
    const half = postWith({ ...video, variants: [variant('1080p', 9), variant('720p')] }, { ...gif, available: false });
    expect(sizes(await measureFiles({ fetch }, half))).toEqual([[9, 5], undefined]);
    expect(fetch).toHaveBeenCalledTimes(1);
    const whole = postWith({ ...gif, variant: variant('gif', 3) }, photo);
    expect(await measureFiles({ fetch }, whole)).toBe(whole);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('gives up when it takes too long, and at once when the caller cancels', async () => {
    vi.useFakeTimers();
    try {
      const post = postWith(gif);
      const slow = measureFiles({ fetch: silence }, post);
      await vi.runAllTimersAsync();
      expect(await slow).toBe(post);
      const controller = new AbortController();
      const cancelled = measureFiles({ fetch: silence }, post, controller.signal);
      controller.abort();
      expect(await cancelled).toBe(post);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is what the client offers', async () => {
    const client = createXClient({ fetch: network({ [`HEAD ${gif.variant.url}`]: file(300_000) }) });
    const sized = await client.withFileSizes?.(postWith(gif));
    expect(sized && sizes(sized)).toEqual([300_000]);
  });
});
