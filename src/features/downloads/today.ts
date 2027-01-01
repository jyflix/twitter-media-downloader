/**
 * The day it is, for the headings of the History ("Today", "Yesterday"). It moves on at midnight, and when the app comes
 * back to the front: timers rest while it's away.
 */
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

/** Past midnight by this much, so that a timer that fires early doesn't find the old day. */
const MARGIN_MS = 500;

const midnight = (daysAhead: number) => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysAhead).getTime();
};

/** Calls `listener` when a new day begins while the app is open, and each time the app comes back. */
export function watchDays(listener: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    timer = setTimeout(
      () => {
        listener();
        wait();
      },
      midnight(1) - Date.now() + MARGIN_MS,
    );
  };
  wait();
  const returned = AppState.addEventListener('change', (state) => {
    if (state !== 'active') return;
    // Android's timers don't count the time the phone sleeps.
    clearTimeout(timer);
    wait();
    listener();
  });
  return () => {
    clearTimeout(timer);
    returned.remove();
  };
}

const today = () => midnight(0);

/** The start of today (epoch ms, local time). */
export function useToday(): number {
  return useSyncExternalStore(watchDays, today, today);
}
