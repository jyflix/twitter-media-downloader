/**
 * The rules of the Save header's connection status (docs/DESIGN.md 6.22), which ./components/offline-status.tsx draws:
 * `offline` while the system reports no connection, then `back` for a moment once it returns, then nothing. "Back online"
 * only ever follows "Offline", so a launch with a connection shows nothing.
 */
import type { TextKey } from '@/copy';
import { motion } from '@/theme';

export type OfflinePhase = 'offline' | 'back';

export type OfflineEvent =
  /** The OS's report changed. */
  | { readonly type: 'network'; readonly offline: boolean }
  /** "Back online" has shown for `BACK_ONLINE_MS`. */
  | { readonly type: 'expire' };

/** How long "Back online" shows. */
export const BACK_ONLINE_MS = motion.dur.backOnline;

/** From this font scale the pill keeps only its glyph, so the header never crowds. */
export const GLYPH_ONLY_SCALE = 1.3;

/** The narrowest window, at the default text size, in which the app's name and "Back online" stand side by side. */
const SIDE_BY_SIDE = 330;

/** The status at launch: "Offline" when the OS already says so, else nothing. */
export function initialOfflinePhase(offline: boolean): OfflinePhase | null {
  return offline ? 'offline' : null;
}

export function nextOfflinePhase(phase: OfflinePhase | null, event: OfflineEvent): OfflinePhase | null {
  if (event.type === 'expire') return phase === 'back' ? null : phase;
  if (event.offline) return 'offline';
  return phase === 'offline' ? 'back' : phase;
}

/** A phase's label, and what screen readers are told when it begins. */
export function offlineCopy(phase: OfflinePhase): { readonly label: TextKey; readonly announcement: TextKey } {
  return phase === 'offline'
    ? { label: 'offline.status', announcement: 'a11y.offline.off' }
    : { label: 'offline.back', announcement: 'a11y.offline.back' };
}

/** Whether the pill shows its words, or only its glyph. Like the app's name beside them, they grow with the text size. */
export function showsOfflineLabel(width: number, fontScale: number): boolean {
  return fontScale < GLYPH_ONLY_SCALE && width / Math.max(1, fontScale) >= SIDE_BY_SIDE;
}
