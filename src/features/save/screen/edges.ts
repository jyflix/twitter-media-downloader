/**
 * Where the SaveDock rests above the bottom edge (docs/DESIGN.md 6.1, 11.8), with no tab bar under it.
 *
 * - **iOS and the web preview**: the Dock sits 10 pt into the home indicator's 34 pt inset, 24 pt above the edge: its
 *   buttons stay above the inset, and the gap under it matches the room it has at the sides. Phones without a home
 *   indicator (inset 0) keep the 12 pt gap.
 * - **Android**: edge to edge, the navigation bar draws over the app, so the Dock stays 12 pt above its whole inset:
 *   the gesture handle's, or the 3-button bar's, whose buttons it must never cover.
 */
import { DOCK } from '../dock/geometry';

/** How far into the home indicator's inset the Dock may sit on iOS. */
export const HOME_INDICATOR_OVERLAP = 10;

/** The space from the Dock's bottom edge to the window's bottom edge. */
export function dockBottomSpace(os: string, insetBottom: number): number {
  const inset = Math.max(0, insetBottom);
  if (os === 'android') return inset + DOCK.bottomGap;
  return Math.max(DOCK.bottomGap, inset - HOME_INDICATOR_OVERLAP);
}
