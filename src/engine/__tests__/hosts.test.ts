/**
 * The app promises to contact only the hosts the README and SECURITY.md list: the ones it looks a post up with, X's
 * short-link hosts and X's media servers. The images and media in a normalized post are loaded by the app on its own
 * (avatars, thumbnails, photos, videos), so each one must be https on video.twimg.com or pbs.twimg.com (avatars:
 * pbs.twimg.com only), whatever a source answers.
 * Links are different: the post's, the profiles' and those in the text only open in the browser when tapped.
 */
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
import { AVATAR_HOSTS, MEDIA_HOSTS } from '@/engine/media';
import { createMockClient, MOCK_SCENARIOS } from '@/engine/mock';
import { MOCK_FAIL_HOST } from '@/engine/mock-marks';
import { normalizePost } from '@/engine/normalize';
import type { Post } from '@/engine/types';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const { readdirSync }: { readdirSync(directory: string): string[] } = nodeRequire('node:fs');
const { dirname }: { dirname(file: string): string } = nodeRequire('node:path');

/** Every fixture in __fixtures__ (a test below fails when one is missing). */
const FIXTURES: [string, unknown][] = [
  ['broadcast-card', broadcastCard],
  ['gif', gif],
  ['link-card', linkCard],
  ['media-unavailable', mediaUnavailable],
  ['mixed-video-gif-photo', mixed],
  ['photos-2', photos],
  ['poll', poll],
  ['sensitive-no-media', sensitiveNoMedia],
  ['space-card', spaceCard],
  ['stream-only', streamOnly],
  ['text-only', textOnly],
  ['tombstone-age-restricted', tombstoneAge],
  ['tombstone-deleted', tombstoneDeleted],
  ['tombstone-other', tombstoneOther],
  ['tombstone-protected', tombstoneProtected],
  ['tombstone-suspended', tombstoneSuspended],
  ['tombstone-violated', tombstoneViolated],
  ['tombstone-withheld', tombstoneWithheld],
  ['video-in-quoted-post', quoted],
  ['video-landscape-spacex', spacex],
  ['video-multi2-square-primevideo', square],
  ['video-multi2-vertical', vertical],
  ['video-multi4', multi4],
];

/** Where a post holds links, which the app never loads. */
const LINK = /^(?:url|author\.profileUrl|mediaSource\.(?:url|author\.profileUrl)|segments\.\d+\.url)$/;
/** Where it holds display text. */
const TEXT = /(?:^|\.)text$/;
/** Where it holds avatars. */
const AVATAR = /^(?:mediaSource\.)?author\.avatarUrl(?:Large)?$/;
/** Where it holds the images and media the app loads. */
const MEDIA = /^media\.\d+\.(?:thumbnail\.(?:small|medium|large)|url|variants\.\d+\.url|variant\.url|hlsUrl)$/;

/** Mock scenarios with media on MOCK_FAIL_HOST (8.12): 5002 every video, 5009 the third one. */
const ON_FAIL_HOST = new Set(['5002', '5009']);

/** Every string in a value, with its path ("media.0.variants.1.url"). */
function strings(value: unknown, path = ''): [string, string][] {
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

/** The post a raw response gives, or undefined when it's an error (whose only URL is a no-media preview's avatar). */
function normalized(raw: unknown): Post | undefined {
  try {
    return normalizePost(raw, '1');
  } catch (error) {
    expect(error).toBeInstanceOf(EngineError);
    return undefined;
  }
}

/** The error a raw response gives, or undefined when it's a post. */
function failure(raw: unknown): EngineError | undefined {
  try {
    normalizePost(raw, '1');
    return undefined;
  } catch (error) {
    expect(error).toBeInstanceOf(EngineError);
    return error as EngineError;
  }
}

/** Checks the one URL an error makes the app load: the avatar in the no-media preview (DESIGN.md 8.5). */
function expectPreviewAvatar(error: unknown, check: (avatar: string) => void) {
  const avatar = error instanceof EngineError ? error.preview?.author.avatarUrl : undefined;
  if (avatar !== undefined) check(avatar);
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
      // A post with media fails once all of it is elsewhere; a post of text only still opens, with nothing to load.
      if (normalized(raw)?.media.length) expect(normalized(everything), `${name}: nothing left to show`).toBeUndefined();
      else expect(normalized(everything)?.media ?? [], name).toEqual([]);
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

  it.each(FIXTURES)('load a no-media preview’s avatar only from pbs.twimg.com: fixture %s', (_name, raw) => {
    const error = failure(raw);
    if (error?.code === 'no_media') expect(error.preview?.author.avatarUrl).toBeDefined();
    expectPreviewAvatar(error, (avatar) => expectOn(AVATAR_HOSTS, 'preview.author.avatarUrl', avatar));
    for (const elsewhere of ELSEWHERE) {
      expect(failure(movedAvatars(raw, elsewhere))?.preview?.author.avatarUrl).toBeUndefined();
    }
  });

  it.each(MOCK_SCENARIOS.map((scenario) => [scenario.id, scenario.label] as const))(
    'are all on X’s media servers in mock scenario %s (%s)',
    async (id) => {
      // "Download fails midway" and "Four videos, one fails" point videos at a name under .invalid, which is reserved and
      // never resolves (RFC 6761).
      const hosts = ON_FAIL_HOST.has(id) ? [...MEDIA_HOSTS, MOCK_FAIL_HOST] : MEDIA_HOSTS;
      expect(MOCK_FAIL_HOST.endsWith('.invalid')).toBe(true);
      try {
        const post = await createMockClient({ sleep: instant }).getPost(id);
        expect(loadedUrls(post, hosts).length).toBeGreaterThan(0);
      } catch (error) {
        expect(error).toBeInstanceOf(EngineError);
        expectPreviewAvatar(error, (avatar) => expectOn(AVATAR_HOSTS, 'preview.author.avatarUrl', avatar));
      }
    },
  );

  it('are local placeholders or on X’s media servers in the web preview', async () => {
    const demo = (name: string) => `/demo/${name}`;
    const client = createMockClient({ sleep: instant, images: { thumbnails: [demo('media-1.jpg')], avatars: [demo('avatar-2.png')] } });
    for (const { id } of MOCK_SCENARIOS) {
      const post = await client.getPost(id).catch((error: unknown) => {
        expectPreviewAvatar(error, (avatar) => expect(avatar, `${id}: preview.author.avatarUrl`).toBe(demo('avatar-2.png')));
        return undefined;
      });
      for (const [path, value] of strings(post)) {
        if (!LINK.test(path) && !TEXT.test(path) && !value.startsWith('/demo/') && /:\/\//.test(value)) {
          expectOn(ON_FAIL_HOST.has(id) ? [...MEDIA_HOSTS, MOCK_FAIL_HOST] : MEDIA_HOSTS, path, value);
        }
      }
    }
  });
});
