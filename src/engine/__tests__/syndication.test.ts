import { afterEach, describe, expect, it, vi } from 'vitest';
import tombstoneSuspended from '@/engine/__fixtures__/tombstone-suspended.json';
import spacex from '@/engine/__fixtures__/video-landscape-spacex.json';
import { EngineError } from '@/engine/errors';
import {
  createEmbedClient,
  EMBED_ENDPOINT,
  embedUrl,
  type FetchInit,
  type FetchLike,
  fetchEmbed,
  postFromRedirect,
  REQUEST_TIMEOUT_MS,
  type ResponseLike,
  resolveLocation,
  retryAfterMs,
  type SilentRetry,
  withSilentRetry,
} from '@/engine/syndication';
import { embedToken } from '@/engine/token';

const ID = '1732824684683784516';

function response(status: number, body: string, headers: Record<string, string> = {}, url?: string): ResponseLike {
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    ok: status >= 200 && status < 300,
    status,
    url,
    headers: { get: (name: string) => lower[name.toLowerCase()] ?? null },
    text: async () => body,
  };
}

const json = (value: unknown, status = 200) => response(status, JSON.stringify(value), { 'content-type': 'application/json' });
const redirect = (location: string, status = 301) => response(status, '', { Location: location });

/** A response whose headers arrived but whose body never does (a connection that went quiet). */
function stalledBody(onRead?: () => void): ResponseLike {
  return {
    ...response(200, ''),
    text: () => {
      onRead?.();
      return new Promise<string>(() => {});
    },
  };
}

async function codeOf(promise: Promise<unknown>): Promise<EngineError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(EngineError);
    return error as EngineError;
  }
  throw new Error('expected rejection');
}

describe('embedUrl', () => {
  it('builds the embed request', () => {
    const url = embedUrl(ID);
    expect(url.startsWith(`${EMBED_ENDPOINT}?id=${ID}&lang=en&features=`)).toBe(true);
    expect(url).toContain(`&token=${embedToken(ID)}`);
    expect(url).toContain('tfw_tweet_edit_frontend%3Aon');
  });
});

describe('fetchEmbed', () => {
  const fetchReturning = (value: ResponseLike): FetchLike => vi.fn(async () => value);

  it('returns parsed JSON on success', async () => {
    const fetch = fetchReturning(json(spacex));
    await expect(fetchEmbed(ID, { fetch })).resolves.toMatchObject({ id_str: ID });
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining(`id=${ID}`), expect.objectContaining({ signal: expect.anything() }));
  });

  it('never sends or stores cookies', async () => {
    const fetch = fetchReturning(json(spacex));
    await fetchEmbed(ID, { fetch });
    expect(fetch).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ credentials: 'omit' }));
  });

  it.each([
    [response(404, ''), 'not_found'],
    [response(200, ''), 'not_found'],
    [response(200, '<html>oops</html>'), 'x_changed'],
    [response(400, 'Bad Request'), 'x_changed'],
    [response(403, 'Forbidden'), 'x_changed'],
    [response(500, ''), 'network'],
    [response(503, ''), 'network'],
    [response(418, ''), 'unknown'],
  ] as const)('maps HTTP outcomes (%#)', async (res, code) => {
    expect((await codeOf(fetchEmbed('1', { fetch: fetchReturning(res) }))).code).toBe(code);
  });

  it('reads rate-limit hints', async () => {
    const error = await codeOf(fetchEmbed('1', { fetch: fetchReturning(response(429, '', { 'Retry-After': '30' })) }));
    expect(error).toMatchObject({ code: 'rate_limited', retryAfterMs: 30_000, status: 429 });
    expect(error.retryable).toBe(true);
  });

  it('maps thrown fetch errors to network errors', async () => {
    const fetch: FetchLike = async () => {
      throw new TypeError('Network request failed');
    };
    expect(await codeOf(fetchEmbed('1', { fetch }))).toMatchObject({ code: 'network', detail: 'Network request failed' });
  });

  it('times out slow responses', async () => {
    const fetch: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      });
    expect(await codeOf(fetchEmbed('1', { fetch, timeoutMs: 20 }))).toMatchObject({ code: 'network', detail: 'timeout' });
  });

  it('times out even when fetch ignores the abort signal', async () => {
    const fetch: FetchLike = () => new Promise(() => {});
    expect(await codeOf(fetchEmbed('1', { fetch, timeoutMs: 20 }))).toMatchObject({ code: 'network', detail: 'timeout' });
  });

  it('honours cancellation', async () => {
    const controller = new AbortController();
    const fetch: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
      });
    const pending = fetchEmbed('1', { fetch }, controller.signal);
    controller.abort();
    expect((await codeOf(pending)).code).toBe('cancelled');

    const already = new AbortController();
    already.abort();
    expect((await codeOf(fetchEmbed('1', { fetch }, already.signal))).code).toBe('cancelled');
  });

  it('rejects ids that are not numeric', async () => {
    expect((await codeOf(fetchEmbed('12a', { fetch: fetchReturning(json({})) }))).code).toBe('invalid_link');
  });
});

