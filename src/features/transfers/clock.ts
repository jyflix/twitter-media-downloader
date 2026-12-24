/**
 * A one-second clock for the downloads list. When a download stops getting bytes, its row says "Waiting for the file…",
 * and nothing changes in the store to tell it so. The clock ticks only while a component runs it.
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

const stayStopped = () => () => undefined;
const snapshot = () => now;

/** The time in ms, a second old at most. While not `running` it stands still and the component doesn't re-render. */
export function useClock(running: boolean): number {
  return useSyncExternalStore(running ? subscribe : stayStopped, snapshot, snapshot);
}
