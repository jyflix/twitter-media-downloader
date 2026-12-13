/**
 * `announce(message)`: the one way the app speaks to screen readers (docs/DESIGN.md 12.2).
 *
 * - iOS: VoiceOver's queue (`announceForAccessibilityWithOptions` with `queue: true`), so it never cuts off the
 *   element VoiceOver is reading.
 * - Android and web: the most recently mounted `<LiveAnnouncer />`, through the queue in ./live-queue.ts. Android 16
 *   deprecates `View.announceForAccessibility`, so `AccessibilityInfo.announceForAccessibility` is never used there.
 * - On iOS and Android it does nothing unless a screen reader runs. On web it always writes, so end-to-end tests can
 *   read the live region.
 *
 * Routing follows the runtime (`Platform.OS`), not `platformSide()`: a web preview of the iOS design still has no
 * VoiceOver to talk to. Call it from effects and event handlers, never while rendering.
 */
import { AccessibilityInfo, Platform } from 'react-native';

import { useA11y } from '@/theme/a11y';

import { createLiveQueue, type LiveRegion } from './live-queue';

const queue = createLiveQueue();

export function announce(message: string): void {
  if (message.length === 0) return;
  if (Platform.OS === 'web') {
    queue.push(message);
    return;
  }
  if (!useA11y.getState().screenReader) return;
  if (Platform.OS === 'ios') {
    AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });
    return;
  }
  queue.push(message);
}

/** How many announced keys `announceOnce()` remembers. */
const REMEMBERED_KEYS = 50;
const announcedKeys: string[] = [];

/**
 * `announce()`, once per key: a notice or card already announced isn't announced again when it re-renders or
 * remounts (12.2). The key is the notice's id. The last 50 keys are remembered.
 */
export function announceOnce(key: string, message: string): void {
  if (announcedKeys.includes(key)) return;
  announcedKeys.push(key);
  if (announcedKeys.length > REMEMBERED_KEYS) announcedKeys.shift();
  announce(message);
}

/** Mounts a live region on top of the others; `<LiveAnnouncer />` calls it. Returns the unmount function. */
export function registerLiveRegion(region: LiveRegion): () => void {
  return queue.register(region);
}
