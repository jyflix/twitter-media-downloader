/**
 * Demo client with scripted scenarios. Used by the web preview, by end-to-end screenshots and by
 * developers (EXPO_PUBLIC_ENGINE=mock) to reach every loading, success and error state on demand.
 *
 * Trigger a scenario with any post link whose id is one of `MOCK_SCENARIOS`, for example
 * https://x.com/demo/status/4040 for "post not found". Unknown ids load the default video.
 * A new scenario is one entry in `MOCK_SCENARIOS`: a fixture (optionally transformed, for example with a
 * URL mark via `markMedia`), a raw response that fails to normalize, or a scripted error (DESIGN.md 8.12).
 */
import broadcastCard from './__fixtures__/broadcast-card.json';
import gif from './__fixtures__/gif.json';
import linkCard from './__fixtures__/link-card.json';
import mediaUnavailable from './__fixtures__/media-unavailable.json';
import mixed from './__fixtures__/mixed-video-gif-photo.json';
import photos from './__fixtures__/photos-2.json';
import poll from './__fixtures__/poll.json';
import sensitiveNoMedia from './__fixtures__/sensitive-no-media.json';
import spaceCard from './__fixtures__/space-card.json';
import streamOnly from './__fixtures__/stream-only.json';
import textOnly from './__fixtures__/text-only.json';
import tombstoneAge from './__fixtures__/tombstone-age-restricted.json';
import tombstoneDeleted from './__fixtures__/tombstone-deleted.json';
import tombstoneOther from './__fixtures__/tombstone-other.json';
import tombstoneProtected from './__fixtures__/tombstone-protected.json';
import tombstoneSuspended from './__fixtures__/tombstone-suspended.json';
import tombstoneViolated from './__fixtures__/tombstone-violated.json';
import tombstoneWithheld from './__fixtures__/tombstone-withheld.json';
import quoted from './__fixtures__/video-in-quoted-post.json';
import spacex from './__fixtures__/video-landscape-spacex.json';
import square from './__fixtures__/video-multi2-square-primevideo.json';
import vertical from './__fixtures__/video-multi2-vertical-ctv.json';
import multi4 from './__fixtures__/video-multi4-ultima.json';
import { EngineError } from './errors';
import { parseInput } from './links';
import { normalizePost } from './normalize';
import { type RequestOptions, withSilentRetry, type XClient } from './syndication';
import type { Media, ParsedInput, Post } from './types';

/** Appended to media URLs of the "slow download" scenario; ignored by real HTTP clients. */
export const MOCK_SLOW_MARK = '#xvideo-mock-slow';
/** Host used by the "download fails" scenario. The .invalid TLD never resolves. */
export const MOCK_FAIL_HOST = 'download-fails.invalid';
/** Appended to the text of the "screen crash" scenario; `throwIfMockCrash` (src/core/dev-aids.ts) throws on it. */
export const MOCK_CRASH_MARK = '#xvideo-mock-crash';

type Outcome =
  | { kind: 'post'; fixture: unknown; latencyMs?: number; transform?: (post: Post) => Post }
  | { kind: 'raw'; fixture: unknown }
  | { kind: 'error'; error: () => EngineError; latencyMs?: number };

export interface MockScenario {
  id: string;
  label: string;
  outcome: Outcome;
}

/** The post with each media URL rewritten (`media` is the item the URL belongs to). */
function rewriteMediaUrls(post: Post, rewrite: (url: string, media: Media) => string): Post {
  const media = post.media.map((item): Media => {
    if (item.type === 'video') return { ...item, variants: item.variants.map((v) => ({ ...v, url: rewrite(v.url, item) })) };
    if (item.type === 'gif') return { ...item, variant: { ...item.variant, url: rewrite(item.variant.url, item) } };
    return { ...item, url: rewrite(item.url, item) };
  });
  return { ...post, media };
}

/** Appends `mark` to every media URL. The mock downloader and saver read these marks (DESIGN.md 8.12). */
function markMedia(mark: string): (post: Post) => Post {
  return (post) => rewriteMediaUrls(post, (url) => `${url}${mark}`);
}

/** `url` moved to `MOCK_FAIL_HOST`. */
function onFailHost(url: string): string {
  return url.replace(/^https:\/\/[^/]+/, `https://${MOCK_FAIL_HOST}`);
}

