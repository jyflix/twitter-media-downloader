/**
 * Loads posts for the UI (`loadPost`). On top of the engine's lookup it adds a small cache in memory, "still looking"
 * hints after 4 s and 7 s, one retry nobody sees, and errors that heal by themselves: a rate limit retries when its
 * wait is over, a lost connection when it's back. docs/DESIGN.md 8.11 and 9.3 have the rules.
 */
import { Image } from 'expo-image';
import { AppState } from 'react-native';

import {
  AVATAR_HOSTS,
  abortableSleep,
  EngineError,
  isOnHosts,
  MEDIA_HOSTS,
  type ParsedInput,
  type Post,
  type SilentRetry,
  toEngineError,
} from '@/engine';

import { xClient } from './client';
import { checkOffline, offlineWithin, onReconnect } from './network';
import { resolvePolicy, timings } from './timings';

/** What a post screen loads: a post id, or a short link that still has to be followed. */
type PostTarget = { id: string; mediaIndex?: number } | { shortLink: string };

/** How an error retries by itself: when the rate-limit countdown ends, or 500 ms after the connection returns. */
export type AutoRetry = 'countdown' | 'reconnect';

export type PostQuery =
  | { status: 'loading'; phase: 'resolving' | 'fetching'; slow: boolean; verySlow: boolean }
  | { status: 'success'; post: Post; mediaIndex?: number }
  | {
      status: 'error';
      error: EngineError;
      /** Rate limits: when the wait ends. */
      retryAt?: number;
      /** Set when the load will start again by itself; absent when only the user can retry. */
      autoRetry?: AutoRetry;
    };

const cache = new Map<string, { post: Post; at: number }>();

export function getCachedPost(id: string): Post | undefined {
  const entry = cache.get(id);
  if (!entry) return undefined;
  if (Date.now() - entry.at > resolvePolicy.cacheFor) {
    cache.delete(id);
    return undefined;
  }
  return entry.post;
}

