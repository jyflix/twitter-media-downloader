/**
 * How long the app waits before it shows, retries or gives up on something, in milliseconds. The core and the UI share
 * these numbers. `timings` has exactly the rows of the "Thresholds" table in docs/DESIGN.md 9.1; a test compares them.
 */
import { REQUEST_TIMEOUT_MS } from '@/engine';

export const timings = {
  /** The skeleton of a post starts fading in. */
  skeletonDelay: 60,
  /** A spinner waits this long before it appears, so a short wait shows nothing. */
  spinnerDelay: 300,
  /** A spinner that has appeared stays at least this long. */
  spinnerMin: 300,
  /** "Still looking…" while resolving (`slow` in src/core/posts.ts). */
  stillLooking: 4000,
  /** "Slow connection. Still trying…" and the skeleton footnote (`verySlow` in src/core/posts.ts). */
  slowConnection: 7000,
  /** One source's answer for a post, or one hop of a short link (the engine default). */
  requestTimeout: REQUEST_TIMEOUT_MS,
  /** A found post waits this long for the sizes of its files. A later answer fills them in. */
  fileSizes: 400,
  /** Delay before a silent retry. */
  silentRetry: 1500,
  /** No bytes for this long = stalled (`motion.dur.stall`). */
  stall: 2000,
  /** Stalled this long while online: one silent resume. */
  stallResume: 20000,
  /** Stalled this long while online: `download_failed`. */
  stallFail: 40000,
  /** The speed appears in the caption after this much transfer time. */
  speedAfter: 1000,
  /** The ETA appears once it has been stable this long. */
  etaStable: 1500,
  /** Shortest saving beat. */
  savingMin: 300,
  /** Wait after a reconnect before resuming or retrying. */
  reconnectDelay: 500,
  /** Fastest progress event rate. */
  progressEvent: 120,
} as const;

/**
 * The other numbers for loading a post, from docs/DESIGN.md 8.2, 8.11 and 9.1 (rule 1). They aren't in the table of 9.1,
 * so they're kept apart from `timings`.
 */
export const resolvePolicy = {
  /** A `network` failure gets its silent retry only when it arrives this soon after the request started. */
  silentRetryWithin: 10_000,
  /** A connection error counts as "offline" when the device reports no connection within this long of it. */
  offlineWithin: 1000,
  /** The rate-limit wait when the answer doesn't say how long. */
  rateLimitWait: 30_000,
  /** The shortest rate-limit wait, whatever the answer says. */
  rateLimitMinWait: 1000,
  /** Rate-limit waits up to this long retry by themselves when the countdown ends; longer ones are manual. */
  rateLimitAutoWait: 90_000,
  /** Automatic rate-limit retries in a row before retrying becomes manual only. */
  rateLimitAutoRetries: 3,
  /** A resolved post is served from memory for this long. */
  cacheFor: 600_000,
  /** How many resolved posts are kept. */
  cacheSize: 40,
} as const;
