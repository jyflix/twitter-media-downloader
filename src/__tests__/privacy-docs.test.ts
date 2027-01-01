/**
 * The privacy promises in the docs and the release notes, checked against what the engine contacts (the hosts it looks
 * posts up with, X's short-link hosts, one redirect at a time and never followed, and X's media servers) and against
 * what the app stores.
 */
import { describe, expect, it, vi } from 'vitest';
import { MAX_ITEMS, savedItem } from '@/core/history';
import { STORAGE_KEYS } from '@/core/persist';
import { createXClient } from '@/engine/client';
import type { FetchInit } from '@/engine/http';
import { parseInput } from '@/engine/links';
import { embedPageSource, type OpenPage } from '@/engine/sources/embed-page';
import { FXTWITTER_ENDPOINT } from '@/engine/sources/fxtwitter';
import { VXTWITTER_ENDPOINT } from '@/engine/sources/vxtwitter';
import { job, post, video } from '@/features/transfers/__tests__/fixtures';

// Only the names of the keys, and what the History keeps of a save, matter here.
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('@/core/downloads', () => ({ useDownloads: { subscribe: vi.fn() } }));

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const { readFileSync }: { readFileSync(file: string, encoding: 'utf8'): string } = nodeRequire('node:fs');
const path: { dirname(file: string): string; join(...parts: string[]): string } = nodeRequire('node:path');
const {
  spawnSync,
}: {
  spawnSync(command: string, args: string[], options: { cwd: string; encoding: 'utf8' }): { status: number | null; stdout: string };
} = nodeRequire('node:child_process');
const { execPath }: { execPath: string } = nodeRequire('node:process');

const ROOT = path.dirname(nodeRequire.resolve('../../package.json'));
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');

/** The addresses X has for its embed page. The web view may open no other. */
const EMBED_PAGE_HOSTS = ['platform.twitter.com', 'platform.x.com'];
/**
 * Where a post is looked up. X's embed page gets the post from the last one by itself; `npm run check:x` opens the real
 * page and fails when it contacts a host that isn't in the docs.
 */
const LOOKUP_HOSTS = [
  ...[FXTWITTER_ENDPOINT, VXTWITTER_ENDPOINT].map((url) => new URL(url).host),
  ...EMBED_PAGE_HOSTS,
  'cdn.syndication.twimg.com',
];
/** Short links are looked up on these hosts (the ones links.ts recognizes). */
const SHORT_LINK_HOSTS = ['t.co', 'pic.x.com', 'pic.twitter.com'];
/** X's media servers: the video and image URLs of a post. */
const MEDIA_HOSTS = ['video.twimg.com', 'pbs.twimg.com'];
const HOSTS = [...LOOKUP_HOSTS, ...SHORT_LINK_HOSTS, ...MEDIA_HOSTS].sort();

/** A Markdown section, from its heading to the next heading of the same or a higher level. */
function section(markdown: string, heading: string): string {
  const level = heading.indexOf(' ');
  const start = markdown.indexOf(`\n${heading}\n`);
  if (start === -1) throw new Error(`no "${heading}" section`);
  const next = new RegExp(`\\n#{1,${level}} `).exec(markdown.slice(start + heading.length + 2));
  return markdown.slice(start, next ? start + heading.length + 2 + next.index : undefined);
}

/** The host names written as code in a text. */
const hostsIn = (text: string) => [...new Set(Array.from(text.matchAll(/`([a-z0-9-]+(?:\.[a-z0-9-]+)+)`/g), (match) => match[1]))].sort();

/** Text with its line breaks and indents read as the single spaces Markdown renders. */
const flat = (text: string) => text.replace(/\s+/g, ' ');