function remember(id: string, post: Post): void {
  cache.delete(id);
  cache.set(id, { post, at: Date.now() });
  while (cache.size > resolvePolicy.cacheSize) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

/** A `network` failure where the request never got through: not a timeout, and not a server answering with a 5xx. */
function isConnectionError(error: EngineError): boolean {
  return error.code === 'network' && error.detail !== 'timeout' && !(error.status !== undefined && error.status >= 500);
}

/** When the app was last left. */
let leftAt = 0;
AppState.addEventListener('change', (state) => {
  if (state === 'background') leftAt = Date.now();
});

/** How often a lookup that was cut off checks whether the app is back in front. */
const FRONT_CHECK_MS = 250;

/**
 * The retry nobody sees: one, 1500 ms after a `network` failure that arrived within 10 s of its request, never after a
 * timeout. A connection error while the device goes offline isn't retried, because it becomes an `offline` error.
 *
 * iOS and newer Androids suspend an app soon after it's left, and its requests with it. On return they have failed or run
 * out of time, which says nothing about the connection. So a lookup during which the app was left gets its retry as soon
 * as the app is back, whatever the `network` failure was.
 */
function silentRetry(signal: AbortSignal | undefined): SilentRetry {
  return async (error, elapsedMs) => {
    if (error.code !== 'network') return false;
    if (leftAt >= Date.now() - elapsedMs) {
      while (AppState.currentState === 'background') await abortableSleep(FRONT_CHECK_MS, signal);
      return true;
    }
    if (error.detail === 'timeout' || elapsedMs > resolvePolicy.silentRetryWithin) return false;
    const failedAt = Date.now();
    if (isConnectionError(error) && (await offlineWithin(resolvePolicy.offlineWithin, signal))) return false;
    await abortableSleep(Math.max(0, timings.silentRetry - (Date.now() - failedAt)), signal);
    return true;
  };
}

/**
 * `error`, or `offline` in its place when the device lost its connection: within 1000 ms of a connection error, or at
 * the moment of a timeout. A 5xx is an answer, so the connection worked.
 */
async function offlineInstead(error: EngineError, signal: AbortSignal | undefined): Promise<EngineError> {
  if (error.code !== 'network') return error;
  const offline = isConnectionError(error)
    ? await offlineWithin(resolvePolicy.offlineWithin, signal)
    : error.detail === 'timeout' && (await checkOffline());
  return offline ? new EngineError('offline', "You're offline", { detail: error.detail, cause: error }) : error;
}

/** A post, from the cache when it's fresh. A lost connection rejects as `offline`. */
export async function fetchPost(id: string, signal?: AbortSignal): Promise<Post> {
  const cached = getCachedPost(id);
  if (cached) return cached;
  if (await checkOffline()) throw new EngineError('offline', "You're offline");
  try {
    const post = await xClient.getPost(id, { signal, silentRetry: silentRetry(signal) });
    // A source that knows more may answer the next time.
    if (!post.provisional) remember(id, post);
    return post;
  } catch (raw) {
    throw await offlineInstead(toEngineError(raw), signal);
  }
}

/**
 * Asks for the sizes of post `id`'s files. `learned` gets the post with all sizes so far each time one comes; what
 * was learned is kept for the next time as well. Never rejects.
 */
async function learnFileSizes(id: string, post: Post, signal: AbortSignal, learned: (post: Post) => void): Promise<void> {
  const sized = await xClient.withFileSizes?.(post, signal, learned).catch(() => undefined);
  const entry = cache.get(id);
  if (sized && entry?.post === post) entry.post = sized;
}

/** Waits for `promise`, but no longer than `ms`. */
function atMost(ms: number, promise: Promise<void>): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    void promise.then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/** Follows a short link to the post it points at. */
export async function resolveShortLink(url: string, signal?: AbortSignal): Promise<{ id: string; mediaIndex?: number }> {
  if (await checkOffline()) throw new EngineError('offline', "You're offline");
  let parsed: ParsedInput;
  try {
    parsed = await xClient.resolveShortLink(url, { signal, silentRetry: silentRetry(signal) });
  } catch (raw) {
    throw await offlineInstead(toEngineError(raw), signal);
  }
  if (parsed.kind === 'post') return { id: parsed.id, mediaIndex: parsed.mediaIndex };
  if (parsed.kind === 'other_site') {
    throw new EngineError('not_x_link', 'This link leads outside X', { detail: `${url} → ${parsed.url}` });
  }
  if (parsed.kind === 'x_other') {
    throw new EngineError('unsupported_x_link', "This link doesn't lead to a post", { detail: `${url} → ${parsed.url}` });
  }
  // The error card tells a broken link from a missing post by "short link" at the start of the detail.
  throw new EngineError('not_found', 'This short link is broken', { detail: `short link ${url} led to ${parsed.kind}` });
}

/**
 * The images a post shows first: the author's avatar, and for each media item its placeholder (`small`) and the image
 * over it (`medium`), the same ones that `mediaImages()` (src/features/post/media.ts) picks. Only URLs on X's image
 * servers: an empty or other URL never reaches `Image.prefetch()`.
 */
export function postImageUrls(post: Post): string[] {
  const urls: string[] = [];
  const add = (url: string | undefined, hosts: readonly string[]) => {
    if (isOnHosts(url, hosts) && !urls.includes(url)) urls.push(url);
  };
  add(post.author.avatarUrl, AVATAR_HOSTS);
  for (const { thumbnail } of post.media) {
    add(thumbnail.medium || thumbnail.large, MEDIA_HOSTS);
    add(thumbnail.small, MEDIA_HOSTS);
  }
  return urls;
}

/** Starts loading the post's images into memory and disk. Never awaited: each image fades in as it decodes. */
function prefetchPostImages(post: Post): void {
  const urls = postImageUrls(post);
  if (urls.length > 0) void Image.prefetch(urls, 'memory-disk').catch(() => false);
}

/** The state a load starts in: `success` right away for a cached post, otherwise loading. */
export function initialPostQuery(target: PostTarget): PostQuery {
  if ('id' in target) {
    const post = getCachedPost(target.id);
    if (post) return { status: 'success', post, mediaIndex: target.mediaIndex };
    return { status: 'loading', phase: 'fetching', slow: false, verySlow: false };
  }
  return { status: 'loading', phase: 'resolving', slow: false, verySlow: false };
}

interface LoadPostOptions {
  /** Receives each state of the load, the first one a microtask after the call (never synchronously). */
  report: (query: PostQuery) => void;
  /** Asks for the load to start over by itself. Called at most once per load. */
  retry: (reason: AutoRetry) => void;
  /** Automatic rate-limit retries already made in a row; after 3, rate limits wait for the user. */
  rateLimitRetries?: number;
}

/**
 * Loads `target` once and reports its states: loading (with the 4 s and 7 s hints, which run from the start and
 * are never reset by short-link hops or a silent retry), then success or error. A success is reported once more for
 * each size of its files that comes late. Returns a function that stops it: the request is cancelled and no timer or
 * reconnect listener is left behind.
 */
export function loadPost(target: PostTarget, { report, retry, rateLimitRetries = 0 }: LoadPostOptions): () => void {
  const controller = new AbortController();
  const { signal } = controller;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const cleanups: (() => void)[] = [];
  let retried = false;

  const show = (query: PostQuery) => {
    if (!signal.aborted) report(query);
  };
  const after = (ms: number, run: () => void) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (!signal.aborted) run();
    }, ms);
    timers.add(timer);
    return timer;
  };
  const retryOnce = (reason: AutoRetry) => {
    if (retried || signal.aborted) return;
    retried = true;
    retry(reason);
  };
  const stop = () => {
    controller.abort();
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    for (const cleanup of cleanups.splice(0)) cleanup();
  };

  /** Reports the post with the sizes known after `wait` ms at most, and once more for each size that comes later. */
  const succeed = async (id: string, post: Post, mediaIndex: number | undefined, wait: number) => {
    let sized = post;
    let shown = false;
    const showPost = () => show({ status: 'success', post: sized, mediaIndex });
    const sizes = learnFileSizes(id, post, signal, (next) => {
      sized = next;
      if (shown) showPost();
    });
    if (wait > 0) await atMost(wait, sizes);
    shown = true;
    showPost();
  };

  const first = initialPostQuery(target);
  if (first.status === 'success' && 'id' in target) {
    // From the cache: shown at once. Its sizes are missing only when the load before this one was stopped early.
    queueMicrotask(() => void succeed(target.id, first.post, first.mediaIndex, 0));
    return stop;
  }
  queueMicrotask(() => show(first));

  let phase: 'resolving' | 'fetching' = 'id' in target ? 'fetching' : 'resolving';
  let slow = false;
  let verySlow = false;
  const loading = () => show({ status: 'loading', phase, slow, verySlow });
  const hints = [
    after(timings.stillLooking, () => {
      slow = true;
      loading();
    }),
    after(timings.slowConnection, () => {
      verySlow = true;
      loading();
    }),
  ];

  const fail = (error: EngineError) => {
    if (error.code === 'rate_limited') {
      const wait = Math.max(resolvePolicy.rateLimitMinWait, error.retryAfterMs ?? resolvePolicy.rateLimitWait);
      const auto = wait <= resolvePolicy.rateLimitAutoWait && rateLimitRetries < resolvePolicy.rateLimitAutoRetries;
      show({ status: 'error', error, retryAt: Date.now() + wait, ...(auto ? { autoRetry: 'countdown' as const } : {}) });
      if (auto) after(wait, () => retryOnce('countdown'));
      return;
    }
    if (error.code === 'offline' || error.code === 'network') {
      show({ status: 'error', error, autoRetry: 'reconnect' });
      cleanups.push(onReconnect(() => after(timings.reconnectDelay, () => retryOnce('reconnect'))));
      return;
    }
    show({ status: 'error', error });
  };

  const clearHints = () => {
    for (const timer of hints) {
      clearTimeout(timer);
      timers.delete(timer);
    }
  };

  void (async () => {
    try {
      const resolved = 'id' in target ? target : await resolveShortLink(target.shortLink, signal);
      if (phase === 'resolving') {
        phase = 'fetching';
        loading();
      }
      const post = await fetchPost(resolved.id, signal);
      prefetchPostImages(post);
      clearHints();
      await succeed(resolved.id, post, resolved.mediaIndex, timings.fileSizes);
    } catch (raw) {
      const error = toEngineError(raw);
      if (error.code !== 'cancelled' && !signal.aborted) fail(error);
    } finally {
      clearHints();
    }
  })();

  return stop;
}
