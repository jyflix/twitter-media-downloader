/**
 * Demo client with scripted scenarios. Used by the web preview, by end-to-end screenshots and by
 * developers (EXPO_PUBLIC_ENGINE=mock) to reach every loading, success and error state on demand.
 *
 * Trigger a scenario with any post link whose id is one of `MOCK_SCENARIOS`, for example
 * https://x.com/demo/status/4040 for "post not found". Unknown ids load the default video.
 */
import broadcastCard from './__fixtures__/broadcast-card.json';
import gif from './__fixtures__/gif.json';
import mediaUnavailable from './__fixtures__/media-unavailable.json';
import mixed from './__fixtures__/mixed-video-gif-photo.json';
import photos from './__fixtures__/photos-2.json';
import sensitiveNoMedia from './__fixtures__/sensitive-no-media.json';
import textOnly from './__fixtures__/text-only.json';
import tombstoneAge from './__fixtures__/tombstone-age-restricted.json';
import tombstoneProtected from './__fixtures__/tombstone-protected.json';
import tombstoneSuspended from './__fixtures__/tombstone-suspended.json';
import tombstoneViolated from './__fixtures__/tombstone-violated.json';
import quoted from './__fixtures__/video-in-quoted-post.json';
import spacex from './__fixtures__/video-landscape-spacex.json';
import square from './__fixtures__/video-multi2-square-primevideo.json';
import vertical from './__fixtures__/video-multi2-vertical-ctv.json';
import multi4 from './__fixtures__/video-multi4-ultima.json';
import { EngineError } from './errors';
import { parseInput } from './links';
import { normalizePost } from './normalize';
import type { RequestOptions, XClient } from './syndication';
import type { Media, ParsedInput, Post } from './types';

/** Appended to media URLs of the "slow download" scenario; ignored by real HTTP clients. */
export const MOCK_SLOW_MARK = '#xvideo-mock-slow';
/** Host used by the "download fails" scenario. The .invalid TLD never resolves. */
export const MOCK_FAIL_HOST = 'download-fails.invalid';

type Outcome =
  | { kind: 'post'; fixture: unknown; latencyMs?: number; transform?: (post: Post) => Post }
  | { kind: 'raw'; fixture: unknown }
  | { kind: 'error'; error: () => EngineError; latencyMs?: number };

export interface MockScenario {
  id: string;
  label: string;
  outcome: Outcome;
}

function rewriteMediaUrls(post: Post, rewrite: (url: string) => string): Post {
  const media = post.media.map((item): Media => {
    if (item.type === 'video') return { ...item, variants: item.variants.map((v) => ({ ...v, url: rewrite(v.url) })) };
    if (item.type === 'gif') return { ...item, variant: { ...item.variant, url: rewrite(item.variant.url) } };
    return { ...item, url: rewrite(item.url) };
  });
  return { ...post, media };
}

export const MOCK_SCENARIOS: MockScenario[] = [
  { id: '1001', label: 'Video, landscape 1080p', outcome: { kind: 'post', fixture: spacex } },
  { id: '1002', label: 'Two vertical videos', outcome: { kind: 'post', fixture: vertical } },
  { id: '1003', label: 'GIF', outcome: { kind: 'post', fixture: gif } },
  { id: '1004', label: 'Two photos', outcome: { kind: 'post', fixture: photos } },
  { id: '1005', label: 'Video, GIF and photo', outcome: { kind: 'post', fixture: mixed } },
  { id: '1006', label: 'Video inside a quoted post', outcome: { kind: 'post', fixture: quoted } },
  { id: '1007', label: 'Four videos', outcome: { kind: 'post', fixture: multi4 } },
  { id: '1008', label: 'Two square videos', outcome: { kind: 'post', fixture: square } },
  { id: '1009', label: 'Media disabled by X', outcome: { kind: 'raw', fixture: mediaUnavailable } },
  {
    id: '4040',
    label: 'Post not found',
    outcome: { kind: 'error', error: () => new EngineError('not_found', 'Post not found', { status: 404 }) },
  },
  { id: '4100', label: 'Protected account', outcome: { kind: 'raw', fixture: tombstoneProtected } },
  { id: '4101', label: 'Suspended account', outcome: { kind: 'raw', fixture: tombstoneSuspended } },
  { id: '4102', label: 'Age-restricted', outcome: { kind: 'raw', fixture: tombstoneAge } },
  { id: '4103', label: 'Removed for breaking rules', outcome: { kind: 'raw', fixture: tombstoneViolated } },
  { id: '4104', label: 'Sensitive media hidden', outcome: { kind: 'raw', fixture: sensitiveNoMedia } },
  { id: '4200', label: 'Text only', outcome: { kind: 'raw', fixture: textOnly } },
  { id: '4201', label: 'Live broadcast', outcome: { kind: 'raw', fixture: broadcastCard } },
  {
    id: '4290',
    label: 'Rate limited',
    outcome: {
      kind: 'error',
      error: () => new EngineError('rate_limited', 'X is limiting requests', { status: 429, retryAfterMs: 30_000 }),
    },
  },
  {
    id: '5000',
    label: 'Network error',
    outcome: { kind: 'error', error: () => new EngineError('network', "Couldn't reach X", { detail: 'mock' }), latencyMs: 2500 },
  },
  {
    id: '5001',
    label: 'X changed something',
    outcome: { kind: 'error', error: () => new EngineError('x_changed', 'Unexpected response from X', { detail: 'mock' }) },
  },
  {
    id: '5002',
    label: 'Download fails midway',
    outcome: {
      kind: 'post',
      fixture: spacex,
      transform: (post) => rewriteMediaUrls(post, (url) => url.replace(/^https:\/\/[^/]+/, `https://${MOCK_FAIL_HOST}`)),
    },
  },
  {
    id: '5003',
    label: 'Slow connection',
    outcome: {
      kind: 'post',
      fixture: spacex,
      latencyMs: 4000,
      transform: (post) => rewriteMediaUrls(post, (url) => `${url}${MOCK_SLOW_MARK}`),
    },
  },
  {
    id: '5004',
    label: 'Offline',
    outcome: { kind: 'error', error: () => new EngineError('offline', "You're offline"), latencyMs: 300 },
  },
];

