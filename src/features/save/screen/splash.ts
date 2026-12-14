/**
 * The launch hand-off (docs/DESIGN.md 4.3, App launch): the native splash stays until the Save screen's first
 * `onLayout`, so the first frame the user sees is already laid out. The Save screen marks it; the root layout
 * (src/app/_layout.tsx) hides the splash once it has happened, or at once when the app opens on another route, with
 * the 2500 ms cap as the fallback.
 */
import { useSyncExternalStore } from 'react';

let laidOut = false;
const listeners = new Set<() => void>();

/** The Save screen laid out for the first time. Later calls do nothing. */
export function markSaveLaidOut(): void {
  if (laidOut) return;
  laidOut = true;
  for (const listener of listeners) listener();
}

/** Whether the Save screen has laid out yet. */
export function isSaveLaidOut(): boolean {
  return laidOut;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** `isSaveLaidOut()`, re-rendering when it turns true. */
export function useSaveLaidOut(): boolean {
  return useSyncExternalStore(subscribe, isSaveLaidOut, isSaveLaidOut);
}

/**
 * Whether the splash can go: the stores are ready and Save has laid out (or the app opened on another route, where
 * Save may never mount), or the cap ran out.
 */
export function canHideSplash(facts: { ready: boolean; saveLaidOut: boolean; onSave: boolean; timedOut: boolean }): boolean {
  return facts.timedOut || (facts.ready && (facts.saveLaidOut || !facts.onSave));
}
