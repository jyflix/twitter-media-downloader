/**
 * Asks several independent sources for a post, so that no single one of them has to work.
 *
 * They're asked in order. The next one joins in when a source fails, or hasn't answered within `HEDGE_MS`; the first
 * full answer wins and the others are cancelled. A reason only the post itself can have (deleted, suspended,
 * protected…) is an answer too: it ends the lookup.
 */
import { EngineError, type EngineErrorCode, type NoMediaKind, toEngineError, type UnavailableReason } from '../errors';
import type { Post } from '../types';
import type { PostSource } from './source';

/** How long a source may take before the next one is asked as well. */
export const HEDGE_MS = 3_000;
/** How long a source that was out of order, or slower than `HEDGE_MS`, is asked last. */
export const REST_MS = 120_000;

/** What X, or the author, decided about the post. Another source must not be asked to get around it. */
const FINAL_REASONS: ReadonlySet<UnavailableReason> = new Set([
  'suspended',
  'protected',
  'age_restricted',
  'withheld',
  'violated_rules',
  'deleted',
  'media_removed',
]);
/** What a post holds instead of a file. "Text only" isn't here: a source that missed the media would say the same. */
const FINAL_KINDS: ReadonlySet<NoMediaKind> = new Set(['broadcast', 'space', 'stream_only']);

function isFinal(error: EngineError): boolean {
  if (error.code === 'unavailable') return FINAL_REASONS.has(error.unavailableReason ?? 'other');
  return error.code === 'no_media' && FINAL_KINDS.has(error.noMediaKind ?? 'text_only');
}

/** Failures of the source itself, which say nothing about the post. */
const SOURCE_FAILURES: ReadonlySet<EngineErrorCode> = new Set(['network', 'rate_limited', 'x_changed', 'unknown']);

/** When every source fails, the user sees the failure that says most about the post. Best first. */
const TELLING: readonly ((error: EngineError) => boolean)[] = [
  (error) => error.code === 'unavailable' && (error.unavailableReason ?? 'other') !== 'other',
  (error) => error.code === 'no_media',
  (error) => error.code === 'not_found',
  (error) => error.code === 'unavailable',
  (error) => error.code === 'rate_limited',
  (error) => error.code === 'network',
  (error) => error.code === 'x_changed',
];

export function mostTelling(failures: readonly EngineError[]): EngineError {
  for (const tells of TELLING) {
    const failure = failures.find(tells);
    if (failure) return failure;
  }
  return failures[0] ?? new EngineError('unknown', 'No source to ask');
}

export type Lookup = (id: string, signal?: AbortSignal) => Promise<Post>;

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
      const failures: EngineError[] = [];
      const controller = new AbortController();
      let partial: Post | undefined;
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

      const succeed = (post: Post) => {
        const now = Date.now();
        // A source that never answers would otherwise cost every lookup its `hedgeMs`.
        for (const [source, since] of asked) if (now - since >= hedgeMs) resting.set(source, now + REST_MS);
        settle(() => resolve(post));
      };

      const askNext = () => {
        clearTimeout(hedge);
        const source = queue.shift();
        if (!source) {
          if (asked.size > 0) return;
          if (partial) succeed(partial);
          else settle(() => reject(mostTelling(failures)));
          return;
        }
        asked.set(source, Date.now());
        if (queue.length > 0) hedge = setTimeout(askNext, hedgeMs);
        source.load(id, controller.signal).then(
          (found) => {
            if (settled) return;
            asked.delete(source);
            resting.delete(source);
            if (!found.partial) {
              succeed(found.post);
              return;
            }
            partial ??= found.post;
            askNext();
          },
          (error: unknown) => {
            if (settled) return;
            asked.delete(source);
            const failure = toEngineError(error);
            if (SOURCE_FAILURES.has(failure.code)) resting.set(source, Date.now() + Math.max(REST_MS, failure.retryAfterMs ?? 0));
            else resting.delete(source);
            if (isFinal(failure)) {
              settle(() => reject(failure));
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
