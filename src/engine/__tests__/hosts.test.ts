/**
 * The app promises to contact only X's embed endpoint, its short-link hosts and its media servers (README, SECURITY.md).
 * The images and media in a normalized post are loaded by the app on its own (avatars, thumbnails, photos, videos), so
 * each one must be https on video.twimg.com or pbs.twimg.com (avatars: pbs.twimg.com only), whatever X's response holds.
 * Links are different: the post's, the profiles' and those in the text only open in the browser when tapped.
 */
import { describe, expect, it } from 'vitest';
import broadcastCard from '@/engine/__fixtures__/broadcast-card.json';
import gif from '@/engine/__fixtures__/gif.json';
import mediaUnavailable from '@/engine/__fixtures__/media-unavailable.json';
import mixed from '@/engine/__fixtures__/mixed-video-gif-photo.json';
import photos from '@/engine/__fixtures__/photos-2.json';
import sensitiveNoMedia from '@/engine/__fixtures__/sensitive-no-media.json';
import textOnly from '@/engine/__fixtures__/text-only.json';
import tombstoneAge from '@/engine/__fixtures__/tombstone-age-restricted.json';
import tombstoneProtected from '@/engine/__fixtures__/tombstone-protected.json';
import tombstoneSuspended from '@/engine/__fixtures__/tombstone-suspended.json';
import tombstoneViolated from '@/engine/__fixtures__/tombstone-violated.json';
import quoted from '@/engine/__fixtures__/video-in-quoted-post.json';
import spacex from '@/engine/__fixtures__/video-landscape-spacex.json';
import square from '@/engine/__fixtures__/video-multi2-square-primevideo.json';
import vertical from '@/engine/__fixtures__/video-multi2-vertical-ctv.json';
import multi4 from '@/engine/__fixtures__/video-multi4-ultima.json';
import { EngineError } from '@/engine/errors';
import { AVATAR_HOSTS, MEDIA_HOSTS } from '@/engine/media';
import { createMockClient, MOCK_FAIL_HOST, MOCK_SCENARIOS } from '@/engine/mock';
import { normalizePost } from '@/engine/normalize';
import type { Post } from '@/engine/types';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const { readdirSync }: { readdirSync(directory: string): string[] } = nodeRequire('node:fs');
const { dirname }: { dirname(file: string): string } = nodeRequire('node:path');

/** Every fixture in __fixtures__ (a test below fails when one is missing). */
const FIXTURES: Array<[string, unknown]> = [
  ['broadcast-card', broadcastCard],
  ['gif', gif],
  ['media-unavailable', mediaUnavailable],
  ['mixed-video-gif-photo', mixed],
  ['photos-2', photos],
  ['sensitive-no-media', sensitiveNoMedia],
  ['text-only', textOnly],
  ['tombstone-age-restricted', tombstoneAge],
  ['tombstone-protected', tombstoneProtected],
  ['tombstone-suspended', tombstoneSuspended],
  ['tombstone-violated', tombstoneViolated],
  ['video-in-quoted-post', quoted],
  ['video-landscape-spacex', spacex],
  ['video-multi2-square-primevideo', square],
  ['video-multi2-vertical-ctv', vertical],
  ['video-multi4-ultima', multi4],
];

/** Where a post holds links, which the app never loads. */
const LINK = /^(?:url|author\.profileUrl|mediaSource\.(?:url|author\.profileUrl)|segments\.\d+\.url)$/;
/** Where it holds display text. */
const TEXT = /(?:^|\.)text$/;
/** Where it holds avatars. */
const AVATAR = /^(?:mediaSource\.)?author\.avatarUrl(?:Large)?$/;
/** Where it holds the images and media the app loads. */
const MEDIA = /^media\.\d+\.(?:thumbnail\.(?:small|medium|large)|url|variants\.\d+\.url|variant\.url|hlsUrl)$/;

/** Every string in a value, with its path ("media.0.variants.1.url"). */
function strings(value: unknown, path = ''): Array<[string, string]> {
  if (typeof value === 'string') return [[path, value]];
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) => strings(child, path ? `${path}.${key}` : key));
}

/** Checks, with the platform's own URL parser, that `value` is https on one of `hosts` (no port, no user info). */
function expectOn(hosts: readonly string[], path: string, value: string) {
  const url = new URL(value);
  const origin = `${url.protocol}//${url.username || url.password ? `${url.username}:${url.password}@` : ''}${url.host}`;
  expect(
    hosts.map((host) => `https://${host}`),
    `${path} = ${value}`,
  ).toContain(origin);
}

/**
 * The URLs a post makes the app load, each checked against `mediaHosts` (avatars against pbs.twimg.com). Any other
 * field that holds a URL fails the test: a new kind of URL needs a rule here first.
 */
