/**
 * The launch hand-off (docs/DESIGN.md 4.3, App launch): the native splash stays until the first screen has laid out, so
 * the first frame the user sees is complete. That screen is Save, or at the first start the tour (src/features/tour):
 * which of them it is has to be known first. Each marks its first `onLayout`; the root layout (src/app/_layout.tsx)
 * hides the splash.
 */
import { useSyncExternalStore } from 'react';

import type { TourPhase } from '@/features/tour/store';

type LaidOut = Readonly<Record<'save' | 'tour', boolean>>;

let laidOut: LaidOut = { save: false, tour: false };
const listeners = new Set<() => void>();

/** A screen laid out for the first time. Later calls do nothing. */
export function markLaidOut(screen: keyof LaidOut): void {
  if (laidOut[screen]) return;
  laidOut = { ...laidOut, [screen]: true };
  for (const listener of listeners) listener();
}

export function getLaidOut(): LaidOut {
  return laidOut;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Which screens have laid out, re-rendering when that changes. */
export function useLaidOut(): LaidOut {
  return useSyncExternalStore(subscribe, getLaidOut, getLaidOut);
}

/**
 * Whether the splash can go: it's known which screen comes first, and that one has laid out, or the app opened on a sheet
 * (whose first frame is its own). The Save screen also needs the History, or the brand mark would show for a moment in its
 * place. Or the time is up.
 */
export function canHideSplash(facts: {
  laidOut: LaidOut;
  tour: TourPhase;
  /** The History has been read. */
  history: boolean;
  onSave: boolean;
  timedOut: boolean;
}): boolean {
  if (facts.timedOut) return true;
  // Also for an address the app doesn't know, which leads to the Save screen a moment later.
  if (facts.tour === 'pending') return false;
  if (!facts.onSave) return true;
  return facts.tour === 'open' ? facts.laidOut.tour : facts.laidOut.save && facts.history;
}
