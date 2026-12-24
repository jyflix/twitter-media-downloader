/**
 * Does X still work? (`npm run check:x`)
 *
 * The app's own engine loads real public posts from the real services, and fetches the start of every file it would
 * download. "The app" is what users get; the sections after it say how each source is doing on its own, so one that has
 * stopped working shows up while the others still cover for it.
 *
 * Needs a network and Playwright's Chromium, which stands in for the phone's web view.
 */
import { type Browser, type BrowserContext, chromium, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createXClient } from '@/engine/client';
import { isEngineError } from '@/engine/errors';
import type { FetchLike, HttpOptions } from '@/engine/http';
import { EMBED_PAGE_SCRIPT, embedPageSource, embedPageUrl, type HiddenPage, type OpenPage } from '@/engine/sources/embed-page';
import { fxTwitterSource } from '@/engine/sources/fxtwitter';
import type { PostSource } from '@/engine/sources/source';
import { vxTwitterSource } from '@/engine/sources/vxtwitter';
import type { Media, Post } from '@/engine/types';

/** Posts of organizations, and X's very first post, chosen to stay up. */
const POSTS: { what: string; id: string; handle: string; media: Media['type'][] }[] = [
  { what: 'a video', id: '1732824684683784516', handle: 'SpaceX', media: ['video'] },
  { what: 'two videos in a card', id: '1578401165338976258', handle: 'primevideouk', media: ['video', 'video'] },
  { what: 'a GIF', id: '2131513609939272163', handle: 'NASA', media: ['gif'] },
  { what: 'three photos', id: '1845258780788834795', handle: 'XDevelopers', media: ['photo', 'photo', 'photo'] },
  { what: 'a video and a photo', id: '1782199752874246406', handle: 'XDevelopers', media: ['video', 'photo'] },
  { what: 'a long post with a video', id: '2107952086193508716', handle: 'XDevelopers', media: ['video'] },
  { what: 'text only', id: '20', handle: 'jack', media: [] },
];
const SUSPENDED = '1866123456789012407';

/** What a source is known to leave out. VxTwitter has only one of the videos in a card, and is the last to be asked. */
const KNOWN_GAPS: Record<PostSource['name'], string[]> = { fxtwitter: [], embed: [], vxtwitter: ['two videos in a card'] };

const fetchLike: FetchLike = (url, init) => fetch(url, init);
const options: HttpOptions = { fetch: fetchLike };

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(() => browser?.close());

/** Opens a page with the app's script and calls `answered` with what it posts, as `HiddenPages` does on a phone. */
async function openIn(
  context: BrowserContext,
  { url, script }: Pick<HiddenPage, 'url' | 'script'>,
  answered: (message: string) => void,
): Promise<Page> {
  const page = await context.newPage();
  await page.exposeFunction('postToTheApp', answered);
  await page.addInitScript('window.ReactNativeWebView = { postMessage: function (text) { window.postToTheApp(text); } };');
  await page.addInitScript(script);
  await page.goto(url, { waitUntil: 'commit' });
  return page;
}

const openPage: OpenPage = async (hidden, signal) => {
  const context = await browser.newContext({ viewport: { width: 1, height: 1 } });
  try {
    return await new Promise<string>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('closed')));
      openIn(context, hidden, resolve).catch(reject);
    });
  } finally {
    await context.close();
  }
};

/** The file a save would download first, and the size the app shows for it. A photo's isn't asked for. */
function bestFile(media: Media): { url: string; bytes?: number } {
  if (media.type === 'photo') return { url: media.url };
  return media.type === 'gif' ? media.variant : (media.variants[0] ?? { url: '' });
}

