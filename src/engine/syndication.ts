/**
 * Client for X's public embed endpoint (the one embedded posts on websites use).
 *
 * No account, cookie or API key is involved: the endpoint is public and only needs a token derived
 * from the post id. Network access goes through an injected `fetch` so the engine stays testable.
 */
import { EngineError, isAbortError } from './errors';
import { parseInput } from './links';
import { normalizePost } from './normalize';
import { embedToken } from './token';
import type { ParsedInput, Post } from './types';

export interface ResponseLike {
  ok: boolean;
  status: number;
  url?: string;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}

export type FetchLike = (
  url: string,
  init?: { method?: string; signal?: AbortSignal; headers?: Record<string, string> },
) => Promise<ResponseLike>;

export interface RequestOptions {
  signal?: AbortSignal;
}

export interface XClient {
  /** Loads a post and its downloadable media. Throws `EngineError`. */
  getPost(id: string, options?: RequestOptions): Promise<Post>;
  /** Follows a t.co / pic.x.com short link and parses where it leads. Throws `EngineError`. */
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
  /** Per-request timeout. Default 15 s. */
  timeoutMs?: number;
  lang?: string;
}

async function request(
  options: EmbedClientOptions,
  url: string,
  init: { method?: string; headers?: Record<string, string> },
  outer: AbortSignal | undefined,
): Promise<ResponseLike> {
  if (outer?.aborted) throw new EngineError('cancelled', 'Cancelled');
  const timed = withTimeout(outer, options.timeoutMs ?? 15_000);
  try {
    return await options.fetch(url, { ...init, signal: timed.signal });
  } catch (error) {
    if (outer?.aborted) throw new EngineError('cancelled', 'Cancelled', { cause: error });
    if (timed.timedOut()) {
      throw new EngineError('network', 'X took too long to respond', { detail: 'timeout', cause: error });
    }
    if (isAbortError(error)) throw new EngineError('cancelled', 'Cancelled', { cause: error });
    const message = error instanceof Error ? error.message : String(error);
    throw new EngineError('network', "Couldn't reach X", { detail: message, cause: error });
  } finally {
    timed.dispose();
  }
}

/** Fetches the raw embed JSON for a post id, mapping HTTP outcomes to engine errors. */
export async function fetchEmbed(id: string, options: EmbedClientOptions, signal?: AbortSignal): Promise<unknown> {
  if (!/^\d{1,20}$/.test(id)) throw new EngineError('invalid_link', 'Not a valid post id', { detail: `id=${id}` });
  const response = await request(options, embedUrl(id, options.lang), { headers: { Accept: 'application/json' } }, signal);
  const status = response.status;
  let body = '';
  try {
    body = await response.text();
  } catch (error) {
    if (signal?.aborted) throw new EngineError('cancelled', 'Cancelled', { cause: error });
    throw new EngineError('network', 'The connection dropped', { detail: 'body read failed', status, cause: error });
  }

  if (status === 404) throw new EngineError('not_found', 'Post not found', { status, detail: `404 for ${id}` });
  if (status === 429) {
    throw new EngineError('rate_limited', 'X is limiting requests', { status, retryAfterMs: retryAfterMs(response.headers) });
  }
  if (status >= 500) throw new EngineError('network', 'X is having trouble', { status, detail: `HTTP ${status}` });
  if (status === 400 || status === 401 || status === 403) {
    throw new EngineError('x_changed', 'X rejected the request', { status, detail: `HTTP ${status}: ${body.slice(0, 200)}` });
  }
  if (!response.ok) throw new EngineError('unknown', `Unexpected HTTP ${status}`, { status, detail: body.slice(0, 200) });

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

/** Reads the post a t.co / pic.x.com redirect ends at, including X's login-wall redirect form. */
export function postFromRedirect(finalUrl: string | undefined): ParsedInput | undefined {
  if (!finalUrl) return undefined;
  const direct = parseInput(finalUrl);
  if (direct.kind === 'post') return direct;
  const redirect = /[?&]redirect_after_login=([^&#]+)/.exec(finalUrl)?.[1];
  if (redirect) {
    try {
      const target = decodeURIComponent(redirect);
      const parsed = parseInput(target.startsWith('/') ? `https://x.com${target}` : target);
      if (parsed.kind === 'post') return parsed;
    } catch {
      // fall through
    }
  }
  // Still a short link (redirect not followed) or nothing recognizable: not resolved.
  return direct.kind === 'empty' || direct.kind === 'invalid' || direct.kind === 'short_link' ? undefined : direct;
}

export function createEmbedClient(options: EmbedClientOptions): XClient {
  return {
    async getPost(id, requestOptions) {
      const raw = await fetchEmbed(id, options, requestOptions?.signal);
      return normalizePost(raw, id);
    },
    async resolveShortLink(url, requestOptions) {
      const response = await request(options, url, { method: 'HEAD' }, requestOptions?.signal);
      const parsed = postFromRedirect(response.url);
      if (parsed) return parsed;
      if (response.status === 404) throw new EngineError('not_found', 'This short link is broken', { status: 404 });
      throw new EngineError('unsupported_x_link', "This link doesn't lead to a post", {
        detail: `short link ${url} → ${response.url ?? 'unknown'} (HTTP ${response.status})`,
      });
    },
  };
}