/** Appends `text` to the post, as plain text at the end. */
function appendText(post: Post, text: string): Post {
  return { ...post, text: `${post.text} ${text}`, segments: [...post.segments, { kind: 'text', text: ` ${text}` }] };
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
  { id: '1010', label: 'Sensitive video', outcome: { kind: 'post', fixture: spacex, transform: (post) => ({ ...post, sensitive: true }) } },
  {
    id: '1011',
    label: 'One photo',
    outcome: { kind: 'post', fixture: photos, transform: (post) => ({ ...post, media: post.media.slice(0, 1) }) },
  },
  {
    id: '1012',
    label: 'Two videos, one unavailable',
    outcome: {
      kind: 'post',
      fixture: vertical,
      transform: (post) => ({
        ...post,
        media: post.media.map((item): Media => (item.index === 2 ? { ...item, available: false, unavailableReason: 'Unavailable' } : item)),
      }),
    },
  },
  { id: '1013', label: 'Four slow videos', outcome: { kind: 'post', fixture: multi4, transform: markMedia(MOCK_SLOW_MARK) } },
  {
    id: '4040',
    label: 'Post not found',
    outcome: { kind: 'error', error: () => new EngineError('not_found', 'Post not found', { status: 404 }) },
  },
  { id: '4100', label: 'Protected posts', outcome: { kind: 'raw', fixture: tombstoneProtected } },
  { id: '4101', label: 'Suspended author', outcome: { kind: 'raw', fixture: tombstoneSuspended } },
  { id: '4102', label: 'Age-restricted', outcome: { kind: 'raw', fixture: tombstoneAge } },
  { id: '4103', label: 'Removed for breaking rules', outcome: { kind: 'raw', fixture: tombstoneViolated } },
  { id: '4104', label: 'Sensitive media hidden', outcome: { kind: 'raw', fixture: sensitiveNoMedia } },
  { id: '4105', label: 'Withheld in a country', outcome: { kind: 'raw', fixture: tombstoneWithheld } },
  { id: '4106', label: 'Deleted post', outcome: { kind: 'raw', fixture: tombstoneDeleted } },
  { id: '4107', label: 'Post not available', outcome: { kind: 'raw', fixture: tombstoneOther } },
  { id: '4200', label: 'Text only', outcome: { kind: 'raw', fixture: textOnly } },
  { id: '4201', label: 'Live broadcast', outcome: { kind: 'raw', fixture: broadcastCard } },
  { id: '4202', label: 'Link preview only', outcome: { kind: 'raw', fixture: linkCard } },
  { id: '4203', label: 'Poll', outcome: { kind: 'raw', fixture: poll } },
  { id: '4204', label: 'Space', outcome: { kind: 'raw', fixture: spaceCard } },
  { id: '4205', label: 'Stream-only video', outcome: { kind: 'raw', fixture: streamOnly } },
  {
    id: '4290',
    label: 'Rate limited',
    outcome: {
      kind: 'error',
      error: () => new EngineError('rate_limited', 'X is limiting requests', { status: 429, retryAfterMs: 30_000 }),
    },
  },
  {
    id: '4291',
    label: 'Rate limited for 3 minutes',
    outcome: {
      kind: 'error',
      error: () => new EngineError('rate_limited', 'X is limiting requests', { status: 429, retryAfterMs: 180_000 }),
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
    outcome: { kind: 'post', fixture: spacex, transform: (post) => rewriteMediaUrls(post, onFailHost) },
  },
  {
    id: '5003',
    label: 'Slow connection',
    outcome: { kind: 'post', fixture: spacex, latencyMs: 4000, transform: markMedia(MOCK_SLOW_MARK) },
  },
  {
    id: '5004',
    label: 'Offline',
    outcome: { kind: 'error', error: () => new EngineError('offline', "You're offline"), latencyMs: 300 },
  },
  {
    id: '5010',
    label: 'Unknown error',
    outcome: { kind: 'error', error: () => new EngineError('unknown', 'Something went wrong', { detail: 'mock' }) },
  },
  // Past both resolve hints (4 s and 7 s, DESIGN.md 9.3).
  { id: '5012', label: 'Slow resolve', outcome: { kind: 'post', fixture: spacex, latencyMs: 9000 } },
  {
    id: '5013',
    label: 'Resolve times out',
    outcome: {
      kind: 'error',
      error: () => new EngineError('network', 'X took too long to respond', { detail: 'timeout' }),
      latencyMs: 15_000,
    },
  },
  {
    id: '5014',
    label: 'X is having trouble',
    outcome: { kind: 'error', error: () => new EngineError('network', 'X is having trouble', { status: 503, detail: 'HTTP 503' }) },
  },
  { id: '9000', label: 'Screen crash', outcome: { kind: 'post', fixture: spacex, transform: (post) => appendText(post, MOCK_CRASH_MARK) } },
];

const BY_ID = new Map(MOCK_SCENARIOS.map((scenario) => [scenario.id, scenario]));
const BY_FIXTURE_ID = new Map<string, unknown>(
  [spacex, vertical, gif, photos, mixed, quoted, multi4, square].map((fixture) => [(fixture as { id_str: string }).id_str, fixture]),
);

/** Replacement images so demos never load X's CDN (thumbnails cycle per media item). */
export interface MockImages {
  thumbnails?: readonly string[];
  avatars?: readonly string[];
}

export interface MockClientOptions {
  /** Base latency for loading a post. Default 900 ms. */
  latencyMs?: number;
  images?: MockImages;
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

function pick(list: readonly string[] | undefined, seed: number, offset: number): string | undefined {
  return list?.length ? list[(seed + offset) % list.length] : undefined;
}

function withImages(post: Post, images: MockImages | undefined, seed: number): Post {
  if (!images) return post;
  const avatar = pick(images.avatars, seed, 0);
  const author = avatar ? { ...post.author, avatarUrl: avatar, avatarUrlLarge: avatar } : post.author;
  const media = post.media.map((item, i): Media => {
    const thumb = pick(images.thumbnails, seed, i);
    if (!thumb) return item;
    const next = { ...item, thumbnail: { small: thumb, medium: thumb, large: thumb } };
    return next.type === 'photo' ? { ...next, url: thumb } : next;
  });
  const quotedAvatar = pick(images.avatars, seed, 1);
  const mediaSource = post.mediaSource
    ? {
        ...post.mediaSource,
        author: { ...post.mediaSource.author, ...(quotedAvatar ? { avatarUrl: quotedAvatar, avatarUrlLarge: quotedAvatar } : {}) },
      }
    : undefined;
  return { ...post, author, media, mediaSource };
}

/** `error` with the avatar of its no-media preview replaced, so a demo's preview stays off X's CDN too. */
function withPreviewAvatar(error: unknown, avatar: string | undefined): unknown {
  if (!avatar || !(error instanceof EngineError) || !error.preview) return error;
  const { code, message, detail, xReason, unavailableReason, noMediaKind, status, retryAfterMs, preview, cause } = error;
  return new EngineError(code, message, {
    detail,
    xReason,
    unavailableReason,
    noMediaKind,
    status,
    retryAfterMs,
    cause,
    preview: { ...preview, author: { ...preview.author, avatarUrl: avatar } },
  });
}

function outcomeOf(id: string): Outcome {
  return BY_ID.get(id)?.outcome ?? { kind: 'post', fixture: BY_FIXTURE_ID.get(id) ?? spacex };
}

/**
 * What the mock client answers for post `id`, right away: the scenario's post, or its error thrown. Unknown ids give
 * the fixture with that real id, or the default video. Also used to seed the Library (src/core/dev-aids.ts).
 */
export function mockPost(id: string, images?: MockImages): Post {
  const outcome = outcomeOf(id);
  if (outcome.kind === 'error') throw outcome.error();
  const seed = Number(id.slice(-2)) || 0;
  let post: Post;
  try {
    post = normalizePost(outcome.fixture, id);
  } catch (error) {
    throw withPreviewAvatar(error, pick(images?.avatars, seed, 0));
  }
  const transformed = outcome.kind === 'post' && outcome.transform ? outcome.transform(post) : post;
  return withImages(transformed, images, seed);
}

export function createMockClient(options: MockClientOptions = {}): XClient {
  const sleep = options.sleep ?? abortableSleep;
  const baseLatency = options.latencyMs ?? 900;

  return {
    async getPost(id: string, requestOptions?: RequestOptions): Promise<Post> {
      const outcome = outcomeOf(id);
      const latency = 'latencyMs' in outcome && outcome.latencyMs !== undefined ? outcome.latencyMs : baseLatency;
      // Like the real client, a failed request may be repeated once without the user seeing it (DESIGN.md 8.11).
      return withSilentRetry(async () => {
        await sleep(latency, requestOptions?.signal);
        return mockPost(id, options.images);
      }, requestOptions?.silentRetry);
    },

    async resolveShortLink(url: string, requestOptions?: RequestOptions): Promise<ParsedInput> {
      return withSilentRetry(async () => {
        await sleep(Math.min(600, baseLatency), requestOptions?.signal);
        const path = url.replace(/^https?:\/\/[^/]+/i, '');
        if (/broken|404/i.test(path)) throw new EngineError('not_found', 'This short link is broken', { status: 404 });
        if (/^\/ext/i.test(path)) return parseInput('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
        if (/^\/profile/i.test(path)) return parseInput('https://x.com/SpaceX');
        return parseInput('https://x.com/SpaceX/status/1001');
      }, requestOptions?.silentRetry);
    },
  };
}
