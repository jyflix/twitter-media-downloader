/**
 * Which platform's design to follow, and the touch-target rules that depend on it (docs/DESIGN.md 11.14, 12.7).
 *
 * `platformSide()` picks the platform's copy, Dock rows, press feedback and materials. On iOS and Android it is the
 * OS. The web build is a preview of either phone: it follows iOS when the user agent names an iPhone or iPad, and
 * Android otherwise. Code that chooses a design calls it, never `Platform.OS`; `Platform.OS` stays for what the
 * runtime itself can do (native modules, `announce()` routing).
 */
import { type Insets, Platform } from 'react-native';

export type PlatformSide = 'ios' | 'android';

/** The side for an OS and, on web, the browser's user agent. */
export function sideFor(os: string, userAgent: string | undefined): PlatformSide {
  if (os === 'ios' || os === 'android') return os;
  return /iPhone|iPad/.test(userAgent ?? '') ? 'ios' : 'android';
}

/** The side this build follows (11.14). */
export function platformSide(): PlatformSide {
  return sideFor(Platform.OS, typeof navigator === 'undefined' ? undefined : navigator.userAgent);
}

/** The smallest touch target (3.8, 12.7): 44 × 44 pt on iOS, 48 × 48 dp on Android. */
export const MIN_TARGET: Readonly<Record<PlatformSide, number>> = { ios: 44, android: 48 };

/**
 * The `hitSlop` that grows a smaller visual to the minimum target, evenly on each side (12.7): an IconButton drawn
 * at 36 gets 4 on iOS and 6 on Android; the 40 pt TransferPill gets 2 and 4. Nothing for visuals already that big.
 */
export function hitSlopFor(width: number, height: number = width, side: PlatformSide = platformSide()): Insets {
  const target = MIN_TARGET[side];
  const horizontal = Math.max(0, (target - width) / 2);
  const vertical = Math.max(0, (target - height) / 2);
  return { top: vertical, bottom: vertical, left: horizontal, right: horizontal };
}
