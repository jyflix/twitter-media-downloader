/**
 * Which phone's design to follow, and how large its touch targets must be (docs/DESIGN.md 11.14, 12.7).
 *
 * Code that chooses a design (words, Dock rows, press feedback, materials) asks `platformSide()`, never `Platform.OS`:
 * the web build is a preview of either phone. `Platform.OS` is for what the running system can do, such as native
 * modules and screen readers.
 */
import { type Insets, Platform } from 'react-native';

export type PlatformSide = 'ios' | 'android';

/**
 * iOS and Android are themselves; a browser is iOS when it says it's an iPhone or iPad, else Android. src/copy/side.ts
 * follows the same rule for the words, without React Native. A test keeps the two equal.
 */
export function sideFor(os: string, userAgent: string | undefined): PlatformSide {
  if (os === 'ios' || os === 'android') return os;
  return /iPhone|iPad/.test(userAgent ?? '') ? 'ios' : 'android';
}

/** The phone this build follows. */
export function platformSide(): PlatformSide {
  return sideFor(Platform.OS, typeof navigator === 'undefined' ? undefined : navigator.userAgent);
}

/** The smallest touch target, in points: Apple's and Google's own guidelines. */
export const MIN_TARGET: Readonly<Record<PlatformSide, number>> = { ios: 44, android: 48 };

/**
 * The `hitSlop` that grows a small control to the minimum target, evenly on each side: a button drawn 36 tall gets 4 on
 * iOS and 6 on Android. Zero for a control that is big enough.
 */
export function hitSlopFor(width: number, height: number = width, side: PlatformSide = platformSide()): Insets {
  const target = MIN_TARGET[side];
  const horizontal = Math.max(0, (target - width) / 2);
  const vertical = Math.max(0, (target - height) / 2);
  return { top: vertical, bottom: vertical, left: horizontal, right: horizontal };
}
