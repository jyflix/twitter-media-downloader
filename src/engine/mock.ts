/**
 * Demo client with scripted scenarios. The web preview, the end-to-end tests and developers (EXPO_PUBLIC_ENGINE=mock)
 * use it to reach every loading, success and error state on demand.
 *
 * Any post link whose id is in `MOCK_SCENARIOS` starts that scenario: https://x.com/demo/status/4040 is "post not
 * found". Unknown ids load the default video. docs/DESIGN.md 8.12 says what each scenario is for.
 *
 * What happens to a download is scripted by marks at the end of a media URL (./mock-marks.ts).
 *
 * Only builds with the mock engine contain this file and its posts: src/core/client.ts loads it.
 *
 * People see these posts in screenshots, so a post looks the same in every scenario, and in the web preview its demo
 * images fit its text and shape (`SCENES`, `AVATARS`).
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
import vertical from './__fixtures__/video-multi2-vertical.json';
import multi4 from './__fixtures__/video-multi4.json';
import type { XClient } from './client';
import { EngineError } from './errors';
import { abortableSleep, type RequestOptions, withSilentRetry } from './http';
import { parseInput } from './links';
import {
  MOCK_BYTES_MARK,
  MOCK_CRASH_MARK,
  MOCK_DENIED_MARK,
  MOCK_FAIL_HOST,
  MOCK_NOSPACE_ALL_MARK,
  MOCK_NOSPACE_MARK,
  MOCK_REFUSED_MARK,
  MOCK_SAVEFAIL_MARK,
  MOCK_SLOW_MARK,
  MOCK_STALL_MARK,
  MOCK_UNKNOWN_MARK,
} from './mock-marks';
import { normalizePost } from './normalize';
import type { Author, Media, ParsedInput, Post } from './types';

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

/** Appends `mark` to every media URL. */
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
  {
    id: '4041',
    label: 'Post not found, X not asked',
    outcome: { kind: 'error', error: () => new EngineError('not_found', 'Post not found', { status: 404, unsure: true }) },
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
  { id: '5005', label: 'Not enough space, 360p fits', outcome: { kind: 'post', fixture: spacex, transform: markMedia(MOCK_NOSPACE_MARK) } },
  {
    id: '5006',
    label: 'Not enough space at all',
    outcome: { kind: 'post', fixture: spacex, transform: markMedia(MOCK_NOSPACE_ALL_MARK) },
  },
  { id: '5007', label: 'Photos access off', outcome: { kind: 'post', fixture: spacex, transform: markMedia(MOCK_DENIED_MARK) } },
  { id: '5008', label: 'Photos refuses the file', outcome: { kind: 'post', fixture: spacex, transform: markMedia(MOCK_SAVEFAIL_MARK) } },
  {
    id: '5009',
    label: 'Four videos, one fails',
    outcome: {
      kind: 'post',
      fixture: multi4,
      transform: (post) => rewriteMediaUrls(post, (url, media) => (media.index === 3 ? onFailHost(url) : url)),
    },
  },
  {
    id: '5011',
    label: 'Download stalls, then continues',
    outcome: { kind: 'post', fixture: spacex, transform: markMedia(MOCK_STALL_MARK) },
  },
  // Longer than both "still looking" hints (4 s and 7 s) need.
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
  { id: '5015', label: 'Download refused', outcome: { kind: 'post', fixture: spacex, transform: markMedia(MOCK_REFUSED_MARK) } },
  {
    id: '5016',
    label: 'Transfer stops unexpectedly',
    outcome: { kind: 'post', fixture: spacex, transform: markMedia(MOCK_UNKNOWN_MARK) },
  },
  { id: '9000', label: 'Screen crash', outcome: { kind: 'post', fixture: spacex, transform: (post) => appendText(post, MOCK_CRASH_MARK) } },
];

const BY_ID = new Map(MOCK_SCENARIOS.map((scenario) => [scenario.id, scenario]));
const BY_FIXTURE_ID = new Map<string, unknown>(
  [spacex, vertical, gif, photos, mixed, quoted, multi4, square].map((fixture) => [(fixture as { id_str: string }).id_str, fixture]),
);

/**
 * Replacement images so demos never load X's CDN. `thumbnails` are square scenes; each one also exists cut to every
 * shape of `MOCK_IMAGE_CUTS`, next to it (`media-1.jpg`, `media-1-16x9.jpg`, …), and an item shows the cut of its
 * own aspect ratio.
 */
export interface MockImages {
  thumbnails?: readonly string[];
  avatars?: readonly string[];
}

/** The aspect ratios the demo scenes are cut to, besides the square original: every shape the fixtures' media have. */
export const MOCK_IMAGE_CUTS: readonly (readonly [number, number])[] = [
  [16, 9],
  [9, 16],
  [3, 2],
  [2, 3],
  [83, 45],
];

