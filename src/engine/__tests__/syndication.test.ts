import { describe, expect, it, vi } from 'vitest';
import tombstoneSuspended from '../__fixtures__/tombstone-suspended.json';
import spacex from '../__fixtures__/video-landscape-spacex.json';
import { EngineError } from '../errors';
import {
  createEmbedClient,
  EMBED_ENDPOINT,
  embedUrl,
  type FetchLike,
  fetchEmbed,
  postFromRedirect,
  type ResponseLike,
  retryAfterMs,
} from '../syndication';
import { embedToken } from '../token';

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
    const url = embedUrl('1732824684683784516');
    expect(url.startsWith(`${EMBED_ENDPOINT}?id=1732824684683784516&lang=en&features=`)).toBe(true);
    expect(url).toContain(`&token=${embedToken('1732824684683784516')}`);
    expect(url).toContain('tfw_tweet_edit_frontend%3Aon');
  });
});

describe('fetchEmbed', () => {
  const fetchReturning = (value: ResponseLike): FetchLike => vi.fn(async () => value);

  it('returns parsed JSON on success', async () => {
    const fetch = fetchReturning(json(spacex));
    await expect(fetchEmbed('1732824684683784516', { fetch })).resolves.toMatchObject({ id_str: '1732824684683784516' });
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('id=1732824684683784516'),
      expect.objectContaining({ signal: expect.anything() }),
    );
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

describe('retryAfterMs', () => {
  const headers = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });
  it('supports seconds, dates and reset timestamps', () => {
    expect(retryAfterMs(headers({ 'retry-after': '5' }))).toBe(5000);
    expect(retryAfterMs(headers({ 'retry-after': new Date(10_000).toUTCString() }), 4000)).toBe(6000);
    expect(retryAfterMs(headers({ 'x-rate-limit-reset': '100' }), 40_000)).toBe(60_000);
    expect(retryAfterMs(headers({}))).toBeUndefined();
  });
});

describe('createEmbedClient', () => {
  it('loads and normalizes posts', async () => {
    const client = createEmbedClient({ fetch: async () => json(spacex) });
    const post = await client.getPost('1732824684683784516');
    expect(post.media[0]?.type).toBe('video');
  });

  it('surfaces tombstones as unavailable', async () => {
    const client = createEmbedClient({ fetch: async () => json(tombstoneSuspended) });
    expect(await codeOf(client.getPost('1'))).toMatchObject({ code: 'unavailable', unavailableReason: 'suspended' });
  });

  it('resolves short links through redirects', async () => {
    const fetch = vi.fn<FetchLike>(async () => response(200, '', {}, 'https://x.com/SpaceX/status/1732824684683784516?s=20'));
    const client = createEmbedClient({ fetch });
    await expect(client.resolveShortLink('https://t.co/abc')).resolves.toMatchObject({ kind: 'post', id: '1732824684683784516' });
    expect(fetch).toHaveBeenCalledWith('https://t.co/abc', expect.objectContaining({ method: 'HEAD' }));
  });

  it('reports short links that go elsewhere or nowhere', async () => {
    const elsewhere = createEmbedClient({ fetch: async () => response(200, '', {}, 'https://www.youtube.com/watch?v=1') });
    await expect(elsewhere.resolveShortLink('https://t.co/abc')).resolves.toMatchObject({ kind: 'other_site', site: 'YouTube' });
    const broken = createEmbedClient({ fetch: async () => response(404, '', {}, 'https://t.co/abc') });
    expect((await codeOf(broken.resolveShortLink('https://t.co/abc'))).code).toBe('not_found');
  });
});

describe('postFromRedirect', () => {
  it('reads login-wall redirects', () => {
    expect(postFromRedirect('https://x.com/i/flow/login?redirect_after_login=%2FSpaceX%2Fstatus%2F1732824684683784516')).toMatchObject({
      kind: 'post',
      id: '1732824684683784516',
      handle: 'SpaceX',
    });
    expect(postFromRedirect(undefined)).toBeUndefined();
    expect(postFromRedirect('https://x.com/home')).toMatchObject({ kind: 'x_other', what: 'home' });
  });
});
