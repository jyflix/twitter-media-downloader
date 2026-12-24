/**
 * Asks several independent sources for a post, so that no single one of them has to work.
 *
 * They're asked in order. The next one joins in when a source fails, or hasn't answered within `HEDGE_MS`; the first
 * full answer wins and the others are cancelled. A reason only the post itself can have (deleted, suspended,
 * protected…) is an answer too, and so is X not showing the post: both end the lookup.
 */
import { EngineError, type NoMediaKind, toEngineError } from '../errors';
import type { Post } from '../types';
import type { PostSource } from './source';

/** How long a source may take before the next one is asked as well. */
export const HEDGE_MS = 3_000;
/** How long a source that took longer than `HEDGE_MS`, or asked for a pause, is asked last. */
export const REST_MS = 120_000;

/** Codes that say, coming from X's page, that there's no such post, or nothing to see in it. */
const NOTHING_THERE: ReadonlySet<EngineError['code']> = new Set(['not_found', 'no_media']);

/** What a post holds instead of a file. "Text only" isn't here: a source that missed the media would say the same. */
const FINAL_KINDS: ReadonlySet<NoMediaKind> = new Set(['broadcast', 'space', 'stream_only']);

interface Failure {
  error: EngineError;
  /** X's own answer (`PostSource.isX`). */
  fromX: boolean;
}

/**
 * Whether a failure ends the lookup. When X or the author decided that a post isn't shown, no other source may be asked
 * to get around it. Without a reason, only X's own word counts: another service may just have trouble with the post.
 */
function isFinal({ error, fromX }: Failure): boolean {
  if (error.code === 'unavailable') return fromX || (error.unavailableReason ?? 'other') !== 'other';
  return error.code === 'no_media' && FINAL_KINDS.has(error.noMediaKind ?? 'text_only');
}

/** When every source fails, the user sees the failure that says most about the post. Best first. */
const TELLING: readonly EngineError['code'][] = ['no_media', 'not_found', 'unavailable', 'rate_limited', 'network', 'x_changed'];

export function mostTelling(failures: readonly Failure[]): EngineError {
  for (const code of TELLING) {
    const failure = failures.find(({ error }) => error.code === code);
    if (!failure) continue;
    const { error } = failure;
    // The other services say the same when they can't reach X themselves.
    const gone = code === 'not_found' || code === 'unavailable';
    const confirmed = failures.some((other) => other.fromX && other.error.code === code);
    return gone && !confirmed ? new EngineError(code, error.message, { ...error, unsure: true }) : error;
  }
  return failures[0]?.error ?? new EngineError('unknown', 'No source to ask');
}

/** What X's page shows. Where it cut a long text, the whole of it comes from `other`. The media never do. */
function uncut(shown: Post, other: Post | undefined): Post {
  if (!shown.provisional || !other) return shown;
  const { text, segments, provisional } = other;
  return { ...shown, text, segments, provisional };
}

/** Of two answers that wait for X's word, the one with more of the post: with media first, then with every quality. */
function fuller(one: Post, other: Post | undefined): Post {
  const worth = ({ media, provisional }: Post) => (media.length > 0 ? 2 : 0) + (provisional ? 0 : 1);
  return other && worth(other) > worth(one) ? other : one;
}

type Lookup = (id: string, signal?: AbortSignal) => Promise<Post>;

export function createLookup(sources: readonly PostSource[], hedgeMs: number = HEDGE_MS): Lookup {
  /** Until when a source is asked last. */
  const resting = new Map<PostSource, number>();

  const inOrder = (): PostSource[] => {
    const now = Date.now();
    const rests = (source: PostSource) => (resting.get(source) ?? 0) > now;
    return [...sources.filter((source) => !rests(source)), ...sources.filter(rests)];
  };

  return (id, signal) =>
    new Promise<Post>((resolve, reject) => {
      const queue = inOrder();
      /** Sources that haven't answered yet, and when each was asked. */
      const asked = new Map<PostSource, number>();
      const failures: Failure[] = [];
      const controller = new AbortController();
      /** What X's own page shows of a long post without media. Someone else may have the whole text. */
      let cut: Post | undefined;
      /** Another source's sensitive post, which waits for X's word. */
      let waiting: Post | undefined;
      let hedge: ReturnType<typeof setTimeout> | undefined;
      let settled = false;

      const settle = (finish: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(hedge);
        signal?.removeEventListener('abort', cancel);
        controller.abort();
        finish();
      };
      const cancel = () => settle(() => reject(new EngineError('cancelled', 'Cancelled')));

      // A source that keeps lookups waiting rests, so it slows down only one. One that fails quickly costs nothing.
      const isSlow = (since: number) => Date.now() - since >= hedgeMs;
      const rest = (source: PostSource, pauseMs = 0) => resting.set(source, Date.now() + Math.max(REST_MS, pauseMs));

      const succeed = (post: Post) => {
        for (const [source, since] of asked) if (isSlow(since)) rest(source);
        settle(() => resolve(post));
      };

      const askNext = () => {
        clearTimeout(hedge);
        const source = queue.shift();
        if (!source) {
          if (asked.size > 0) return;
          // X hides some sensitive posts from people who aren't signed in. When its page couldn't be asked, the word of
          // another source that the post isn't shown has to do.
          const hidden = failures.some(({ error, fromX }) => error.code === 'unavailable' || (fromX && NOTHING_THERE.has(error.code)));
          const post = cut ?? (hidden ? undefined : waiting);
          if (post) succeed(post);
          else settle(() => reject(mostTelling(failures)));
          return;
        }
        const since = Date.now();
        asked.set(source, since);
        if (queue.length > 0) hedge = setTimeout(askNext, hedgeMs);
        source.load(id, controller.signal).then(
          ({ post, partial }) => {
            if (settled) return;
            asked.delete(source);
            // However long it took, nobody was faster.
            resting.delete(source);
            if (source.isX === true) {
              // X shows the post, and its page decides which media. Only the rest of a long text is missing.
              if (waiting || !partial) return succeed(uncut(post, waiting));
              cut = post;
            } else {
              if (cut && partial) return succeed(uncut(cut, post));
              // An answer without media is no better than the one that waits with them.
              if (!partial && !(waiting && post.media.length === 0)) return succeed(post);
              waiting = fuller(post, waiting);
            }
            askNext();
          },
          (raw: unknown) => {
            if (settled) return;
            asked.delete(source);
            const failure: Failure = { error: toEngineError(raw), fromX: source.isX === true };
            if (failure.error.code === 'rate_limited' || isSlow(since)) rest(source, failure.error.retryAfterMs);
            else resting.delete(source);
            if (isFinal(failure)) {
              settle(() => reject(failure.error));
              return;
            }
            failures.push(failure);
            askNext();
          },
        );
      };

      if (signal?.aborted) {
        cancel();
        return;
      }
      signal?.addEventListener('abort', cancel);
      askNext();
    });
}