/** `url` with the cut's shape before its extension: `/demo/media-1.jpg` → `/demo/media-1-16x9.jpg`. */
function cutName(url: string, [width, height]: readonly [number, number]): string {
  return url.replace(/(\.[a-z0-9]+)?$/i, `-${width}x${height}$1`);
}

/** The cut of square scene `url` closest to `media`'s aspect ratio; the scene itself for a square item. */
function cutFor(url: string, media: Media): string {
  const distance = ([width, height]: readonly [number, number]) => Math.abs(Math.log(media.aspectRatio / (width / height)));
  const nearest = MOCK_IMAGE_CUTS.reduce<readonly [number, number]>((best, cut) => (distance(cut) < distance(best) ? cut : best), [1, 1]);
  return nearest[0] === nearest[1] ? url : cutName(url, nearest);
}

/** Every image the mock client can put in a post for `images`: each scene, its cuts, and each avatar. */
export function mockImageFiles(images: MockImages): string[] {
  const scenes = images.thumbnails ?? [];
  return [...scenes.flatMap((url) => [url, ...MOCK_IMAGE_CUTS.map((cut) => cutName(url, cut))]), ...(images.avatars ?? [])];
}

/**
 * The scene each fixture's media shows, by post id and media position, so its pictures fit its text. Indexes into
 * `MockImages.thumbnails`; in the web preview 0 is a glow over dark hills, 1 a sunset, 2 the sea, 3 an aurora, 4 a city at
 * night and 5 misty hills.
 */
const SCENES: Readonly<Record<string, readonly number[]>> = {
  '1732824684683784516': [0], // SpaceX: a launch at dawn
  '1866123456789012401': [1, 4], // Lisbon at golden hour, then after dark
  '1866123456789012345': [3], // the build passes
  '1866123456789012346': [1, 2], // golden hour over the harbor
  '1866123456789012347': [0, 1, 3], // liftoff, the booster coming home, the view from orbit
  '1866123456789012352': [4], // a night out, every week
  '1866123456789012402': [2, 5, 1, 3], // the bay, fog on the ridge, sunset, the aurora
  '1578401165338976258': [5, 1], // a new power will be forged
};

/**
 * Each author's avatar, by handle in lowercase, so an author looks the same everywhere, in error previews too.
 * Indexes into `MockImages.avatars`; other handles take one by their hash.
 */
const AVATARS: Readonly<Record<string, number>> = {
  spacex: 0,
  primevideouk: 1,
  devmood: 2,
  maralens: 1,
  orbitaldaily: 2,
  libbymarsh: 0,
  jonahreyes: 2,
  kaiflies: 1,
  inesonfoot: 0,
  samrivera: 1,
  devnotes: 1,
  mayachen: 0,
  launchclub: 2,
  orbitreplays: 2,
};

/** A stable number for `text`, which picks images for posts and authors without an entry above. */
function hash(text: string): number {
  let value = 0;
  for (let i = 0; i < text.length; i++) value = (value * 31 + text.charCodeAt(i)) >>> 0;
  return value;
}

function at(list: readonly string[] | undefined, index: number): string | undefined {
  return list?.length ? list[index % list.length] : undefined;
}

function avatarFor(images: MockImages | undefined, handle: string): string | undefined {
  return at(images?.avatars, AVATARS[handle.toLowerCase()] ?? hash(handle.toLowerCase()));
}

