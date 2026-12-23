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
import { createXClient } from '@/engine/client';
import { classifyTombstone, cleanTombstoneText, EngineError } from '@/engine/errors';
import type { ResponseLike } from '@/engine/http';
import { createMockClient, MOCK_SCENARIOS } from '@/engine/mock';
import { normalizePost } from '@/engine/normalize';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const { readdirSync }: { readdirSync(directory: string): string[] } = nodeRequire('node:fs');
const { dirname }: { dirname(file: string): string } = nodeRequire('node:path');

/** What the app must never say: it has no accounts and never asks anyone to log in or sign up. */
const MENTIONS_LOGIN = /log ?in|sign ?in|sign ?up/i;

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

describe('cleanTombstoneText', () => {
  it('removes the "Learn more" link text and extra whitespace', () => {
    expect(cleanTombstoneText('This Post is from a suspended account.  \n Learn more')).toBe('This Post is from a suspended account.');
  });

  it.each([
    "To view this media, you'll need to log in to X.",
    'Log in to see it.',
    'Login required.',
    'Please log-in first!',
    'Logged in users can see this.',
    'Sign in to view this Post.',
    'Sign up for X to see more?',
    'Already signed up?',
    'Create an account to continue.',
    'Create an X account to see this Post.',
    'Create account.',
    'Join X today to see it.',
  ])('drops "%s"', (prompt) => {
    expect(cleanTombstoneText(`Age-restricted adult content. ${prompt} Learn more`)).toBe('Age-restricted adult content.');
  });

  it('returns nothing when only a login prompt is left', () => {
    expect(cleanTombstoneText("You'll need to log in to X to view this Post. Learn more")).toBe('');
  });

  it('keeps sentences that only look similar', () => {
    const text = 'This Post is from a blog in Spain. The design in it was removed.';
    expect(cleanTombstoneText(text)).toBe(text);
    const accounts = 'This Post is from an account that no longer exists. The account was created and then removed.';
    expect(cleanTombstoneText(accounts)).toBe(accounts);
  });

  it('leaves classification to the raw text', () => {
    expect(classifyTombstone('Log in to see this age-restricted content.')).toBe('age_restricted');
  });
});

describe('user-facing errors never mention logging in', () => {
  async function rejection(promise: Promise<unknown>): Promise<unknown> {
    try {
      await promise;
    } catch (error) {
      return error;
    }
    throw new Error('expected a rejection');
  }

  function expectNoLogin(error: unknown) {
    expect(error).toBeInstanceOf(EngineError);
    const { message, xReason } = error as EngineError;
    expect(message).not.toMatch(MENTIONS_LOGIN);
    expect(xReason ?? '').not.toMatch(MENTIONS_LOGIN);
  }

  it.each(FIXTURES)('fixture %s', (_name, raw) => {
    try {
      normalizePost(raw, '1');
    } catch (error) {
      expectNoLogin(error);
    }
  });

  it('checks every fixture there is', () => {
    const directory = dirname(nodeRequire.resolve('../__fixtures__/README.md'));
    const files = readdirSync(directory).filter((file) => file.endsWith('.json'));
    expect(FIXTURES.map(([name]) => `${name}.json`).sort()).toEqual(files.sort());
  });

  it('covers the age-restricted tombstone, whose X text asks to log in', () => {
    expect(tombstoneAge.tombstone.text.text).toMatch(MENTIONS_LOGIN);
  });

  it.each(MOCK_SCENARIOS.map((scenario) => [scenario.id, scenario.label] as const))('mock scenario %s (%s)', async (id) => {
    const client = createMockClient({ sleep: async () => {} });
    await client.getPost(id).catch(expectNoLogin);
    await client.resolveShortLink('https://t.co/broken').catch(expectNoLogin);
  });

  it.each([301, 400, 401, 403, 404, 410, 418, 429, 500, 503])('real client, HTTP %d', async (status) => {
    const answer: ResponseLike = { ok: false, status, url: undefined, headers: { get: () => null }, text: async () => '' };
    const openPage = async () => JSON.stringify({ status, body: '' });
    const client = createXClient({ fetch: async () => answer, openPage });
    expectNoLogin(await rejection(client.getPost('1')));
    expectNoLogin(await rejection(client.resolveShortLink('https://t.co/abc')));
  });
});
