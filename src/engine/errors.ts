/**
 * Every failure the user can see is an `EngineError` with one of the codes below ("Error taxonomy" in docs/PRODUCT.md).
 * The UI picks the words and the actions for each code (src/features/errors); messages in here are never shown.
 */
import type { Author } from './types';

export type EngineErrorCode =
  | 'invalid_link'
  | 'not_x_link'
  | 'unsupported_x_link'
  | 'not_found'
  | 'unavailable'
  | 'no_media'
  | 'rate_limited'
  | 'offline'
  | 'network'
  | 'x_changed'
  | 'download_failed'
  | 'storage_full'
  | 'permission_denied'
  | 'save_failed'
  | 'cancelled'
  | 'unknown';

/** Why X won't show a post (only for `unavailable`). */
export type UnavailableReason =
  'suspended' | 'protected' | 'age_restricted' | 'sensitive' | 'withheld' | 'violated_rules' | 'deleted' | 'media_removed' | 'other';

/** What a post contains when it has nothing downloadable (only for `no_media` / `unsupported_x_link`). */
export type NoMediaKind = 'text_only' | 'broadcast' | 'space' | 'link_card' | 'poll' | 'stream_only';

/** The post behind a `no_media` error: who posted it and what it says, for the preview on the error card. */
export interface ErrorPreview {
  author: Pick<Author, 'name' | 'handle' | 'avatarUrl' | 'avatarShape'>;
  /** The post's display text, as `Post.text` would hold it (may be empty). */
  text: string;
}

export interface EngineErrorOptions {
  /** Short technical detail, which tells some failures apart (a timeout, a broken short link). Never shown. */
  detail?: string;
  /** X's own explanation (tombstone text), safe to show to users. */
  xReason?: string;
  unavailableReason?: UnavailableReason;
  noMediaKind?: NoMediaKind;
  /** HTTP status, when the failure came from a response. */
  status?: number;
  /** When the caller may retry (rate limits). */
  retryAfterMs?: number;
  /** The post a `no_media` error is about (set by `normalizePost`). */
  preview?: ErrorPreview;
  /** X itself couldn't be asked whether the post is really gone (`not_found`, `unavailable`): trying again may find it. */
  unsure?: boolean;
  cause?: unknown;
}

export class EngineError extends Error {
  readonly code: EngineErrorCode;
  readonly detail?: string;
  readonly xReason?: string;
  readonly unavailableReason?: UnavailableReason;
  readonly noMediaKind?: NoMediaKind;
  readonly status?: number;
  readonly retryAfterMs?: number;
  readonly preview?: ErrorPreview;
  readonly unsure?: boolean;

  constructor(code: EngineErrorCode, message?: string, options: EngineErrorOptions = {}) {
    super(message ?? code);
    this.name = 'EngineError';
    this.code = code;
    this.detail = options.detail;
    this.xReason = options.xReason;
    this.unavailableReason = options.unavailableReason;
    this.noMediaKind = options.noMediaKind;
    this.status = options.status;
    this.retryAfterMs = options.retryAfterMs;
    this.preview = options.preview;
    this.unsure = options.unsure;
    if (options.cause !== undefined) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }

  /** Whether trying the same operation again can plausibly succeed. */
  get retryable(): boolean {
    return (
      this.code === 'rate_limited' ||
      this.code === 'offline' ||
      this.code === 'network' ||
      this.code === 'download_failed' ||
      this.code === 'save_failed' ||
      this.code === 'unknown' ||
      this.unsure === true
    );
  }
}

export function isEngineError(value: unknown): value is EngineError {
  return value instanceof EngineError;
}

export function isAbortError(value: unknown): boolean {
  if (value instanceof EngineError) return value.code === 'cancelled';
  if (typeof value !== 'object' || value === null) return false;
  const name = (value as { name?: unknown }).name;
  return name === 'AbortError';
}

/** Normalizes anything thrown into an EngineError, preserving existing ones. */
export function toEngineError(value: unknown, fallback: EngineErrorCode = 'unknown'): EngineError {
  if (value instanceof EngineError) return value;
  if (isAbortError(value)) return new EngineError('cancelled', 'Cancelled', { cause: value });
  const message = value instanceof Error ? value.message : String(value);
  return new EngineError(fallback, message, { detail: message, cause: value });
}

/**
 * Maps one of X's tombstone sentences to a reason code. X's wording changes over time, so this
 * matches on stable keywords and falls back to `other` (the UI still shows X's own text).
 */
export function classifyTombstone(text: string): UnavailableReason {
  const t = text.toLowerCase();
  if (t.includes('suspended')) return 'suspended';
  if (t.includes('age-restricted') || t.includes('under 18') || t.includes('adult content')) return 'age_restricted';
  if (t.includes('limits who can view') || t.includes('protected')) return 'protected';
  if (t.includes('withheld')) return 'withheld';
  if (t.includes('violated') || t.includes('rules')) return 'violated_rules';
  if (t.includes('deleted') || t.includes("doesn't exist") || t.includes('does not exist')) return 'deleted';
  if (t.includes('sensitive')) return 'sensitive';
  return 'other';
}

/**
 * X's prompts to log in or sign up ("To view this media, you'll need to log in to X.", "Create an X
 * account", "Join X today"). The app has no accounts and must never ask for one, so sentences like
 * these are dropped from what users see. Tested one sentence at a time.
 */
const LOGIN_PROMPT = /\b(?:log(?:ged|ging)?[ -]?in(?:to)?|sign(?:ed|ing)?[ -]?(?:in|into|up)|create\b.*\baccount|join (?:x|twitter))\b/i;

/**
 * Tombstone text that is safe to show: without X's trailing "Learn more" link text and without any
 * sentence asking the reader to log in or sign up. Empty when nothing else is left.
 */
export function cleanTombstoneText(text: string): string {
  return (
    text
      .replace(/\s*Learn more\.?\s*$/i, '')
      .replace(/\s+/g, ' ')
      .trim()
      // One sentence per line (whitespace is a single space by now), so login prompts drop out whole.
      .replace(/([.!?…]) /g, '$1\n')
      .split('\n')
      .filter((sentence) => sentence && !LOGIN_PROMPT.test(sentence))
      .join(' ')
  );
}
