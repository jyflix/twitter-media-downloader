/**
 * Demo client with scripted scenarios. Used by the web preview, by end-to-end screenshots and by
 * developers (EXPO_PUBLIC_ENGINE=mock) to reach every loading, success and error state on demand.
 *
 * Trigger a scenario with any post link whose id is one of `MOCK_SCENARIOS`, for example
 * https://x.com/demo/status/4040 for "post not found". Unknown ids load the default video.
 * A new scenario is one entry in `MOCK_SCENARIOS`: a fixture (optionally transformed, for example with a
 * URL mark via `markMedia`), a raw response that fails to normalize, or a scripted error (DESIGN.md 8.12).
 *
 * People see these posts in screenshots, so each one looks the same in every scenario and agrees with itself
 * (16.2): the demo posts have invented authors and texts (`RETOUCH`), and in the web
 * preview the demo images are cut to each item's own aspect ratio and chosen to fit its text (`SCENES`, `AVATARS`),
 * and every media URL carries the size of its file (`MOCK_BYTES_MARK`).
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
import { TELEGRAM_FIXTURES, type TelegramFixture } from './__fixtures__/telegram';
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
import { EngineError } from './errors';
import { parseInput } from './links';
import { normalizePost } from './normalize';
import { type RequestOptions, withSilentRetry, type XClient } from './syndication';
import { isTelegramId, normalizeTelegramEmbed } from './telegram';
import type { Author, Media, ParsedInput, Post, TextSegment } from './types';

/** Appended to media URLs of the "slow download" scenario; ignored by real HTTP clients. */
export const MOCK_SLOW_MARK = '#xvideo-mock-slow';
/** Host used by the "download fails" scenario. The .invalid TLD never resolves. */
export const MOCK_FAIL_HOST = 'download-fails.invalid';
/** Appended to the text of the "screen crash" scenario; `throwIfMockCrash` (src/core/dev-aids.ts) throws on it. */
export const MOCK_CRASH_MARK = '#xvideo-mock-crash';

/*
 * Transfer marks (DESIGN.md 8.12), appended to media URLs like MOCK_SLOW_MARK. downloader.web.ts and saver.web.ts
 * read them, and so do the native downloader and saver in EXPO_PUBLIC_ENGINE=mock builds; src/core/downloads.ts
 * reads the space and "unknown" marks.
 */
/** The space check reports 70 MB free (5005). */
export const MOCK_NOSPACE_MARK = '#xvideo-mock-nospace';
/** The space check reports 5 MB free (5006). */
export const MOCK_NOSPACE_ALL_MARK = '#xvideo-mock-nospace-all';
/** Saving to Photos fails with `permission_denied`, `detail: 'blocked'` (5007). */
export const MOCK_DENIED_MARK = '#xvideo-mock-denied';
/** Saving to Photos fails with `save_failed`, every time (5008). */
export const MOCK_SAVEFAIL_MARK = '#xvideo-mock-savefail';
/** No bytes arrive for 6 s once the download reaches 30% (5011). */
export const MOCK_STALL_MARK = '#xvideo-mock-stall';
/** The server answers HTTP 403 before the first byte, every time (5015). */
export const MOCK_REFUSED_MARK = '#xvideo-mock-refused';
/** After the last byte, the download manager hits an unexpected error once, before the file moves (5016). */
export const MOCK_UNKNOWN_MARK = '#xvideo-mock-unknown';
/**
 * Followed by a byte count, the size of the file at a media URL (`#xvideo-mock-bytes-148161312`). In the web preview,
 * every media URL of a mock post carries one: a video variant's size estimate, or a typical size for a GIF or photo.
 * A finished simulated download comes to this size, so "Saved to Photos · 148 MB" agrees with the "148 MB" the Dock
 * showed (8.12).
 */
export const MOCK_BYTES_MARK = '#xvideo-mock-bytes-';

/** Free space the mock space check reports, in bytes (decimal megabytes, like `formatBytes`). */
const MOCK_FREE_SPACE: Readonly<Record<string, number>> = {
  [MOCK_NOSPACE_MARK]: 70_000_000,
  [MOCK_NOSPACE_ALL_MARK]: 5_000_000,
};

/**
 * Whether `url` carries `mark`. Marks are whole fragments, so `#xvideo-mock-nospace` never matches a URL marked
 * `#xvideo-mock-nospace-all`.
 */
