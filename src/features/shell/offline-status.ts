/**
 * The Save header's offline status (docs/DESIGN.md 6.22): what it shows, for how long, and how. Plain TypeScript;
 * src/features/shell/components/offline-status.tsx draws it.
 *
 * - `offline` while the OS reports no connection (`useIsOffline()`: an unknown state counts as online).
 * - `back` for 1500 ms (`dur.backOnline`) once the connection returns after `offline`, then nothing. A launch that is
 *   online shows nothing: "Back online" only follows "Offline".
 * - From font scale 1.3 the pill shows the glyph alone, so the header never crowds; screen readers and the iOS Large
 *   Content Viewer still get the words (12.3).
 */
import type { TextKey } from '@/copy';
import { motion } from '@/theme';

export type OfflinePhase = 'offline' | 'back';

export type OfflineEvent =
  /** The OS's report changed. */
  | { readonly type: 'network'; readonly offline: boolean }
  /** "Back online" has held its 1500 ms. */
  | { readonly type: 'expire' };

/** How long "Back online" holds. */
export const BACK_ONLINE_MS = motion.dur.backOnline;

/** From this font scale the pill drops its words and keeps the glyph. */
export const GLYPH_ONLY_SCALE = 1.3;

/** The status at launch: "Offline" when the OS already says so, else nothing. */
export function initialOfflinePhase(offline: boolean): OfflinePhase | null {
  return offline ? 'offline' : null;
}

/** The status after `event`. */
export function nextOfflinePhase(phase: OfflinePhase | null, event: OfflineEvent): OfflinePhase | null {
  if (event.type === 'expire') return phase === 'back' ? null : phase;
  if (event.offline) return 'offline';
  return phase === 'offline' ? 'back' : phase;
}

/** The visible label, the spoken label (the Large Content Viewer's title too) and the announcement of a phase. */
export function offlineCopy(phase: OfflinePhase): { readonly label: TextKey; readonly announcement: TextKey } {
  return phase === 'offline'
    ? { label: 'offline.status', announcement: 'a11y.offline.off' }
    : { label: 'offline.back', announcement: 'a11y.offline.back' };
}

/** Whether the pill shows its words at this font scale. */
export function showsOfflineLabel(fontScale: number): boolean {
  return fontScale < GLYPH_ONLY_SCALE;
}