function loadedUrls(post: Post, mediaHosts: readonly string[] = MEDIA_HOSTS): string[] {
  const loaded: string[] = [];
  for (const [path, value] of strings(post)) {
    if (LINK.test(path) || TEXT.test(path)) continue;
    if (AVATAR.test(path)) expectOn(AVATAR_HOSTS, path, value);
    else if (MEDIA.test(path)) {
      // An empty thumbnail means none; the UI shows a placeholder.
      if (value === '' && path.includes('.thumbnail.')) continue;
      expectOn(mediaHosts, path, value);
    } else {
      expect(value, `${path} holds a URL`).not.toMatch(/:\/\/|^\/\//);
      continue;
    }
    loaded.push(value);
  }
  return loaded;
}

/** The post a raw response gives, or undefined when it's an error (which carries no URLs to load). */
function normalized(raw: unknown): Post | undefined {
  try {
    return normalizePost(raw, '1');
  } catch (error) {
    expect(error).toBeInstanceOf(EngineError);
    return undefined;
  }
}

/** Places X's media could be moved to, or that a response could point at. */
const ELSEWHERE = [
  'https://abs.twimg.com',
  'https://ton.twimg.com',
  'http://pbs.twimg.com',
  'http://video.twimg.com',
  '//pbs.twimg.com',
  'https://pbs.twimg.com.evil.example',
  'https://video.twimg.com@evil.example',
  'https://pbs.twimg.com:8443',
  'https://evil.example',
];

/** `raw` with each URL on `origin` (https://pbs.twimg.com or https://video.twimg.com) moved to `elsewhere`. */
function moved(raw: unknown, origin: string, elsewhere: string): unknown {
  return JSON.parse(JSON.stringify(raw), (_key, value: unknown) =>
    typeof value === 'string' && value.startsWith(`${origin}/`) ? elsewhere + value.slice(origin.length) : value,
  );
}

/** `raw` with each avatar moved to `elsewhere`. */
function movedAvatars(raw: unknown, elsewhere: string): unknown {
  return JSON.parse(JSON.stringify(raw), (key, value: unknown) =>
    key === 'profile_image_url_https' && typeof value === 'string' ? value.replace(/^https:\/\/[^/]+/, elsewhere) : value,
  );
}

const instant = async () => {};

describe('the URLs a post makes the app load', () => {
  it('lists every fixture there is', () => {
    const directory = dirname(nodeRequire.resolve('../__fixtures__/README.md'));
    const files = readdirSync(directory).filter((file) => file.endsWith('.json'));
    expect(FIXTURES.map(([name]) => `${name}.json`).sort()).toEqual(files.sort());
  });

  it.each(FIXTURES)('are all on X’s media servers: fixture %s', (_name, raw) => {
    const post = normalized(raw);
    if (post) expect(loadedUrls(post).length).toBeGreaterThan(0);
  });

  it.each(ELSEWHERE)('never come from %s, wherever X puts it', (elsewhere) => {
    for (const [name, raw] of FIXTURES) {
      for (const origin of ['https://pbs.twimg.com', 'https://video.twimg.com']) {
        const post = normalized(moved(raw, origin, elsewhere));
        // A post still comes through when what moved was only an avatar or a thumbnail.
        if (post)
          expect(
            loadedUrls(post).filter((url) => url.startsWith(elsewhere)),
            name,
          ).toEqual([]);
      }
      const everything = moved(moved(raw, 'https://pbs.twimg.com', elsewhere), 'https://video.twimg.com', elsewhere);
      expect(normalized(everything), `${name}: nothing left to show`).toBeUndefined();
    }
  });

  it.each(ELSEWHERE)('leave out avatars on %s, keeping the post', (elsewhere) => {
    for (const [name, raw] of FIXTURES) {
      const before = normalized(raw);
      const after = normalized(movedAvatars(raw, elsewhere));
      expect(after === undefined, name).toBe(before === undefined);
      if (!after) continue;
      expect(after.author.avatarUrl, name).toBeUndefined();
      expect(after.author.avatarUrlLarge, name).toBeUndefined();
      expect(after.mediaSource?.author.avatarUrl, name).toBeUndefined();
      expect(after.media, name).toEqual(before?.media);
    }
  });

  it.each(MOCK_SCENARIOS.map((scenario) => [scenario.id, scenario.label] as const))(
    'are all on X’s media servers in mock scenario %s (%s)',
    async (id) => {
      // "Download fails midway" points its videos at a name under .invalid, which is reserved and never resolves (RFC 6761).
      const hosts = id === '5002' ? [...MEDIA_HOSTS, MOCK_FAIL_HOST] : MEDIA_HOSTS;
      expect(MOCK_FAIL_HOST.endsWith('.invalid')).toBe(true);
      try {
        const post = await createMockClient({ sleep: instant }).getPost(id);
        expect(loadedUrls(post, hosts).length).toBeGreaterThan(0);
      } catch (error) {
        expect(error).toBeInstanceOf(EngineError);
      }
    },
  );

  it('are local placeholders or on X’s media servers in the web preview', async () => {
    const demo = (name: string) => `/demo/${name}`;
    const client = createMockClient({ sleep: instant, images: { thumbnails: [demo('media-1.jpg')], avatars: [demo('avatar-1.png')] } });
    for (const { id } of MOCK_SCENARIOS) {
      const post = await client.getPost(id).catch(() => undefined);
      for (const [path, value] of strings(post)) {
        if (!LINK.test(path) && !TEXT.test(path) && !value.startsWith('/demo/') && /:\/\//.test(value)) {
          expectOn(id === '5002' ? [...MEDIA_HOSTS, MOCK_FAIL_HOST] : MEDIA_HOSTS, path, value);
        }
      }
    }
  });
});