export function hasMockMark(url: string, mark: string): boolean {
  return url.split('#').slice(1).includes(mark.replace(/^#/, ''));
}

/** `url` without its marks: real requests never carry them. */
export function withoutMockMarks(url: string): string {
  const hash = url.indexOf('#xvideo-mock-');
  return hash === -1 ? url : url.slice(0, hash);
}

/**
 * `url` with the marks of `marked` it doesn't have yet. A fresh fetch of a scenario's post (Download again, a refused
 * URL) asks for the fixture's own id, which carries no marks, so the scenario would otherwise end there. A size mark
 * belongs to its own file and is never carried over: the fresh URL has its own.
 */
export function withMockMarksOf(marked: string, url: string): string {
  const bytes = MOCK_BYTES_MARK.slice(1);
  const marks = marked
    .split('#')
    .filter((fragment, index) => index > 0 && fragment.startsWith('xvideo-mock-') && !fragment.startsWith(bytes));
  return marks.reduce((result, mark) => (hasMockMark(result, mark) ? result : `${result}#${mark}`), url);
}

/** The size of the file at `url`, from its first `MOCK_BYTES_MARK`; undefined when it has none. */
export function mockFileBytes(url: string): number | undefined {
  const fragment = url
    .split('#')
    .slice(1)
    .find((candidate) => candidate.startsWith(MOCK_BYTES_MARK.slice(1)));
  const bytes = Number(fragment?.slice(MOCK_BYTES_MARK.length - 1));
  return fragment && Number.isSafeInteger(bytes) && bytes > 0 ? bytes : undefined;
}

/** The free space the mock space check reports for a download of `url`; undefined when the device is measured. */
export function mockFreeSpace(url: string): number | undefined {
  const mark = Object.keys(MOCK_FREE_SPACE).find((candidate) => hasMockMark(url, candidate));
  return mark === undefined ? undefined : MOCK_FREE_SPACE[mark];
}

/** The failure the transfer marks script for a save to Photos of media from `url` (5007, 5008). */
export function mockSaveFailure(url: string | undefined): EngineError | undefined {
  if (!url) return undefined;
  if (hasMockMark(url, MOCK_DENIED_MARK)) return new EngineError('permission_denied', 'Photos access is off', { detail: 'blocked' });
  if (hasMockMark(url, MOCK_SAVEFAIL_MARK)) return new EngineError('save_failed', "Couldn't save to Photos", { detail: 'mock' });
  return undefined;
}

/** Whether `url` is on MOCK_FAIL_HOST (5002, 5009). */
export function isOnMockFailHost(url: string): boolean {
  return /^https?:\/\/([^/?#]+)/i.exec(url)?.[1]?.toLowerCase() === MOCK_FAIL_HOST;
}

/** `url` with MOCK_FAIL_HOST swapped for X's video server, which a device fetches before failing at 42% (8.12). */
export function offMockFailHost(url: string): string {
  return isOnMockFailHost(url) ? url.replace(/^(https?:\/\/)[^/?#]+/i, '$1video.twimg.com') : url;
}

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

type Persona = Pick<Author, 'name' | 'handle'>;

/**
 * The authors and texts of the made-up posts. The brands' own posts (SpaceX, Prime Video) keep their text.
 */
const RETOUCH: Readonly<Record<string, { author: Persona; text?: readonly TextSegment[]; quoted?: Persona }>> = {
  // Two vertical videos (1002, 1012). The post is made up.
  '1866123456789012401': {
    author: { name: 'Inês Duarte', handle: 'inesonfoot' },
    text: [
      { kind: 'text', text: 'Lisbon at golden hour, then after dark. Two walks from the same weekend 🌇 ' },
      { kind: 'hashtag', text: '#travel', tag: 'travel', url: 'https://x.com/hashtag/travel' },
    ],
  },
  // A video inside a quoted post (1006).
  '1866123456789012352': { author: { name: 'Libby Marsh', handle: 'libbymarsh' }, quoted: { name: 'Jonah Reyes', handle: 'jonahreyes' } },
  // Four short videos (1007, 1013, 5009).
  '1866123456789012402': {
    author: { name: 'Kai Moreno', handle: 'kaiflies' },
    text: [
      {
        kind: 'text',
        text: 'Four quick drone clips from this week: the bay, fog on the ridge, sunset over the hills and last night’s aurora 🌌',
      },
    ],
  },
};

/** `author` as `persona`, with the profile and avatar URLs that go with the new handle. */
function asPersona(author: Author, persona: Persona): Author {
  const rename = (url: string | undefined) => url?.replace(`/${author.handle}_`, `/${persona.handle}_`);
  return {
    ...author,
    ...persona,
    profileUrl: `https://x.com/${persona.handle}`,
    avatarUrl: rename(author.avatarUrl),
    avatarUrlLarge: rename(author.avatarUrlLarge),
  };
}

function retouched(post: Post): Post {
  const change = RETOUCH[post.id];
  if (!change) return post;
  const author = asPersona(post.author, change.author);
  const quoted = change.quoted;
  const mediaSource =
    post.mediaSource && quoted
      ? {
          ...post.mediaSource,
          url: `https://x.com/${quoted.handle}/status/${post.mediaSource.id}`,
          author: asPersona(post.mediaSource.author, quoted),
        }
      : post.mediaSource;
  const text = change.text ? { text: change.text.map((segment) => segment.text).join(''), segments: [...change.text] } : {};
  return { ...post, ...text, author, url: `https://x.com/${author.handle}/status/${post.id}`, mediaSource };
}

/**
 * The scene each fixture's media shows, by post id and media position, so a post looks the same in every scenario and
 * its pictures fit its text. Indexes into `MockImages.thumbnails`; in the web preview 0 is a glow over dark hills,
 * 1 a sunset, 2 the sea, 3 an aurora, 4 a city at night and 5 misty hills.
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
      return { ...item, variants: item.variants.map((variant) => ({ ...variant, url: withBytes(variant.url, variant.estimatedBytes) })) };
    }
    if (item.type === 'gif') {
      const bytes = item.variant.estimatedBytes ?? pixels * GIF_BYTES_PER_PIXEL;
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

/**
 * The Telegram demo posts, by post (any channel): Telegram's own channel's video, photo and text posts, saved from
 * t.me (src/engine/__fixtures__/telegram.ts). Try https://t.me/telegram/300. Post 404 is "post not found"; any other
 * post loads the video.
 */
export const MOCK_TELEGRAM_POSTS: Readonly<Record<string, { fixture: TelegramFixture; label: string }>> = {
  '300': { fixture: 'video', label: 'Telegram video' },
  '251': { fixture: 'videoWithBlurredCopy', label: 'Telegram vertical video' },
  '253': { fixture: 'photo', label: 'Telegram photo' },
  '250': { fixture: 'textWithLinkPreview', label: 'Telegram text only' },
  '404': { fixture: 'postNotFound', label: 'Telegram post not found' },
};

/** A Telegram demo post as the real client reads it; the video stands in for posts without a demo of their own. */
function mockTelegramPost(id: string): Post {
  const message = id.slice(id.lastIndexOf('/') + 1);
  const demo = MOCK_TELEGRAM_POSTS[message] ?? MOCK_TELEGRAM_POSTS['300'];
  const html = TELEGRAM_FIXTURES[demo?.fixture ?? 'video'];
  const fixtureId = demo?.fixture === 'postNotFound' ? id : `tg:telegram/${MOCK_TELEGRAM_POSTS[message] ? message : '300'}`;
  return normalizeTelegramEmbed(html, fixtureId);
}

/**
 * A Telegram video's file size for the web preview's downloader: about 2 Mbps for its length (Telegram's previews
 * give no size, so the real app shows none).
 */
function telegramFileSizes(post: Post): Post {
  return rewriteMediaUrls(post, (url, media) =>
    media.type === 'video' && media.durationMs ? withBytes(url, (media.durationMs / 1000) * 250_000) : url,
  );
}

function outcomeOf(id: string): Outcome {
  return BY_ID.get(id)?.outcome ?? { kind: 'post', fixture: BY_FIXTURE_ID.get(id) ?? spacex };
}

/**
 * What the mock client answers for post `id`, right away: the scenario's post, or its error thrown. Unknown ids give
 * the fixture with that real id, or the default video.
 */
export function mockPost(id: string, images?: MockImages): Post {
  if (isTelegramId(id)) {
    const post = mockTelegramPost(id);
    return images ? withFileSizes(telegramFileSizes(withImages(post, images))) : post;
  }
  const outcome = outcomeOf(id);
  if (outcome.kind === 'error') throw outcome.error();
  let post: Post;
  try {
    post = retouched(normalizePost(outcome.fixture, id));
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
      const outcome: Outcome = isTelegramId(id) ? { kind: 'post', fixture: spacex } : outcomeOf(id);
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
        // The real client's detail, which tells a broken short link from a missing post (8.2).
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
