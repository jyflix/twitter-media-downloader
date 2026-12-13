/**
 * Loading posts for the UI: a small in-memory cache, short-link resolution, a "this is taking a
 * while" flag, and self-healing errors (rate limits retry after X's cooldown, offline errors retry
 * when the connection comes back).
 */
import { useEffect, useState } from 'react';

import { EngineError, type ParsedInput, type Post, toEngineError } from '@/engine';

import { xClient } from './client';
import { checkOffline, onReconnect } from './network';

/** What a post screen loads: a post id, or a short link that still has to be followed. */
export type PostTarget = { id: string; mediaIndex?: number } | { shortLink: string };

export type PostQuery =
  | { status: 'loading'; phase: 'resolving' | 'fetching'; slow: boolean }
  | { status: 'success'; post: Post; mediaIndex?: number }
  | { status: 'error'; error: EngineError; retryAt?: number };

const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX = 40;
/** After this long, the loading state says it's still working. */
const SLOW_AFTER_MS = 4_000;
/** Longest automatic wait after a rate limit; longer ones wait for the user. */
const MAX_AUTO_RETRY_MS = 90_000;
const DEFAULT_RATE_LIMIT_MS = 30_000;

const cache = new Map<string, { post: Post; at: number }>();

export function getCachedPost(id: string): Post | undefined {
  const entry = cache.get(id);
  if (!entry) return undefined;
  if (Date.now() - entry.at > CACHE_TTL_MS) {
    cache.delete(id);
    return undefined;
  }
  return entry.post;
}

function remember(id: string, post: Post): void {
  cache.delete(id);
  cache.set(id, { post, at: Date.now() });
  while (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/** Fetches a post (from cache when fresh). Offline failures come back as `offline`. */
export async function fetchPost(id: string, signal?: AbortSignal): Promise<Post> {
  const cached = getCachedPost(id);
  if (cached) return cached;
  if (await checkOffline()) throw new EngineError('offline', "You're offline");
  try {
    const post = await xClient.getPost(id, { signal });
    remember(id, post);
    return post;
  } catch (raw) {
    const error = toEngineError(raw);
    if (error.code === 'network' && (await checkOffline())) {
      throw new EngineError('offline', "You're offline", { detail: error.detail, cause: error });
    }
    throw error;
  }
}

/** Follows a short link to the post it points at. */
export async function resolveShortLink(url: string, signal?: AbortSignal): Promise<{ id: string; mediaIndex?: number }> {
  if (await checkOffline()) throw new EngineError('offline', "You're offline");
  const parsed: ParsedInput = await xClient.resolveShortLink(url, { signal });
  if (parsed.kind === 'post') return { id: parsed.id, mediaIndex: parsed.mediaIndex };
  if (parsed.kind === 'other_site') {
    throw new EngineError('not_x_link', 'This link leads outside X', { detail: `${url} → ${parsed.url}` });
  }
  if (parsed.kind === 'x_other') {
    throw new EngineError('unsupported_x_link', "This link doesn't lead to a post", { detail: `${url} → ${parsed.url}` });
  }
  throw new EngineError('not_found', 'This short link is broken', { detail: url });
}

/** Encodes every field of the target, so the same post opened at another photo starts over. */
function targetKey(target: PostTarget): string {
  return 'id' in target ? `id:${target.id}:${target.mediaIndex ?? ''}` : `link:${target.shortLink}`;
}

function initialState(target: PostTarget): PostQuery {
  if ('id' in target) {
    const post = getCachedPost(target.id);
    if (post) return { status: 'success', post, mediaIndex: target.mediaIndex };
    return { status: 'loading', phase: 'fetching', slow: false };
  }
  return { status: 'loading', phase: 'resolving', slow: false };
}

/**
 * Loads a post for display. `retry()` tries again immediately (also during a rate-limit countdown).
 * Pass `enabled: false` to hold off (for example until the screen is focused).
 */
export function usePost(target: PostTarget, enabled = true): PostQuery & { retry: () => void } {
  const key = targetKey(target);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string; query: PostQuery }>(() => ({ key, query: initialState(target) }));

  // A new target starts from its own initial state right away (no flash of the previous post).
  const query = state.key === key ? state.query : initialState(target);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` identifies the target; `attempt` re-runs it.
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timers: ReturnType<typeof setTimeout>[] = [];
    const cleanups: (() => void)[] = [];
    const update = (next: PostQuery) => {
      if (!controller.signal.aborted) setState({ key, query: next });
    };

    const cached = 'id' in target ? getCachedPost(target.id) : undefined;
    if (cached && 'id' in target) {
      update({ status: 'success', post: cached, mediaIndex: target.mediaIndex });
      return;
    }

    let phase: 'resolving' | 'fetching' = 'id' in target ? 'fetching' : 'resolving';
    let slow = false;
    update({ status: 'loading', phase, slow });
    const slowTimer = setTimeout(() => {
      slow = true;
      update({ status: 'loading', phase, slow });
    }, SLOW_AFTER_MS);
    timers.push(slowTimer);

    (async () => {
      try {
        const resolved = 'id' in target ? target : await resolveShortLink(target.shortLink, controller.signal);
        if (phase === 'resolving') {
          phase = 'fetching';
          update({ status: 'loading', phase, slow });
        }
        const post = await fetchPost(resolved.id, controller.signal);
        update({ status: 'success', post, mediaIndex: resolved.mediaIndex });
      } catch (raw) {
        const error = toEngineError(raw);
        if (error.code === 'cancelled' || controller.signal.aborted) return;
        if (error.code === 'rate_limited') {
          const wait = Math.max(1_000, error.retryAfterMs ?? DEFAULT_RATE_LIMIT_MS);
          update({ status: 'error', error, retryAt: Date.now() + wait });
          if (wait <= MAX_AUTO_RETRY_MS) timers.push(setTimeout(() => setAttempt((n) => n + 1), wait));
          return;
        }
        update({ status: 'error', error });
        if (error.code === 'offline' || error.code === 'network') {
          cleanups.push(onReconnect(() => setAttempt((n) => n + 1)));
        }
      } finally {
        clearTimeout(slowTimer);
      }
    })();

    return () => {
      controller.abort();
      for (const timer of timers) clearTimeout(timer);
      for (const cleanup of cleanups) cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` encodes every field of `target`; `attempt` re-runs it.
  }, [key, attempt, enabled]);

  return { ...query, retry: () => setAttempt((n) => n + 1) };
}
