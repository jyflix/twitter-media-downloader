/**
 * The queue behind `<LiveAnnouncer />` (docs/DESIGN.md 12.2), where `announce()` sends messages on Android and web:
 * - first in, first out, at least 700 ms apart, so TalkBack reads each one;
 * - a message equal to the text on screen gets a U+200B appended, alternating on and off, so the text still
 *   changes and TalkBack reads it again;
 * - an announcer's text clears 7000 ms after the last message it showed;
 * - messages go to the most recently mounted announcer; one that arrives while none is mounted waits for one.
 * Plain TypeScript with injectable timers, so it is tested without React Native.
 */

/** The shortest gap between two messages. */
export const ANNOUNCE_GAP_MS = 700;
/** How long a message stays in the live region after the last one. */
export const ANNOUNCE_CLEAR_MS = 7000;
/** Appended to repeat a message: invisible, but it changes the text. */
export const ZERO_WIDTH_SPACE = '\u200B';
/** Messages kept while no announcer is mounted; older ones are dropped. */
const MAX_WAITING = 10;

/** What a mounted announcer exposes: it shows the text it is given. */
export type LiveRegion = (text: string) => void;

export type Timers = {
  now(): number;
  setTimeout(run: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
};

const systemTimers: Timers = {
  now: () => Date.now(),
  setTimeout: (run, ms) => setTimeout(run, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** The text to show for `message` when `shown` is on screen now (the U+200B alternation). */
export function liveText(shown: string, message: string): string {
  if (shown === message) return message + ZERO_WIDTH_SPACE;
  if (shown === message + ZERO_WIDTH_SPACE) return message;
  return message;
}

export type LiveQueue = {
  /** Queues a message for the most recently mounted region. Empty messages are ignored. */
  push(message: string): void;
  /** Mounts a region on top of the others. Returns the unmount function. */
  register(region: LiveRegion): () => void;
};

type Mounted = { show: LiveRegion; text: string; clear: unknown };

export function createLiveQueue(timers: Timers = systemTimers): LiveQueue {
  const mounted: Mounted[] = [];
  const waiting: string[] = [];
  let lastWrite = Number.NEGATIVE_INFINITY;
  let drainTimer: unknown;

  const write = (region: Mounted, message: string) => {
    region.text = liveText(region.text, message);
    region.show(region.text);
    if (region.clear !== undefined) timers.clearTimeout(region.clear);
    region.clear = timers.setTimeout(() => {
      region.clear = undefined;
      region.text = '';
      region.show('');
    }, ANNOUNCE_CLEAR_MS);
    lastWrite = timers.now();
  };

  const drain = () => {
    drainTimer = undefined;
    while (waiting.length > 0) {
      const region = mounted.at(-1);
      if (!region) return; // The next register() drains.
      // At most one gap, even if the wall clock moved back since the last write.
      const wait = Math.min(ANNOUNCE_GAP_MS, lastWrite + ANNOUNCE_GAP_MS - timers.now());
      if (wait > 0) {
        drainTimer = timers.setTimeout(drain, wait);
        return;
      }
      write(region, waiting.shift() as string);
    }
  };

  return {
    push(message) {
      if (message.length === 0) return;
      waiting.push(message);
      if (waiting.length > MAX_WAITING) waiting.shift();
      if (drainTimer === undefined) drain();
    },
    register(show) {
      const region: Mounted = { show, text: '', clear: undefined };
      mounted.push(region);
      if (drainTimer === undefined) drain();
      return () => {
        const index = mounted.indexOf(region);
        if (index >= 0) mounted.splice(index, 1);
        if (region.clear !== undefined) timers.clearTimeout(region.clear);
        region.clear = undefined;
      };
    },
  };
}
