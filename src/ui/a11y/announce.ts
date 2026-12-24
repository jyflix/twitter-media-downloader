/**
 * `announce(message)`: the one way the app speaks to screen readers (docs/DESIGN.md 12.2). Call it from effects and event
 * handlers, never while rendering.
 *
 * - iOS: VoiceOver's own queue, so a message never cuts off what VoiceOver is reading.
 * - Android and web: the text of a live region, `<LiveAnnouncer />`, through the queue in ./live-queue.ts. Android 16
 *   deprecates the alternative, `AccessibilityInfo.announceForAccessibility`.
 * - On iOS and Android it does nothing unless a screen reader runs. On web it always writes, so end-to-end tests can
 *   read the live region.
 *
 * It asks `Platform.OS`, not `platformSide()`: a web preview of the iOS design has no VoiceOver to talk to.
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

/** `announce()`, once per key: a notice or card that mounts again isn't spoken again. */
export function announceOnce(key: string, message: string): void {
  if (announcedKeys.includes(key)) return;
  announcedKeys.push(key);
  if (announcedKeys.length > REMEMBERED_KEYS) announcedKeys.shift();
  announce(message);
}

/** Makes `region` the one that messages go to; `<LiveAnnouncer />` calls it. Returns the function that removes it. */
export function registerLiveRegion(region: LiveRegion): () => void {
  return queue.register(region);
}