const BY_ID = new Map(MOCK_SCENARIOS.map((scenario) => [scenario.id, scenario]));
const BY_FIXTURE_ID = new Map<string, unknown>(
  [spacex, vertical, gif, photos, mixed, quoted, multi4, square].map((fixture) => [(fixture as { id_str: string }).id_str, fixture]),
);

export interface MockClientOptions {
  /** Base latency for loading a post. Default 900 ms. */
  latencyMs?: number;
  /** Replacement images so demos never load X's CDN (thumbnails cycle per media item). */
  images?: { thumbnails?: string[]; avatars?: string[] };
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new EngineError('cancelled', 'Cancelled'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new EngineError('cancelled', 'Cancelled'));
    }
    signal?.addEventListener('abort', onAbort);
  });
}

function withImages(post: Post, images: MockClientOptions['images'], seed: number): Post {
  if (!images) return post;
  const thumbs = images.thumbnails ?? [];
  const avatars = images.avatars ?? [];
  const pick = (list: string[], offset: number) => (list.length ? list[(seed + offset) % list.length] : undefined);
  const avatar = pick(avatars, 0);
  const author = avatar ? { ...post.author, avatarUrl: avatar, avatarUrlLarge: avatar } : post.author;
  const media = post.media.map((item, i): Media => {
    const thumb = pick(thumbs, i);
    if (!thumb) return item;
    const next = { ...item, thumbnail: { small: thumb, medium: thumb, large: thumb } };
    return next.type === 'photo' ? { ...next, url: thumb } : next;
  });
  const mediaSource = post.mediaSource
    ? {
        ...post.mediaSource,
        author: {
          ...post.mediaSource.author,
          ...(pick(avatars, 1) ? { avatarUrl: pick(avatars, 1), avatarUrlLarge: pick(avatars, 1) } : {}),
        },
      }
    : undefined;
  return { ...post, author, media, mediaSource };
}

export function createMockClient(options: MockClientOptions = {}): XClient {
  const sleep = options.sleep ?? abortableSleep;
  const baseLatency = options.latencyMs ?? 900;

  return {
    async getPost(id: string, requestOptions?: RequestOptions): Promise<Post> {
      const scenario = BY_ID.get(id);
      const outcome: Outcome = scenario?.outcome ?? { kind: 'post', fixture: BY_FIXTURE_ID.get(id) ?? spacex };
      const latency = 'latencyMs' in outcome && outcome.latencyMs !== undefined ? outcome.latencyMs : baseLatency;
      await sleep(latency, requestOptions?.signal);
      const seed = Number(id.slice(-2)) || 0;
      switch (outcome.kind) {
        case 'error':
          throw outcome.error();
        case 'raw':
          return withImages(normalizePost(outcome.fixture, id), options.images, seed);
        case 'post': {
          const post = normalizePost(outcome.fixture, id);
          return withImages(outcome.transform ? outcome.transform(post) : post, options.images, seed);
        }
      }
    },

    async resolveShortLink(url: string, requestOptions?: RequestOptions): Promise<ParsedInput> {
      await sleep(Math.min(600, baseLatency), requestOptions?.signal);
      const path = url.replace(/^https?:\/\/[^/]+/i, '');
      if (/broken|404/i.test(path)) throw new EngineError('not_found', 'This short link is broken', { status: 404 });
      if (/^\/ext/i.test(path)) return parseInput('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      if (/^\/profile/i.test(path)) return parseInput('https://x.com/SpaceX');
      return parseInput('https://x.com/SpaceX/status/1001');
    },
  };
}
