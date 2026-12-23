import { describe, expect, it, vi } from 'vitest';
import { EngineError } from '@/engine/errors';
import {
  type FetchLike,
  httpError,
  parseJson,
  REQUEST_TIMEOUT_MS,
  type ResponseLike,
  request,
  retryAfterMs,
  type SilentRetry,
  withSilentRetry,
} from '@/engine/http';
import { failureOf, json, response, silence } from './network';

const URL = 'https://api.example.com/post/1';
const get = (fetch: FetchLike, signal?: AbortSignal, timeoutMs?: number) => request({ fetch, timeoutMs }, URL, {}, signal);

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

describe('request', () => {
  it('returns the response with its body', async () => {
    const fetch = vi.fn<FetchLike>(async () => json({ ok: true }));
    await expect(get(fetch)).resolves.toMatchObject({ response: { status: 200 }, body: '{"ok":true}' });
    expect(fetch).toHaveBeenCalledWith(URL, expect.objectContaining({ signal: expect.anything() }));
  });

  it('never sends or stores cookies', async () => {
    const fetch = vi.fn<FetchLike>(async () => json({}));
    await get(fetch);
    expect(fetch).toHaveBeenCalledWith(URL, expect.objectContaining({ credentials: 'omit' }));
  });

  it('does not read the body of HEAD responses', async () => {
    const text = vi.fn(async () => 'body');
    const fetch: FetchLike = async () => ({ ...response(200, ''), text });
    await expect(request({ fetch }, URL, { method: 'HEAD' }, undefined)).resolves.toMatchObject({ body: '' });
    expect(text).not.toHaveBeenCalled();
  });

  it('maps thrown fetch errors to network errors', async () => {
    const fetch: FetchLike = async () => {
      throw new TypeError('Network request failed');
    };
    expect(await failureOf(get(fetch))).toMatchObject({ code: 'network', detail: 'Network request failed' });
  });

  it('times out slow responses, whether or not fetch honours the abort signal', async () => {
    expect(await failureOf(get(silence, undefined, 20))).toMatchObject({ code: 'network', detail: 'timeout' });
    const deaf: FetchLike = () => new Promise(() => {});
    expect(await failureOf(get(deaf, undefined, 20))).toMatchObject({ code: 'network', detail: 'timeout' });
  });

  it('honours cancellation', async () => {
    const controller = new AbortController();
    const pending = get(silence, controller.signal);
    controller.abort();
    expect((await failureOf(pending)).code).toBe('cancelled');

    const fetch = vi.fn<FetchLike>(async () => json({}));
    expect((await failureOf(get(fetch, controller.signal))).code).toBe('cancelled');
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('request: the deadline covers the body', () => {
  // expo/fetch resolves as soon as the headers arrive, so a body that stalls must still time out.
  it('times out a body that stalls after the headers', async () => {
    let signal: AbortSignal | undefined;
    const fetch: FetchLike = async (_url, init) => {
      signal = init?.signal;
      return stalledBody();
    };
    expect(await failureOf(get(fetch, undefined, 20))).toMatchObject({ code: 'network', detail: 'timeout' });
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
    const pending = get(fetch, controller.signal);
    await reading;
    controller.abort();
    expect((await failureOf(pending)).code).toBe('cancelled');
    expect(signal?.aborted).toBe(true);
  });

  it('maps a failed body read to a network error', async () => {
    const fetch: FetchLike = async () => ({
      ...response(200, ''),
      text: async () => {
        throw new Error('socket closed');
      },
    });
    expect(await failureOf(get(fetch))).toMatchObject({ code: 'network', detail: 'body read failed', status: 200 });
  });

  it('keeps an error status when its body is lost', async () => {
    const lostBody =
      (status: number, text: () => Promise<string>): FetchLike =>
      async () => ({ ...response(status, '', { 'Retry-After': '30' }), text });
    const fails = async () => {
      throw new Error('socket closed');
    };
    const stalls = () => new Promise<string>(() => {});
    await expect(get(lostBody(429, fails))).resolves.toMatchObject({ response: { status: 429 }, body: '' });
    await expect(get(lostBody(404, stalls), undefined, 20)).resolves.toMatchObject({ response: { status: 404 }, body: '' });

    // The caller's cancel still wins.
    const controller = new AbortController();
    const cancelling = lostBody(429, () => {
      controller.abort();
      return stalls();
    });
    expect((await failureOf(get(cancelling, controller.signal))).code).toBe('cancelled');
  });

  it('keeps the 15 s deadline until the body is read, then clears it', async () => {
    expect(REQUEST_TIMEOUT_MS).toBe(15_000);
    vi.useFakeTimers();
    try {
      const bodyAfter =
        (ms: number): FetchLike =>
        async () => ({
          ...response(200, ''),
          text: () => new Promise<string>((resolve) => setTimeout(() => resolve('late'), ms)),
        });
      const onTime = get(bodyAfter(14_000));
      await vi.advanceTimersByTimeAsync(14_000);
      await expect(onTime).resolves.toMatchObject({ body: 'late' });
      expect(vi.getTimerCount()).toBe(0);

      const late = expect(get(bodyAfter(16_000))).rejects.toMatchObject({ code: 'network', detail: 'timeout' });
      await vi.advanceTimersByTimeAsync(15_000);
      await late;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('httpError', () => {
  it.each([
    [404, 'not_found'],
    [400, 'x_changed'],
    [401, 'x_changed'],
    [403, 'x_changed'],
    [500, 'network'],
    [503, 'network'],
    [418, 'unknown'],
  ] as const)('maps HTTP %s to %s', (status, code) => {
    expect(httpError(response(status, ''), 'Post not found', 'why')).toMatchObject({ code, status });
  });

  it('reads rate-limit hints', () => {
    const error = httpError(response(429, '', { 'Retry-After': '30' }), 'Post not found', 'why');
    expect(error).toMatchObject({ code: 'rate_limited', retryAfterMs: 30_000, status: 429 });
    expect(error.retryable).toBe(true);
  });
});

describe('parseJson', () => {
  it('reads JSON, and says what else it got', () => {
    expect(parseJson(' {"a":1} ', 200, '1')).toEqual({ a: 1 });
    expect(() => parseJson('  ', 200, '1')).toThrow(expect.objectContaining({ code: 'not_found', detail: 'empty body for 1' }));
    expect(() => parseJson('<html>', 200, '1')).toThrow(expect.objectContaining({ code: 'x_changed', detail: 'invalid JSON: <html>' }));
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

describe('withSilentRetry (DESIGN.md 8.11)', () => {
  const broken = new EngineError('network', 'X is having trouble', { status: 503 });

  it('asks the policy once about a failure, and repeats the request when told to', async () => {
    const run = vi.fn<() => Promise<string>>().mockRejectedValueOnce(broken).mockResolvedValueOnce('post');
    const silentRetry = vi.fn<SilentRetry>(async () => true);
    await expect(withSilentRetry(run, silentRetry)).resolves.toBe('post');
    expect(run).toHaveBeenCalledTimes(2);
    expect(silentRetry.mock.calls).toEqual([[broken, expect.any(Number)]]);
  });

  it('repeats a request at most once, and keeps the error when the policy says no', async () => {
    const run = vi.fn(() => Promise.reject(broken));
    const yes = vi.fn<SilentRetry>(async () => true);
    await expect(withSilentRetry(run, yes)).rejects.toBe(broken);
    expect([run.mock.calls.length, yes.mock.calls.length]).toEqual([2, 1]);

    run.mockClear();
    await expect(withSilentRetry(run, async () => false)).rejects.toBe(broken);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('tells the policy how long the failed request took', async () => {
    vi.useFakeTimers();
    try {
      const silentRetry = vi.fn<SilentRetry>(async () => false);
      const run = () => new Promise<never>((_, reject) => setTimeout(() => reject(broken), 3000));
      const failed = expect(withSilentRetry(run, silentRetry)).rejects.toBe(broken);
      await vi.advanceTimersByTimeAsync(3000);
      await failed;
      expect(silentRetry).toHaveBeenCalledWith(broken, 3000);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never asks after a success, a cancel, or anything that is not an EngineError', async () => {
    const silentRetry = vi.fn<SilentRetry>(async () => true);
    await expect(withSilentRetry(async () => 'fine', silentRetry)).resolves.toBe('fine');
    await expect(withSilentRetry(() => Promise.reject(new EngineError('cancelled')), silentRetry)).rejects.toMatchObject({
      code: 'cancelled',
    });
    await expect(withSilentRetry(() => Promise.reject(new TypeError('boom')), silentRetry)).rejects.toThrow('boom');
    expect(silentRetry).not.toHaveBeenCalled();
    await expect(withSilentRetry(() => Promise.reject(broken), undefined)).rejects.toBe(broken);
  });
});