export interface MockClientOptions {
  /** Base latency for loading a post. Default 900 ms. */
  latencyMs?: number;
  /**
   * The web preview's demo images, put in place of X's. Only the web preview passes them, and its downloader only
   * simulates files, so with them every media URL also carries the size of its file (`MOCK_BYTES_MARK`).
   */
  images?: MockImages;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

/** `author` with avatar `url`, when there is one. */
function withAvatar(author: Author, url: string | undefined): Author {
  return url ? { ...author, avatarUrl: url, avatarUrlLarge: url } : author;
}

/** The post with its demo images: each item's scene cut to the item's shape (photos are that image), and avatars. */
function withImages(post: Post, images: MockImages | undefined): Post {
  if (!images) return post;
  const scenes = SCENES[post.id];
  const media = post.media.map((item, position): Media => {
    const scene = at(images.thumbnails, scenes?.[position] ?? hash(post.id) + position);
    if (!scene) return item;
    const image = cutFor(scene, item);
    const next = { ...item, thumbnail: { small: image, medium: image, large: image } };
    return next.type === 'photo' ? { ...next, url: image } : next;
  });
  const author = withAvatar(post.author, avatarFor(images, post.author.handle));
  const source = post.mediaSource;
  const mediaSource = source ? { ...source, author: withAvatar(source.author, avatarFor(images, source.author.handle)) } : undefined;
  return { ...post, author, media, mediaSource };
}

/** The post with a size for each video: bitrate × duration. Real posts get theirs from X's file server (`file-sizes.ts`). */
function withVideoSizes(post: Post): Post {
  const media = post.media.map((item): Media => {
    if (item.type !== 'video' || !item.durationMs) return item;
    const seconds = item.durationMs / 1000;
    return {
      ...item,
      variants: item.variants.map((variant) => ({ ...variant, bytes: Math.round((variant.bitrate * seconds) / 8) || undefined })),
    };
  });
  return { ...post, media };
}

/** Bytes per pixel of a typical file: a JPEG photo at about 1.6 bits per pixel, a GIF's short looping MP4 at 32. */
const PHOTO_BYTES_PER_PIXEL = 0.2;
const GIF_BYTES_PER_PIXEL = 4;

/** `url` with `MOCK_BYTES_MARK` for `bytes`; unchanged when the size is unknown. */
function withBytes(url: string, bytes: number | undefined): string {
  return bytes && bytes > 0 ? `${url}${MOCK_BYTES_MARK}${Math.round(bytes)}` : url;
}

/**
 * Every media URL of the post marked with the size of its file (`MOCK_BYTES_MARK`), for the web preview's downloader,
 * which only simulates the transfer. Native mock builds download X's real files, so they get no size marks.
 */
function withFileSizes(post: Post): Post {
  const media = post.media.map((item): Media => {
    const pixels = (item.width ?? 0) * (item.height ?? 0);
    if (item.type === 'video') {
      return { ...item, variants: item.variants.map((variant) => ({ ...variant, url: withBytes(variant.url, variant.bytes) })) };
    }
    if (item.type === 'gif') {
      const bytes = pixels * GIF_BYTES_PER_PIXEL;
      return { ...item, variant: { ...item.variant, url: withBytes(item.variant.url, bytes) } };
    }
    return { ...item, url: withBytes(item.url, pixels * PHOTO_BYTES_PER_PIXEL) };
  });
  return { ...post, media };
}

/** `error` with the avatar of its no-media preview replaced, so a demo's preview stays off X's CDN too. */
function withPreviewAvatar(error: unknown, images: MockImages | undefined): unknown {
  if (!(error instanceof EngineError) || !error.preview) return error;
  const avatar = avatarFor(images, error.preview.author.handle);
  if (!avatar) return error;
  const { code, message, preview } = error;
  return new EngineError(code, message, { ...error, preview: { ...preview, author: { ...preview.author, avatarUrl: avatar } } });
}

function outcomeOf(id: string): Outcome {
  return BY_ID.get(id)?.outcome ?? { kind: 'post', fixture: BY_FIXTURE_ID.get(id) ?? spacex };
}

/**
 * What the mock client answers for post `id`, right away: the scenario's post, or its error thrown. Unknown ids give
 * the fixture with that real id, or the default video.
 */
export function mockPost(id: string, images?: MockImages): Post {
  const outcome = outcomeOf(id);
  if (outcome.kind === 'error') throw outcome.error();
  let post: Post;
  try {
    post = withVideoSizes(normalizePost(outcome.fixture, id));
  } catch (error) {
    throw withPreviewAvatar(error, images);
  }
  const transformed = outcome.kind === 'post' && outcome.transform ? outcome.transform(post) : post;
  // Demo images mean the web preview (see `MockClientOptions.images`).
  return images ? withFileSizes(withImages(transformed, images)) : transformed;
}

export function createMockClient(options: MockClientOptions = {}): XClient {
  const sleep = options.sleep ?? abortableSleep;
  const baseLatency = options.latencyMs ?? 900;

  return {
    async getPost(id: string, requestOptions?: RequestOptions): Promise<Post> {
      const outcome = outcomeOf(id);
      const latency = 'latencyMs' in outcome && outcome.latencyMs !== undefined ? outcome.latencyMs : baseLatency;
      return withSilentRetry(async () => {
        await sleep(latency, requestOptions?.signal);
        return mockPost(id, options.images);
      }, requestOptions?.silentRetry);
    },

    async resolveShortLink(url: string, requestOptions?: RequestOptions): Promise<ParsedInput> {
      return withSilentRetry(async () => {
        await sleep(Math.min(600, baseLatency), requestOptions?.signal);
        const path = url.replace(/^https?:\/\/[^/]+/i, '');
        // The same detail as the real client's: the app tells a broken short link from a missing post by it.
        if (/broken|404/i.test(path)) {
          throw new EngineError('not_found', 'This short link is broken', { status: 404, detail: `short link ${url} (HTTP 404)` });
        }
        if (/^\/ext/i.test(path)) return parseInput('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
        if (/^\/profile/i.test(path)) return parseInput('https://x.com/SpaceX');
        return parseInput('https://x.com/SpaceX/status/1001');
      }, requestOptions?.silentRetry);
    },
  };
}
