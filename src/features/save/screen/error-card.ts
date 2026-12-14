/**
 * The canvas ErrorCard's rules (docs/DESIGN.md 6.18 A, 4.3, 8.2, 12.2): the disc's colors by tone, the rate-limit
 * ring's drain, and the key that keeps the card's announcement to once per failure.
 */
import type { ErrorTone } from '@/features/errors/error-view';
import type { ColorToken } from '@/ui/color';

/** The 56 pt disc and its 28 pt icon. */
export interface DiscLook {
  readonly disc: ColorToken;
  readonly icon: ColorToken;
}

/**
 * Neutral facts about the post or link: `bg.field` and `text.secondary`. Fixable conditions: the warning container and
 * `status.warning`. Red never appears on a resolve error, so a danger tone draws as a warning.
 */
export function discLook(tone: ErrorTone): DiscLook {
  return tone === 'neutral' ? { disc: 'bg.field', icon: 'text.secondary' } : { disc: 'status.warningContainer', icon: 'status.warning' };
}

/** How full the rate-limit ring is with `remainingMs` of `totalMs` left: it drains from full to empty (8.2). */
export function ringFraction(remainingMs: number, totalMs: number): number {
  if (!(totalMs > 0)) return 0;
  return Math.min(1, Math.max(0, remainingMs / totalMs));
}

/** One announcement per failure, however often the card re-renders or remounts (12.2): the load's id and the failure's time. */
export function cardAnnouncementKey(at: number, failedAt: number): string {
  return `error-card:${at}:${failedAt}`;
}