describe('fetchEmbed: the deadline covers the body', () => {
  // expo/fetch resolves as soon as the headers arrive, so a body that stalls must still time out.
  it('times out a body that stalls after the headers', async () => {
    let signal: AbortSignal | undefined;
    const fetch: FetchLike = async (_url, init) => {
      signal = init?.signal;
      return stalledBody();
    };
    expect(await codeOf(fetchEmbed(ID, { fetch, timeoutMs: 20 }))).toMatchObject({ code: 'network', detail: 'timeout' });
    // The platform sees the abort too, so it can drop the connection.
    expect(signal?.aborted).toBe(true);
  });

  it('cancels a stalled body when the caller aborts', async () => {
    const controller = new AbortController();
    let signal: AbortSignal | undefined;
    let bodyRequested!: () => void;
    const reading = new Promise<void>((resolve) => {
      bodyRequested = resolve;
    });
    const fetch: FetchLike = async (_url, init) => {
      signal = init?.signal;
      return stalledBody(bodyRequested);
    };
    const pending = fetchEmbed(ID, { fetch }, controller.signal);
    await reading;
    controller.abort();
    expect((await codeOf(pending)).code).toBe('cancelled');
    expect(signal?.aborted).toBe(true);
  });

  it('maps a failed body read to a network error', async () => {
    const fetch: FetchLike = async () => ({
      ...response(200, ''),
      text: async () => {
        throw new Error('socket closed');
      },
    });
    expect(await codeOf(fetchEmbed(ID, { fetch }))).toMatchObject({ code: 'network', detail: 'body read failed', status: 200 });
  });

  it('keeps what an error status means when its body is lost', async () => {
    const lostBody =
      (status: number, text: () => Promise<string>): FetchLike =>
      async () => ({ ...response(status, '', { 'Retry-After': '30' }), text });
    const fails = async () => {
      throw new Error('socket closed');
    };
    const stalls = () => new Promise<string>(() => {});

    const failed = await codeOf(fetchEmbed(ID, { fetch: lostBody(429, fails) }));
    expect(failed).toMatchObject({ code: 'rate_limited', status: 429, retryAfterMs: 30_000 });
    expect(await codeOf(fetchEmbed(ID, { fetch: lostBody(429, stalls), timeoutMs: 20 }))).toMatchObject({ code: 'rate_limited' });
    expect(await codeOf(fetchEmbed(ID, { fetch: lostBody(404, fails) }))).toMatchObject({ code: 'not_found', status: 404 });

    // The caller's cancel still wins.
    const controller = new AbortController();
    const cancelling = lostBody(429, () => {
      controller.abort();
      return stalls();
    });
    expect((await codeOf(fetchEmbed(ID, { fetch: cancelling }, controller.signal))).code).toBe('cancelled');
  });

  it('keeps the 15 s deadline until the body is read, then clears it', async () => {
    vi.useFakeTimers();
    try {
      const bodyAfter =
        (ms: number): FetchLike =>
        async () => ({
          ...json(spacex),
          text: () => new Promise<string>((resolve) => setTimeout(() => resolve(JSON.stringify(spacex)), ms)),
        });

      const onTime = fetchEmbed(ID, { fetch: bodyAfter(14_000) });
      await vi.advanceTimersByTimeAsync(14_000);
      await expect(onTime).resolves.toMatchObject({ id_str: ID });
      expect(vi.getTimerCount()).toBe(0);

      const late = expect(fetchEmbed(ID, { fetch: bodyAfter(16_000) })).rejects.toMatchObject({ code: 'network', detail: 'timeout' });
      await vi.advanceTimersByTimeAsync(15_000);
      await late;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('retryAfterMs', () => {
  const headers = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });
  it('supports seconds, dates and reset timestamps', () => {
    expect(retryAfterMs(headers({ 'retry-after': '5' }))).toBe(5000);
    expect(retryAfterMs(headers({ 'retry-after': new Date(10_000).toUTCString() }), 4000)).toBe(6000);
    expect(retryAfterMs(headers({ 'x-rate-limit-reset': '100' }), 40_000)).toBe(60_000);
    expect(retryAfterMs(headers({}))).toBeUndefined();
  });
});

describe('createEmbedClient: posts', () => {
  it('loads and normalizes posts', async () => {
    const client = createEmbedClient({ fetch: async () => json(spacex) });
    const post = await client.getPost(ID);
    expect(post.media[0]?.type).toBe('video');
  });

  it('surfaces tombstones as unavailable', async () => {
    const client = createEmbedClient({ fetch: async () => json(tombstoneSuspended) });
    expect(await codeOf(client.getPost('1'))).toMatchObject({ code: 'unavailable', unavailableReason: 'suspended' });
  });
});

describe('createEmbedClient: short links', () => {
  /** The only hosts short-link resolution may contact: X's own short-link services. */
  const SHORT_LINK_HOSTS = new Set(['t.co', 'pic.x.com', 'pic.twitter.com']);
  const requested: string[] = [];

  afterEach(() => {
    // Privacy: whatever a short link points at, the device never contacts it.
    expect(requested.filter((url) => !SHORT_LINK_HOSTS.has(new URL(url).host))).toEqual([]);
    requested.length = 0;
  });

  /** A fake network answering from a table; anything else is an unexpected request. */
  function network(table: Record<string, ResponseLike>) {
    return vi.fn<FetchLike>(async (url) => {
      requested.push(url);
      const answer = table[url];
      if (!answer) throw new TypeError(`unexpected request to ${url}`);
      return answer;
    });
  }

  const resolve = (fetch: FetchLike, url: string) => createEmbedClient({ fetch }).resolveShortLink(url);

  it('reads the redirect to a post without requesting x.com', async () => {
    const fetch = network({ 'https://t.co/abc': redirect(`https://x.com/SpaceX/status/${ID}/video/1`) });
    await expect(resolve(fetch, 'https://t.co/abc')).resolves.toMatchObject({ kind: 'post', id: ID, handle: 'SpaceX', mediaIndex: 1 });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      'https://t.co/abc',
      expect.objectContaining({ method: 'HEAD', redirect: 'manual', credentials: 'omit' }),
    );
  });

  it('does not read the body of HEAD responses', async () => {
    const text = vi.fn(async () => '');
    const fetch = network({ 'https://t.co/abc': { ...redirect(`https://x.com/SpaceX/status/${ID}`), text } });
    await resolve(fetch, 'https://t.co/abc');
    expect(text).not.toHaveBeenCalled();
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
    expect((await codeOf(resolve(fetch, 'https://t.co/a'))).code).toBe('not_found');
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('reports redirects it cannot follow', async () => {
    const noLocation = network({ 'https://t.co/abc': response(301, '') });
    expect((await codeOf(resolve(noLocation, 'https://t.co/abc'))).code).toBe('x_changed');
    const nowhere = network({ 'https://t.co/abc': redirect('mailto:someone@example.com') });
    expect((await codeOf(resolve(nowhere, 'https://t.co/abc'))).code).toBe('not_x_link');
  });

  it('falls back to the final URL when the platform followed the redirects anyway', async () => {
    const fetch = network({ 'https://t.co/abc': response(200, '', {}, `https://x.com/SpaceX/status/${ID}?s=20`) });
    await expect(resolve(fetch, 'https://t.co/abc')).resolves.toMatchObject({ kind: 'post', id: ID });
    const elsewhere = network({ 'https://t.co/abc': response(200, '', {}, 'https://www.youtube.com/watch?v=1') });
    await expect(resolve(elsewhere, 'https://t.co/abc')).resolves.toMatchObject({ kind: 'other_site', site: 'YouTube' });
    const unresolved = network({ 'https://t.co/abc': response(200, '', {}, 'https://t.co/abc') });
    expect((await codeOf(resolve(unresolved, 'https://t.co/abc'))).code).toBe('unsupported_x_link');
  });

  it('keeps broken links permanent and X-side trouble retryable', async () => {
    const broken = network({ 'https://t.co/abc': response(404, '', {}, 'https://t.co/abc') });
    expect(await codeOf(resolve(broken, 'https://t.co/abc'))).toMatchObject({ code: 'not_found', status: 404 });

    const limited = network({ 'https://t.co/abc': response(429, '', { 'Retry-After': '30' }, 'https://t.co/abc') });
    const rateLimited = await codeOf(resolve(limited, 'https://t.co/abc'));
    expect(rateLimited).toMatchObject({ code: 'rate_limited', status: 429, retryAfterMs: 30_000 });
    expect(rateLimited.retryable).toBe(true);

    const down = network({ 'https://t.co/abc': response(503, '', {}, 'https://t.co/abc') });
    const unavailable = await codeOf(resolve(down, 'https://t.co/abc'));
    expect(unavailable).toMatchObject({ code: 'network', status: 503, detail: 'HTTP 503' });
    expect(unavailable.retryable).toBe(true);

    const secondHop = network({
      'https://t.co/abc': redirect('https://pic.x.com/xyz'),
      'https://pic.x.com/xyz': response(429, '', { 'Retry-After': '5' }),
    });
    expect(await codeOf(resolve(secondHop, 'https://t.co/abc'))).toMatchObject({ code: 'rate_limited', retryAfterMs: 5000 });
  });

  it('times out a short link that never answers', async () => {
    const fetch = vi.fn<FetchLike>((url) => {
      requested.push(url);
      return new Promise(() => {});
    });
    const client = createEmbedClient({ fetch, timeoutMs: 20 });
    expect(await codeOf(client.resolveShortLink('https://t.co/abc'))).toMatchObject({ code: 'network', detail: 'timeout' });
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
    expect((await codeOf(resolve(fetch, 'hello'))).code).toBe('invalid_link');
    expect(fetch).not.toHaveBeenCalled();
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

describe('silent retries (DESIGN.md 8.11)', () => {
  it('gives each request 15 s by default', () => {
    expect(REQUEST_TIMEOUT_MS).toBe(15_000);
  });

  it('asks the policy once about a failed request, and repeats it when told to', async () => {
    let calls = 0;
    const fetch = vi.fn<FetchLike>(async () => (++calls === 1 ? response(503, '') : json(spacex)));
    const silentRetry = vi.fn<SilentRetry>(async () => true);
    await expect(createEmbedClient({ fetch }).getPost(ID, { silentRetry })).resolves.toMatchObject({ id: ID });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(silentRetry).toHaveBeenCalledTimes(1);
    expect(silentRetry).toHaveBeenCalledWith(expect.objectContaining({ code: 'network', status: 503 }), expect.any(Number));
  });

  it('repeats a request at most once, and keeps the error when the policy says no', async () => {
    const fetch = vi.fn<FetchLike>(async () => response(503, ''));
    const yes = vi.fn<SilentRetry>(async () => true);
    expect(await codeOf(createEmbedClient({ fetch }).getPost(ID, { silentRetry: yes }))).toMatchObject({ code: 'network', status: 503 });
    expect([fetch.mock.calls.length, yes.mock.calls.length]).toEqual([2, 1]);

    fetch.mockClear();
    const no = vi.fn<SilentRetry>(async () => false);
    expect(await codeOf(createEmbedClient({ fetch }).getPost(ID, { silentRetry: no }))).toMatchObject({ code: 'network', status: 503 });
    expect([fetch.mock.calls.length, no.mock.calls.length]).toEqual([1, 1]);
  });

  it('tells the policy how long the failed request took', async () => {
    vi.useFakeTimers();
    try {
      const fetch: FetchLike = () => new Promise((_, reject) => setTimeout(() => reject(new TypeError('Network request failed')), 3000));
      const silentRetry = vi.fn<SilentRetry>(async () => false);
      const failed = expect(createEmbedClient({ fetch }).getPost(ID, { silentRetry })).rejects.toMatchObject({ code: 'network' });
      await vi.advanceTimersByTimeAsync(3000);
      await failed;
      expect(silentRetry).toHaveBeenCalledWith(expect.objectContaining({ code: 'network', detail: 'Network request failed' }), 3000);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never asks after a success, a cancel, or a response that arrived (X’s answer is not retried)', async () => {
    const silentRetry = vi.fn<SilentRetry>(async () => true);
    await createEmbedClient({ fetch: async () => json(spacex) }).getPost(ID, { silentRetry });
    expect(await codeOf(createEmbedClient({ fetch: async () => json(tombstoneSuspended) }).getPost(ID, { silentRetry }))).toMatchObject({
      code: 'unavailable',
    });
    const controller = new AbortController();
    controller.abort();
    expect(
      await codeOf(createEmbedClient({ fetch: async () => json(spacex) }).getPost(ID, { signal: controller.signal, silentRetry })),
    ).toMatchObject({
      code: 'cancelled',
    });
    expect(silentRetry).not.toHaveBeenCalled();
  });

  it('passes on anything that is not an EngineError without asking', async () => {
    const silentRetry = vi.fn<SilentRetry>(async () => true);
    await expect(withSilentRetry(() => Promise.reject(new TypeError('boom')), silentRetry)).rejects.toThrow('boom');
    await expect(withSilentRetry(async () => 'fine', undefined)).resolves.toBe('fine');
    expect(silentRetry).not.toHaveBeenCalled();
  });

  it('treats each short-link hop as its own request', async () => {
    const answers: Record<string, ResponseLike[]> = {
      'https://t.co/abc': [response(503, ''), redirect('https://pic.x.com/xyz')],
      'https://pic.x.com/xyz': [response(502, ''), redirect(`https://x.com/SpaceX/status/${ID}`)],
    };
    const requested: string[] = [];
    const fetch = vi.fn<FetchLike>(async (url) => {
      requested.push(url);
      const answer = answers[url]?.shift();
      if (!answer) throw new TypeError(`unexpected request to ${url}`);
      return answer;
    });
    const silentRetry = vi.fn<SilentRetry>(async () => true);
    await expect(createEmbedClient({ fetch }).resolveShortLink('https://t.co/abc', { silentRetry })).resolves.toMatchObject({
      kind: 'post',
      id: ID,
    });
    expect(requested).toEqual(['https://t.co/abc', 'https://t.co/abc', 'https://pic.x.com/xyz', 'https://pic.x.com/xyz']);
    expect(silentRetry.mock.calls.map(([error]) => error.status)).toEqual([503, 502]);
  });
});