/** Each "talks only to" claim, to the end of its paragraph or bullet, with the nested bullets or the table that follow. */
const claims = (text: string) => Array.from(text.matchAll(/talks only to[\s\S]*?(?=\n\n(?! *\|)|\n- |\n#|$)/g), (match) => flat(match[0]));

/** The release notes the Release workflow publishes for the first version. */
function releaseNotes(): string {
  const result = spawnSync(execPath, ['scripts/release-notes.mjs', '1.0.0', '--with-install'], { cwd: ROOT, encoding: 'utf8' });
  expect(result.status).toBe(0);
  return result.stdout;
}

/** A fetch that answers every request with a redirect to the Location `next` chooses, and records what was asked. */
function redirectingFetch(next: (url: string) => string) {
  const requests: { url: string; init?: FetchInit }[] = [];
  const fetch = async (url: string, init?: FetchInit) => {
    requests.push({ url, init });
    const location = next(url);
    return {
      ok: false,
      status: 301,
      url,
      headers: { get: (name: string) => (name.toLowerCase() === 'location' ? location : null) },
      text: async () => '',
    };
  };
  return { fetch, requests };
}

describe('privacy promises', () => {
  it('names the short-link hosts the engine looks up', () => {
    for (const host of SHORT_LINK_HOSTS) expect(parseInput(`https://${host}/AbC123`).kind).toBe('short_link');
  });

  it('names the addresses the web view may open for X’s embed page', async () => {
    let opened: Parameters<OpenPage>[0] | undefined;
    const openPage: OpenPage = async (page) => {
      opened = page;
      throw new Error('only its address matters here');
    };
    await expect(embedPageSource(openPage).load('1', new AbortController().signal)).rejects.toThrow();
    expect(opened?.sites).toEqual(EMBED_PAGE_HOSTS.map((host) => `https://${host}`));
    expect(EMBED_PAGE_HOSTS).toContain(new URL(opened?.url ?? '').host);
  });

  it('lists exactly the hosts the app talks to in the privacy policy, the README and SECURITY.md', () => {
    expect(hostsIn(section(read('PRIVACY.md'), '## Who the app talks to'))).toEqual(HOSTS);
    expect(hostsIn(section(read('README.md'), '## Privacy'))).toEqual(HOSTS);
    expect(hostsIn(section(read('SECURITY.md'), "## What X Downloader does and doesn't do"))).toEqual(HOSTS);
  });

  it('says everywhere what the app remembers: the history, the last 50 links, and that the tour was seen', () => {
    expect(Object.keys(STORAGE_KEYS)).toEqual(['clipboard', 'history', 'tour']);
    for (const text of [
      section(read('PRIVACY.md'), '## What stays on your phone'),
      section(read('README.md'), '## Privacy'),
      section(read('SECURITY.md'), "## What X Downloader does and doesn't do"),
      section(read('docs/PRODUCT.md'), '## Hard rules (non-negotiable)'),
    ]) {
      expect(flat(text)).toMatch(/\bhistory\b/i);
      expect(flat(text)).toMatch(new RegExp(`last ${MAX_ITEMS} (?:saved )?(?:items|files)`));
      expect(flat(text)).toMatch(/last 50 links/i);
      expect(flat(text)).toMatch(/\btour\b/);
      expect(flat(text)).toMatch(/\*\*Clear\*\*/);
    }
    for (const file of ['docs/ARCHITECTURE.md', 'docs/DESIGN.md']) {
      for (const key of Object.values(STORAGE_KEYS)) expect(read(file)).toContain(`\`${key}\``);
    }
  });

  it('names in the privacy policy everything the history keeps of a save', () => {
    const [clip] = post([video(1)]).media;
    const kept = savedItem(job(clip, { totalBytes: 1, assetId: 'content://media/1' }), { ...post([clip]), sensitive: true });
    const policy = flat(section(read('PRIVACY.md'), '## What stays on your phone'));
    const words: Record<Exclude<keyof typeof kept, 'id' | 'index' | 'total'>, RegExp> = {
      name: /who posted it/,
      handle: /who posted it/,
      url: /the post's link/,
      text: /link and text/,
      thumbnail: /the address of its picture/,
      type: /its type, length and size/,
      durationMs: /its type, length and size/,
      bytes: /its type, length and size/,
      savedAt: /when you saved it/,
      sensitive: /whether X marks the post as sensitive/,
      assetId: /which file in your gallery it is/,
      fileName: /which file in your gallery it is/,
    };
    const named = Object.keys(words);
    // What tells the items of a post apart says nothing about anyone.
    expect(Object.keys(kept).filter((key) => !named.includes(key))).toEqual(['id', 'index', 'total']);
    for (const pattern of Object.values(words)) expect(policy).toMatch(pattern);
  });

  it.each([
    ['README.md', () => read('README.md')],
    ['SECURITY.md', () => read('SECURITY.md')],
    ['CHANGELOG.md', () => read('CHANGELOG.md')],
    ['the release notes', releaseNotes],
  ])('says in %s that short links are looked up one hop at a time and never followed off X', (_, text) => {
    const found = claims(text());
    expect(found.length).toBeGreaterThan(0);
    for (const claim of found) {
      expect(hostsIn(claim)).toEqual(expect.arrayContaining(SHORT_LINK_HOSTS));
      expect(claim).toMatch(/one (?:hop|step|redirect) at a time/);
      expect(claim).toMatch(/never follow\w* (?:a link )?off X/);
    }
  });

  it('resolves short links one HEAD request at a time on the short-link hosts, without cookies, never requesting the post', async () => {
    const { fetch, requests } = redirectingFetch((url) =>
      url === 'https://t.co/AbC123' ? 'https://pic.x.com/DeF456' : 'https://x.com/someone/status/123/photo/1',
    );

    await expect(createXClient({ fetch }).resolveShortLink('https://t.co/AbC123')).resolves.toMatchObject({ kind: 'post', id: '123' });
    expect(requests.map((request) => request.url)).toEqual(['https://t.co/AbC123', 'https://pic.x.com/DeF456']);
    for (const { init } of requests) expect(init).toMatchObject({ method: 'HEAD', redirect: 'manual', credentials: 'omit' });

    const architecture = flat(section(read('docs/ARCHITECTURE.md'), '## The engine (`src/engine`)'));
    expect(hostsIn(architecture)).toEqual(expect.arrayContaining(SHORT_LINK_HOSTS));
    expect(architecture).toContain('Short links are resolved one hop at a time, at most 3: a `HEAD` request');
    expect(architecture).toContain("that doesn't follow the redirect (`redirect: 'manual'`)");
    expect(architecture).toContain('Resolving a link never contacts x.com, or anywhere a short link leads off X.');
  });

  it('gives up on a short link after 3 hops', async () => {
    let hop = 0;
    const { fetch, requests } = redirectingFetch(() => `https://t.co/Hop${++hop}`);

    await expect(createXClient({ fetch }).resolveShortLink('https://t.co/AbC123')).rejects.toMatchObject({ code: 'not_found' });
    expect(requests).toHaveLength(3);
  });

  it('never follows a short link off X', async () => {
    const { fetch, requests } = redirectingFetch(() => 'https://www.youtube.com/watch?v=abc');

    await expect(createXClient({ fetch }).resolveShortLink('https://t.co/AbC123')).resolves.toMatchObject({ kind: 'other_site' });
    expect(requests.map((request) => request.url)).toEqual(['https://t.co/AbC123']);
  });

  it("includes Developer Mode in the README's iPhone install steps", () => {
    const iphone = section(read('README.md'), '### iPhone and iPad');

    expect(iphone).toContain('Turn on **Developer Mode**');
    expect(iphone).toContain('**Settings → Privacy & Security → Developer Mode**');
    expect(iphone).toContain('**Settings → General → VPN & Device Management**');
  });
});
