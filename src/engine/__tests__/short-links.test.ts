import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FetchInit, FetchLike, ResponseLike, SilentRetry } from '@/engine/http';
import { followShortLink, forwardedTo, postFromRedirect, resolveLocation } from '@/engine/short-links';
import { network as answering, failureOf, redirect, response } from './network';

const ID = '1732824684683784516';
/** What t.co answers a browser: a page that forwards, instead of a redirect. */
const forwardingPage = (to: string) =>
  `<head><noscript><META http-equiv="refresh" content="0;URL=${to}"></noscript><title>${to}</title></head><script>location.replace("${to.replace(/\//g, '\\/')}")</script>`;

describe('followShortLink', () => {
  /** The only hosts short-link resolution may contact: X's own short-link services. */
  const SHORT_LINK_HOSTS = new Set(['t.co', 'pic.x.com', 'pic.twitter.com']);
  const requested: string[] = [];

  afterEach(() => {
    // Privacy: whatever a short link points at, the device never contacts it.
    expect(requested.filter((url) => !SHORT_LINK_HOSTS.has(new URL(url).host))).toEqual([]);
    requested.length = 0;
  });

  /** A fake network answering from a table, noting every request. */
  function network(table: Record<string, ResponseLike>) {
    const answers = answering(table);
    return vi.fn<FetchLike>((url, init) => {
      requested.push(url);
      return answers(url, init);
    });
  }

  const resolve = (fetch: FetchLike, url: string) => followShortLink({ fetch }, url);

  it('reads the redirect to a post without requesting x.com', async () => {
    const fetch = network({ 'https://t.co/abc': redirect(`https://x.com/SpaceX/status/${ID}/video/1`) });
    await expect(resolve(fetch, 'https://t.co/abc')).resolves.toMatchObject({ kind: 'post', id: ID, handle: 'SpaceX', mediaIndex: 1 });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      'https://t.co/abc',
      expect.objectContaining({ method: 'HEAD', redirect: 'manual', credentials: 'omit' }),
    );
  });

  it('follows short links that point at other short links, without cookies', async () => {
    const fetch = network({
      'https://t.co/abc': redirect('https://pic.x.com/xyz', 302),
      'https://pic.x.com/xyz': redirect('http://pic.twitter.com/uvw', 307),
      'https://pic.twitter.com/uvw': redirect(`https://twitter.com/SpaceX/status/${ID}/photo/2`),
    });
    await expect(resolve(fetch, 'https://t.co/abc')).resolves.toMatchObject({ kind: 'post', id: ID, mediaIndex: 2 });
    expect(requested).toEqual(['https://t.co/abc', 'https://pic.x.com/xyz', 'https://pic.twitter.com/uvw']);
    for (const [, init] of fetch.mock.calls) {
      expect(init).toMatchObject({ method: 'HEAD', redirect: 'manual', credentials: 'omit' } satisfies FetchInit);
    }
  });

  it('resolves relative and scheme-relative redirects against the short link', async () => {
    const fetch = network({
      'https://t.co/abc': redirect('/def'),
      'https://t.co/def': redirect(`//x.com/SpaceX/status/${ID}`),
    });
    await expect(resolve(fetch, 'https://t.co/abc')).resolves.toMatchObject({ kind: 'post', id: ID });
  });

  it("reads the post behind X's login-wall redirect", async () => {
    const fetch = network({ 'https://t.co/abc': redirect(`https://x.com/i/flow/login?redirect_after_login=%2FSpaceX%2Fstatus%2F${ID}`) });
    await expect(resolve(fetch, 'https://t.co/abc')).resolves.toMatchObject({ kind: 'post', id: ID, handle: 'SpaceX' });
  });

  it.each([
    ['https://bit.ly/3xYz', { kind: 'other_site', host: 'bit.ly' }],
    ['https://www.youtube.com/watch?v=1', { kind: 'other_site', site: 'YouTube' }],
    ['https://x.com/SpaceX', { kind: 'x_other', what: 'profile' }],
    ['https://x.com/i/spaces/1DemoSpaceAbc', { kind: 'x_other', what: 'space' }],
  ])('classifies %s locally, without visiting it', async (location, expected) => {
    const fetch = network({ 'https://t.co/abc': redirect(location) });
    await expect(resolve(fetch, 'https://t.co/abc')).resolves.toMatchObject(expected);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('never lets the platform follow a redirect off X', async () => {
    const web: Record<string, string> = {
      'https://t.co/AbC123': 'https://bit.ly/3xYz',
      'https://bit.ly/3xYz': 'https://tracker.example-news.com/r?id=42',
      'https://tracker.example-news.com/r?id=42': 'https://www.example-news.com/story',
    };
    // Like expo/fetch: follows redirects (contacting every hop) unless asked for `redirect: 'manual'`.
    const fetch: FetchLike = async (url, init) => {
      for (let current = url; ; ) {
        requested.push(current);
        const next = web[current];
        if (!next) return response(200, '', {}, current);
        if (init?.redirect === 'manual') return response(301, '', { location: next }, current);
        current = next;
      }
    };
    await expect(resolve(fetch, 'https://t.co/AbC123')).resolves.toMatchObject({ kind: 'other_site', host: 'bit.ly' });
    expect(requested).toEqual(['https://t.co/AbC123']);
  });

  it('gives up after three short-link redirects', async () => {
    const fetch = network({
      'https://t.co/a': redirect('https://t.co/b'),
      'https://t.co/b': redirect('https://t.co/c'),
      'https://t.co/c': redirect('https://t.co/d'),
      'https://t.co/d': redirect(`https://x.com/SpaceX/status/${ID}`),
    });
    expect((await failureOf(resolve(fetch, 'https://t.co/a'))).code).toBe('not_found');
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('reports redirects it cannot follow', async () => {
    const noLocation = network({ 'https://t.co/abc': response(301, '') });
    expect((await failureOf(resolve(noLocation, 'https://t.co/abc'))).code).toBe('x_changed');
    const nowhere = network({ 'https://t.co/abc': redirect('mailto:someone@example.com') });
    expect((await failureOf(resolve(nowhere, 'https://t.co/abc'))).code).toBe('not_x_link');
  });

  it('falls back to the final URL when the platform followed the redirects anyway', async () => {
    const fetch = network({ 'https://t.co/abc': response(200, '', {}, `https://x.com/SpaceX/status/${ID}?s=20`) });
    await expect(resolve(fetch, 'https://t.co/abc')).resolves.toMatchObject({ kind: 'post', id: ID });
    expect(fetch).toHaveBeenCalledTimes(1);
    const elsewhere = network({ 'https://t.co/abc': response(200, '', {}, 'https://www.youtube.com/watch?v=1') });
    await expect(resolve(elsewhere, 'https://t.co/abc')).resolves.toMatchObject({ kind: 'other_site', site: 'YouTube' });
    const unresolved = network({ 'https://t.co/abc': response(200, '', {}, 'https://t.co/abc') });
    expect(await failureOf(resolve(unresolved, 'https://t.co/abc'))).toMatchObject({
      code: 'unsupported_x_link',
      detail: expect.stringMatching(/^short link /),
    });
  });

  it('reads the page a short link forwards with when there is no redirect', async () => {
    const fetch = network({
      'HEAD https://t.co/abc': response(200, ''),
      'GET https://t.co/abc': response(200, forwardingPage(`https://x.com/SpaceX/status/${ID}/video/1`)),
    });
    await expect(resolve(fetch, 'https://t.co/abc')).resolves.toMatchObject({ kind: 'post', id: ID, mediaIndex: 1 });
    expect(fetch.mock.calls.map(([, init]) => [init?.method, init?.redirect, init?.credentials])).toEqual([
      ['HEAD', 'manual', 'omit'],
      ['GET', 'manual', 'omit'],
    ]);
  });

  it.each([403, 405])('asks again with GET when a host refuses HEAD (HTTP %s)', async (status) => {
    const fetch = network({
      'HEAD https://t.co/abc': response(status, ''),
      'GET https://t.co/abc': redirect(`https://x.com/SpaceX/status/${ID}`),
    });
    await expect(resolve(fetch, 'https://t.co/abc')).resolves.toMatchObject({ kind: 'post', id: ID });
  });

  it('never visits a site off X that a page forwards to', async () => {
    const fetch = network({
      'HEAD https://t.co/abc': response(200, ''),
      'GET https://t.co/abc': response(200, forwardingPage('https://bit.ly/3xYz')),
    });
    await expect(resolve(fetch, 'https://t.co/abc')).resolves.toMatchObject({ kind: 'other_site', host: 'bit.ly' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('keeps broken links permanent and X-side trouble retryable', async () => {
    const broken = network({ 'https://t.co/abc': response(404, '', {}, 'https://t.co/abc') });
    expect(await failureOf(resolve(broken, 'https://t.co/abc'))).toMatchObject({
      code: 'not_found',
      status: 404,
      detail: expect.stringMatching(/^short link /),
    });
    expect(broken).toHaveBeenCalledTimes(1);

    const limited = network({ 'https://t.co/abc': response(429, '', { 'Retry-After': '30' }, 'https://t.co/abc') });
    const rateLimited = await failureOf(resolve(limited, 'https://t.co/abc'));
    expect(rateLimited).toMatchObject({ code: 'rate_limited', status: 429, retryAfterMs: 30_000 });
    expect(rateLimited.retryable).toBe(true);

    const down = network({ 'https://t.co/abc': response(503, '', {}, 'https://t.co/abc') });
    const unavailable = await failureOf(resolve(down, 'https://t.co/abc'));
    expect(unavailable).toMatchObject({ code: 'network', status: 503, detail: 'HTTP 503' });
    expect(unavailable.retryable).toBe(true);

    const secondHop = network({
      'https://t.co/abc': redirect('https://pic.x.com/xyz'),
      'https://pic.x.com/xyz': response(429, '', { 'Retry-After': '5' }),
    });
    expect(await failureOf(resolve(secondHop, 'https://t.co/abc'))).toMatchObject({ code: 'rate_limited', retryAfterMs: 5000 });
  });

  it('times out a short link that never answers', async () => {
    const fetch = vi.fn<FetchLike>((url) => {
      requested.push(url);
      return new Promise(() => {});
    });
    expect(await failureOf(followShortLink({ fetch, timeoutMs: 20 }, 'https://t.co/abc'))).toMatchObject({
      code: 'network',
      detail: 'timeout',
    });
  });

  it('requests only the https short link itself', async () => {
    const fetch = network({ 'https://t.co/abc': redirect(`https://x.com/SpaceX/status/${ID}`) });
    await resolve(fetch, 'http://t.co/abc');
    expect(requested).toEqual(['https://t.co/abc']);
  });

  it('requests nothing for input that is not a short link', async () => {
    const fetch = network({});
    await expect(resolve(fetch, 'https://tracker.example.com/r?id=1')).resolves.toMatchObject({ kind: 'other_site' });
    await expect(resolve(fetch, `https://x.com/SpaceX/status/${ID}`)).resolves.toMatchObject({ kind: 'post', id: ID });
    expect((await failureOf(resolve(fetch, 'hello'))).code).toBe('invalid_link');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('treats each hop as its own request for silent retries (DESIGN.md 8.11)', async () => {
    const answers: Record<string, ResponseLike[]> = {
      'https://t.co/abc': [response(503, ''), redirect('https://pic.x.com/xyz')],
      'https://pic.x.com/xyz': [response(502, ''), redirect(`https://x.com/SpaceX/status/${ID}`)],
    };
    const fetch: FetchLike = async (url) => {
      requested.push(url);
      return answers[url]?.shift() as ResponseLike;
    };
    const silentRetry = vi.fn<SilentRetry>(async () => true);
    await expect(followShortLink({ fetch }, 'https://t.co/abc', { silentRetry })).resolves.toMatchObject({ kind: 'post', id: ID });
    expect(requested).toEqual(['https://t.co/abc', 'https://t.co/abc', 'https://pic.x.com/xyz', 'https://pic.x.com/xyz']);
    expect(silentRetry.mock.calls.map(([error]) => error.status)).toEqual([503, 502]);
  });
});

describe('forwardedTo', () => {
  it.each([
    [forwardingPage('https://x.com/a/status/1'), 'https://x.com/a/status/1'],
    [`<meta content='5; url=https://x.com/a/status/1?a=1&amp;b=2' http-equiv=refresh>`, 'https://x.com/a/status/1?a=1&b=2'],
    ['<meta charset="utf-8"><meta http-equiv="Refresh" content="0;URL=/def">', '/def'],
    ['<meta name="refresh" content="0;URL=https://x.com/a/status/1">', undefined],
    ['<meta http-equiv="refresh" content="30">', undefined],
    ['', undefined],
  ])('%s', (html, expected) => {
    expect(forwardedTo(html)).toBe(expected);
  });

  it('stays fast on a page made to be slow to read', () => {
    const started = performance.now();
    forwardedTo('<meta http-equiv=refresh content="'.repeat(50_000));
    forwardedTo(`<meta http-equiv=refresh content="0;url=${' '.repeat(100_000)}`);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe('postFromRedirect', () => {
  it('reads login-wall redirects', () => {
    expect(postFromRedirect(`https://x.com/i/flow/login?redirect_after_login=%2FSpaceX%2Fstatus%2F${ID}`)).toMatchObject({
      kind: 'post',
      id: ID,
      handle: 'SpaceX',
    });
    expect(postFromRedirect(undefined)).toBeUndefined();
    expect(postFromRedirect('https://x.com/home')).toMatchObject({ kind: 'x_other', what: 'home' });
  });

  it('only trusts the login-wall form on X itself', () => {
    expect(postFromRedirect(`https://example.com/?redirect_after_login=%2FSpaceX%2Fstatus%2F${ID}`)).toMatchObject({ kind: 'other_site' });
  });
});

describe('resolveLocation', () => {
  it.each([
    ['https://x.com/a/status/1', 'https://t.co/abc', 'https://x.com/a/status/1'],
    ['//x.com/a/status/1', 'https://t.co/abc', 'https://x.com/a/status/1'],
    ['/def?x=1', 'https://t.co/abc', 'https://t.co/def?x=1'],
    ['def', 'https://t.co/abc', 'https://t.co/def'],
    ['c', 'https://pic.x.com/a/b?q=1', 'https://pic.x.com/a/c'],
    ['?x=1', 'https://t.co/abc?y=2#f', 'https://t.co/abc?x=1'],
    ['#top', 'https://t.co/abc?x=1#f', 'https://t.co/abc?x=1#top'],
    ['  mailto:a@b.c ', 'https://t.co/abc', 'mailto:a@b.c'],
  ])('%s from %s', (location, base, expected) => {
    expect(resolveLocation(location, base)).toBe(expected);
  });

  it('gives up on empty values and odd bases', () => {
    expect(resolveLocation('  ', 'https://t.co/abc')).toBeUndefined();
    expect(resolveLocation('/def', 'not a url')).toBeUndefined();
  });
});
