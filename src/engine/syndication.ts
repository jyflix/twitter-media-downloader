/**
 * Client for X's public embed endpoint (the one embedded posts on websites use).
 *
 * No account, cookie or API key is involved: the endpoint is public and only needs a token derived
 * from the post id. Requests never send or store cookies, and short links are followed one redirect at
 * a time so the device never contacts where they lead. Network access goes through an injected `fetch`
 * so the engine stays testable.
 */
import { EngineError, isAbortError, isEngineError } from './errors';
import { parseInput } from './links';
import { normalizePost } from './normalize';
import { isTelegramId, normalizeTelegramEmbed, telegramEmbedUrl } from './telegram';
import { embedToken } from './token';
import type { ParsedInput, Post } from './types';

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

/** How long one embed or short-link request may take before it fails as `network` with `detail: 'timeout'`. */
export const REQUEST_TIMEOUT_MS = 15_000;

/**
 * Decides whether a failed request runs once more without the user seeing it (DESIGN.md 8.11), given the failure and
 * how long the request took. It may wait before resolving `true`. The policy belongs to the app, not the engine.
 */
export type SilentRetry = (error: EngineError, elapsedMs: number) => Promise<boolean>;

export interface RequestOptions {
  signal?: AbortSignal;
  /** Asked once per request (each short-link hop is its own request) whether to repeat a failure. */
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

export interface XClient {
  /** Loads a post and its downloadable media. Throws `EngineError`. */
  getPost(id: string, options?: RequestOptions): Promise<Post>;
  /** Follows a t.co / pic.x.com short link and parses where it leads, without contacting it. Throws `EngineError`. */
  resolveShortLink(url: string, options?: RequestOptions): Promise<ParsedInput>;
}

export const EMBED_ENDPOINT = 'https://cdn.syndication.twimg.com/tweet-result';

/** Feature switches the embed widget sends; they only affect which fields come back. */
export const EMBED_FEATURES = [
  'tfw_timeline_list:',
  'tfw_follower_count_sunset:true',
  'tfw_tweet_edit_backend:on',
  'tfw_refsrc_session:on',
  'tfw_fosnr_soft_interventions_enabled:on',
  'tfw_show_birdwatch_pivots_enabled:on',
  'tfw_show_business_verified_badge:on',
  'tfw_duplicate_scribes_to_settings:on',
  'tfw_use_profile_image_shape_enabled:on',
  'tfw_show_blue_verified_badge:on',
  'tfw_legacy_timeline_sunset:true',
  'tfw_show_gov_verified_badge:on',
  'tfw_show_business_affiliate_badge:on',
  'tfw_tweet_edit_frontend:on',
].join(';');

export function embedUrl(id: string, lang = 'en'): string {
  const query = [
    `id=${encodeURIComponent(id)}`,
    `lang=${encodeURIComponent(lang)}`,
    `features=${encodeURIComponent(EMBED_FEATURES)}`,
    `token=${encodeURIComponent(embedToken(id))}`,
  ].join('&');
  return `${EMBED_ENDPOINT}?${query}`;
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

/** Combines the caller's signal with a timeout without relying on AbortSignal.any/timeout (Hermes). */
function withTimeout(outer: AbortSignal | undefined, timeoutMs: number): TimedSignal {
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

export interface EmbedClientOptions {
  fetch: FetchLike;
  /** Per-request timeout. Default `REQUEST_TIMEOUT_MS`. */
  timeoutMs?: number;
  lang?: string;
}

interface Exchange {
  response: ResponseLike;
  /** The response body ('' for HEAD requests). */
  body: string;
}

/** Settles like `promise`, or rejects as soon as `signal` aborts, whether or not the promise honours it. */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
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

/**
 * One request, body included. Cookies are never sent or stored: the app has no accounts, and expo/fetch
 * (the global fetch on Android and iOS) defaults to `credentials: 'include'`. The timeout and the
 * caller's abort also cover the body, because expo/fetch resolves as soon as the headers arrive.
 * An error status counts even when its body is lost: the status says what went wrong (a 429 still
 * carries its retry delay), the body only adds detail.
 */
async function request(
  options: EmbedClientOptions,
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

/** Maps an unsuccessful status from any X endpoint to the error users see. Rate limits and 5xx stay retryable. */
function httpError(response: ResponseLike, notFound: string, detail: string): EngineError {
  const { status } = response;
  if (status === 404) return new EngineError('not_found', notFound, { status, detail });
  if (status === 429) {
    return new EngineError('rate_limited', 'X is limiting requests', { status, retryAfterMs: retryAfterMs(response.headers) });
  }
  if (status >= 500) return new EngineError('network', 'X is having trouble', { status, detail: `HTTP ${status}` });
  if (status === 400 || status === 401 || status === 403) return new EngineError('x_changed', 'X rejected the request', { status, detail });
  return new EngineError('unknown', `Unexpected HTTP ${status}`, { status, detail });
}

/** Fetches the raw embed JSON for a post id, mapping HTTP outcomes to engine errors. */
export async function fetchEmbed(id: string, options: EmbedClientOptions, signal?: AbortSignal): Promise<unknown> {
  if (!/^\d{1,20}$/.test(id)) throw new EngineError('invalid_link', 'Not a valid post id', { detail: `id=${id}` });
  const { response, body } = await request(options, embedUrl(id, options.lang), { headers: { Accept: 'application/json' } }, signal);
  const status = response.status;
  const trimmed = body.trim();
  if (!response.ok) {
    const snippet = trimmed.slice(0, 200);
    throw httpError(response, 'Post not found', snippet ? `HTTP ${status} for ${id}: ${snippet}` : `HTTP ${status} for ${id}`);
  }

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

/** Classifies where a short link leads, including the post behind X's login-wall redirect form. */
function classifyDestination(url: string): ParsedInput {
  const direct = parseInput(url);
  if (direct.kind !== 'x_other') return direct;
  const behindLogin = /[?&]redirect_after_login=([^&#]+)/.exec(url)?.[1];
  if (!behindLogin) return direct;
  try {
    const target = decodeURIComponent(behindLogin);
    const parsed = parseInput(target.startsWith('/') ? `https://x.com${target}` : target);
    return parsed.kind === 'post' ? parsed : direct;
  } catch {
    return direct; // malformed percent-encoding
  }
}

/** Reads the post a t.co / pic.x.com redirect ends at, including X's login-wall redirect form. */
export function postFromRedirect(finalUrl: string | undefined): ParsedInput | undefined {
  if (!finalUrl) return undefined;
  const target = classifyDestination(finalUrl);
  // Still a short link (redirect not followed) or nothing recognizable: not resolved.
  return target.kind === 'empty' || target.kind === 'invalid' || target.kind === 'short_link' ? undefined : target;
}

/** Resolves a redirect's Location against the URL that sent it (without `new URL()`, like `splitUrl`). */
export function resolveLocation(location: string, base: string): string | undefined {
  const value = location.trim();
  if (!value) return undefined;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return value;
  const origin = /^(https?:)\/\/[^/?#]+/i.exec(base);
  if (!origin) return undefined;
  if (value.startsWith('//')) return `${origin[1]}${value}`;
  if (value.startsWith('/')) return `${origin[0]}${value}`;
  // A query alone keeps the base path; a fragment alone keeps its query too.
  if (value.startsWith('?')) return `${base.replace(/[?#].*$/, '')}${value}`;
  if (value.startsWith('#')) return `${base.replace(/#.*$/, '')}${value}`;
  // A relative path replaces the last segment of the base path.
  const directory = base
    .slice(origin[0].length)
    .replace(/[?#].*$/, '')
    .replace(/[^/]*$/, '');
  return `${origin[0]}${directory || '/'}${value}`;
}

/** Short links can point at other short links; give up after this many requests. */
const MAX_SHORT_LINK_HOPS = 3;

/**
 * One HEAD request to a short-link host, not following its redirect: returns where the redirect
 * points (classified locally) so nothing beyond X's short-link hosts is ever contacted.
 */
async function shortLinkHop(options: EmbedClientOptions, url: string, signal: AbortSignal | undefined): Promise<ParsedInput> {
  const { response } = await request(options, url, { method: 'HEAD', redirect: 'manual' }, signal);
  const { status } = response;
  if (status >= 300 && status < 400) {
    const location = response.headers.get('location');
    const next = location ? resolveLocation(location, url) : undefined;
    if (!next) {
      throw new EngineError('x_changed', 'Unexpected response from X', { status, detail: `HTTP ${status} without Location from ${url}` });
    }
    const target = classifyDestination(next);
    if (target.kind === 'empty' || target.kind === 'invalid') {
      throw new EngineError('not_x_link', 'This link leads outside X', { status, detail: `short link ${url} → ${next}` });
    }
    return target;
  }
  // Some fetch implementations follow redirects anyway (React Native's own ignores `redirect`).
  const landed = postFromRedirect(response.url);
  if (landed) return landed;
  if (response.ok) {
    throw new EngineError('unsupported_x_link', "This link doesn't lead to a post", {
      status,
      detail: `short link ${url} → ${response.url || 'unknown'} (HTTP ${status})`,
    });
  }
  throw httpError(response, 'This short link is broken', `short link ${url} (HTTP ${status})`);
}

/**
 * Follows a t.co / pic.x.com / pic.twitter.com link through at most `MAX_SHORT_LINK_HOPS` short-link
 * redirects. A post is returned without requesting x.com; anywhere else is classified, never visited.
 */
async function followShortLink(options: EmbedClientOptions, url: string, requestOptions: RequestOptions = {}): Promise<ParsedInput> {
  const { signal, silentRetry } = requestOptions;
  let target = parseInput(url);
  for (let hops = 0; target.kind === 'short_link'; hops++) {
    if (hops === MAX_SHORT_LINK_HOPS) {
      throw new EngineError('not_found', 'This short link is broken', { detail: `more than ${MAX_SHORT_LINK_HOPS} redirects from ${url}` });
    }
    const hop = target.url;
    target = await withSilentRetry(() => shortLinkHop(options, hop, signal), silentRetry);
  }
  if (target.kind === 'empty' || target.kind === 'invalid') throw new EngineError('invalid_link', 'Not a short link', { detail: url });
  return target;
}

/**
 * Fetches the public preview of a Telegram post (t.me's embed page) and reads it. Statuses map as X's do; Telegram
 * answers a missing post or channel with a page that says so, which `normalizeTelegramEmbed` reads.
 */
export async function fetchTelegramPost(id: string, options: EmbedClientOptions, signal?: AbortSignal): Promise<Post> {
  const url = telegramEmbedUrl(id);
  const { response, body } = await request(options, url, { headers: { Accept: 'text/html' } }, signal);
  if (!response.ok) {
    const error = httpError(response, 'Post not found', `HTTP ${response.status} for ${id}`);
    throw new EngineError(error.code, error.message.replace(/\bX\b/g, 'Telegram'), {
      status: error.status,
      retryAfterMs: error.retryAfterMs,
      detail: error.detail,
    });
  }
  if (!body.trim()) throw new EngineError('not_found', 'Post not found', { status: response.status, detail: `empty body for ${id}` });
  return normalizeTelegramEmbed(body, id);
}

export function createEmbedClient(options: EmbedClientOptions): XClient {
  return {
    async getPost(id, requestOptions) {
      if (isTelegramId(id)) {
        return withSilentRetry(() => fetchTelegramPost(id, options, requestOptions?.signal), requestOptions?.silentRetry);
      }
      const raw = await withSilentRetry(() => fetchEmbed(id, options, requestOptions?.signal), requestOptions?.silentRetry);
      return normalizePost(raw, id);
    },
    async resolveShortLink(url, requestOptions) {
      return followShortLink(options, url, requestOptions);
    },
  };
}
