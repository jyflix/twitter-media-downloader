/**
 * The engine's requests: one timeout that covers the body too, no cookies, and failures as `EngineError`s.
 *
 * Network access goes through an injected `fetch`, so the engine stays testable and free of React Native.
 */
import { EngineError, isAbortError, isEngineError } from './errors';

export interface ResponseLike {
  ok: boolean;
  status: number;
  url?: string;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}

/** The `RequestInit` fields the engine sets. */
export interface FetchInit {
  method?: string;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  credentials?: 'omit' | 'same-origin' | 'include';
  redirect?: 'follow' | 'manual' | 'error';
}

export type FetchLike = (url: string, init?: FetchInit) => Promise<ResponseLike>;

/** How long one request may take before it fails as `network` with `detail: 'timeout'`. */
export const REQUEST_TIMEOUT_MS = 15_000;

/**
 * Decides whether a failed request runs once more without the user seeing it, given the failure and how long the
 * request took. It may wait before resolving `true`. The app decides (src/core/posts.ts), not the engine.
 */
export type SilentRetry = (error: EngineError, elapsedMs: number) => Promise<boolean>;

export interface RequestOptions {
  signal?: AbortSignal;
  /** Asked once for a post, and once for each hop of a short link, whether to repeat a failure. */
  silentRetry?: SilentRetry;
}

/** Runs `request`, and once more when `silentRetry` says so after an `EngineError` (never after a cancel). */
export async function withSilentRetry<T>(request: () => Promise<T>, silentRetry: SilentRetry | undefined): Promise<T> {
  const started = Date.now();
  try {
    return await request();
  } catch (error) {
    if (!silentRetry || !isEngineError(error) || error.code === 'cancelled') throw error;
    if (!(await silentRetry(error, Date.now() - started))) throw error;
    return request();
  }
}

/** Parses Retry-After (seconds or HTTP date) or x-rate-limit-reset (epoch seconds). */
export function retryAfterMs(headers: ResponseLike['headers'], now = Date.now()): number | undefined {
  const retryAfter = headers.get('retry-after');
  if (retryAfter) {
    if (/^\d+$/.test(retryAfter.trim())) return Number(retryAfter.trim()) * 1000;
    const date = Date.parse(retryAfter);
    if (Number.isFinite(date)) return Math.max(0, date - now);
  }
  const reset = headers.get('x-rate-limit-reset');
  if (reset && /^\d+$/.test(reset.trim())) return Math.max(0, Number(reset.trim()) * 1000 - now);
  return undefined;
}

interface TimedSignal {
  signal: AbortSignal;
  timedOut(): boolean;
  dispose(): void;
}

/** The caller's signal and a timeout in one. `timedOut()` tells which of the two it was. */
export function withTimeout(outer: AbortSignal | undefined, timeoutMs: number): TimedSignal {
  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort();
  if (outer) {
    if (outer.aborted) controller.abort();
    else outer.addEventListener('abort', onAbort);
  }
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    dispose: () => {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onAbort);
    },
  };
}

/** Waits, or rejects with `cancelled` as soon as `signal` aborts. */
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

/** Settles like `promise`, or rejects as soon as `signal` aborts, whether or not the promise honours it. */
export function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    const cleanup = () => signal.removeEventListener('abort', onAbort);
    signal.addEventListener('abort', onAbort);
    promise.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error: unknown) => {
        cleanup();
        reject(error);
      },
    );
    if (signal.aborted) onAbort();
  });
}

export interface HttpOptions {
  fetch: FetchLike;
  /** Per-request timeout. Default `REQUEST_TIMEOUT_MS`. */
  timeoutMs?: number;
}

export interface Exchange {
  response: ResponseLike;
  /** The response body ('' for HEAD requests). */
  body: string;
}

/**
 * One request, body included. Cookies are never sent or stored: the app has no accounts, and expo/fetch
 * (the global fetch on Android and iOS) defaults to `credentials: 'include'`. The timeout and the
 * caller's abort also cover the body, because expo/fetch resolves as soon as the headers arrive.
 * An error status counts even when its body is lost: the status says what went wrong (a 429 still
 * carries its retry delay), the body only adds detail.
 */
export async function request(
  options: HttpOptions,
  url: string,
  init: Pick<FetchInit, 'method' | 'headers' | 'redirect'>,
  outer: AbortSignal | undefined,
): Promise<Exchange> {
  if (outer?.aborted) throw new EngineError('cancelled', 'Cancelled');
  const timed = withTimeout(outer, options.timeoutMs ?? REQUEST_TIMEOUT_MS);
  let response: ResponseLike | undefined;
  try {
    response = await untilAborted(options.fetch(url, { ...init, credentials: 'omit', signal: timed.signal }), timed.signal);
    const body = init.method?.toUpperCase() === 'HEAD' ? '' : await untilAborted(response.text(), timed.signal);
    return { response, body };
  } catch (error) {
    if (outer?.aborted) throw new EngineError('cancelled', 'Cancelled', { cause: error });
    if (response && !response.ok) return { response, body: '' };
    if (timed.timedOut()) {
      throw new EngineError('network', 'X took too long to respond', { detail: 'timeout', status: response?.status, cause: error });
    }
    if (response) {
      throw new EngineError('network', 'The connection dropped', { detail: 'body read failed', status: response.status, cause: error });
    }
    if (isAbortError(error)) throw new EngineError('cancelled', 'Cancelled', { cause: error });
    const message = error instanceof Error ? error.message : String(error);
    throw new EngineError('network', "Couldn't reach X", { detail: message, cause: error });
  } finally {
    timed.dispose();
  }
}

/** Maps an unsuccessful status to the error users see. Rate limits and 5xx stay retryable. */
export function httpError(response: Pick<ResponseLike, 'status' | 'headers'>, notFound: string, detail: string): EngineError {
  const { status } = response;
  if (status === 404) return new EngineError('not_found', notFound, { status, detail });
  if (status === 429) {
    return new EngineError('rate_limited', 'X is limiting requests', { status, retryAfterMs: retryAfterMs(response.headers) });
  }
  if (status >= 500) return new EngineError('network', 'X is having trouble', { status, detail: `HTTP ${status}` });
  if (status === 400 || status === 401 || status === 403) return new EngineError('x_changed', 'X rejected the request', { status, detail });
  return new EngineError('unknown', `Unexpected HTTP ${status}`, { status, detail });
}

/** The JSON in a body that should hold some. Throws `not_found` for an empty body and `x_changed` for anything else. */
export function parseJson(body: string, status: number, id: string): unknown {
  const trimmed = body.trim();
  if (!trimmed) throw new EngineError('not_found', 'Post not found', { status, detail: `empty body for ${id}` });
  try {
    return JSON.parse(trimmed) as unknown;
  } catch (error) {
    throw new EngineError('x_changed', 'Unexpected response from X', {
      status,
      detail: `invalid JSON: ${trimmed.slice(0, 120)}`,
      cause: error,
    });
  }
}