/** Checks that every file of a post can be downloaded and is as big as the app says, by fetching its first bytes. */
async function expectFiles(post: Post) {
  await Promise.all(
    post.media.map(async (media) => {
      const { url, bytes } = bestFile(media);
      const response = await fetch(url, { headers: { Range: 'bytes=0-1023' } });
      expect(response.ok, `HTTP ${response.status} for ${url}`).toBe(true);
      if (media.type !== 'photo') expect(response.headers.get('content-range')).toBe(`bytes 0-1023/${bytes}`);
      expect(response.headers.get('content-type')).toMatch(media.type === 'photo' ? /^image\// : /^video\/mp4/);
      expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(0);
    }),
  );
}

const typesOf = (post: Post) => post.media.map(({ type }) => type);

describe('the app', () => {
  it.concurrent.each(POSTS)('loads $what, and its files', async ({ id, handle, media }) => {
    const client = createXClient({ ...options, openPage });
    const post = await client.getPost(id);
    expect(post).toMatchObject({ id, author: { handle } });
    expect(typesOf(post)).toEqual(media);
    await expectFiles((await client.withFileSizes?.(post)) ?? post);
  });

  it.concurrent('says why a post is gone', async () => {
    const failure = await createXClient({ ...options, openPage })
      .getPost(SUSPENDED)
      .catch((error: unknown) => error);
    expect(failure).toMatchObject({ code: 'unavailable', unavailableReason: 'suspended' });
  });

  it.concurrent.each(['t.co', 'pic.x.com', 'pic.twitter.com'])('follows a %s link', async (host) => {
    const target = await createXClient(options).resolveShortLink(`https://${host}/ffKnsVKwG4`);
    expect(target).toMatchObject({ kind: 'post', id: '1732824684683784516', handle: 'SpaceX', mediaIndex: 1 });
  });
});

describe.each([fxTwitterSource(options), embedPageSource(openPage), vxTwitterSource(options)])('$name on its own', (source) => {
  it.concurrent.each(POSTS)('loads $what', async ({ what, id, handle, media }) => {
    const { post } = await source.load(id, new AbortController().signal);
    expect(post).toMatchObject({ id, author: { handle } });
    if (KNOWN_GAPS[source.name].includes(what)) expect(post.media.length).toBeLessThan(media.length);
    else expect(typesOf(post)).toEqual(media);
  });

  it.concurrent('has no post for a suspended account', async () => {
    const failure = await source.load(SUSPENDED, new AbortController().signal).catch((error: unknown) => error);
    expect(isEngineError(failure) && failure.code).toMatch(/^(?:unavailable|x_changed)$/);
  });
});

describe('privacy', () => {
  /** What README and SECURITY.md say X's page contacts. */
  const DOCUMENTED = ['platform.twitter.com', 'cdn.syndication.twimg.com'];

  it.concurrent.each([
    ['a video', '1732824684683784516'],
    // The page draws emoji with pictures from yet another host.
    ['photos and emoji', '1845258780788834795'],
  ])('opens a page of X’s that contacts only the documented hosts, and leaves no cookies (%s)', async (_, id) => {
    const context = await browser.newContext();
    const hosts = new Set<string>();
    context.on('request', (request) => hosts.add(new URL(request.url()).host));
    const messages: string[] = [];
    const page = await openIn(context, { url: embedPageUrl(id), script: EMBED_PAGE_SCRIPT }, (message) => messages.push(message));
    await expect.poll(() => messages.length, { timeout: 15_000 }).toBe(1);
    // The app closes the page as soon as it has answered. The page would draw the post and report the visit after that.
    await page.waitForTimeout(3000);
    const cookies = await context.cookies();
    await context.close();
    expect([...hosts].sort()).toEqual([...DOCUMENTED].sort());
    expect(cookies).toEqual([]);
    expect(messages).toHaveLength(1);
  });

  it('opens it again when Android was late with the script', async () => {
    const context = await browser.newContext();
    try {
      const messages: string[] = [];
      const page = await context.newPage();
      await page.exposeFunction('postToTheApp', (message: string) => messages.push(message));
      await page.addInitScript('window.ReactNativeWebView = { postMessage: function (text) { window.postToTheApp(text); } };');
      const missed = page.waitForResponse(/\/tweet-result\?/);
      await page.goto(embedPageUrl('1732824684683784516'), { waitUntil: 'commit' });
      await missed;
      // From here on it's in time: the page that starts over has it from the beginning.
      await page.addInitScript(EMBED_PAGE_SCRIPT);
      await page.evaluate(EMBED_PAGE_SCRIPT);
      await expect.poll(() => messages.length, { timeout: 15_000 }).toBe(1);
      expect(messages[0]).toContain('"status":200');
    } finally {
      await context.close();
    }
  });
});
