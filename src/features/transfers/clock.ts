/**
 * A one-second clock for the Transfers sheet: rows turn "Waiting for the file…" when bytes stop (9.5) and Done rows
 * age ("Saved 2 min ago") without a store change. It ticks only while something reads it.
 */
import { useSyncExternalStore } from 'react';

const TICK_MS = 1000;

let now = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Fresh at once: React reads the snapshot again after subscribing and re-renders if it moved.
  now = Date.now();
  timer ??= setInterval(() => {
    now = Date.now();
    for (const notify of listeners) notify();
  }, TICK_MS);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    clearInterval(timer);
    timer = undefined;
  };
}

const snapshot = () => now;

export function useClock(): number {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
