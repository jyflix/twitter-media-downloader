/**
 * The tour (docs/DESIGN.md 7.10): whether it's on the screen, and whether it has been seen.
 *
 * At launch only the storage knows whether it has to show. Until it has answered, the splash stays and the home screen
 * gets ready under it, since nearly every start goes on with that one.
 *
 * While the tour is `open` it stands in the home screen's place: src/app/index.tsx doesn't draw that at all. So nothing
 * behind the tour can be reached by touch, keyboard or screen reader, nothing there looks at the clipboard, and nothing
 * moves. (Covering it wouldn't do: on Android, React Native can't keep a keyboard's focus out of a covered view.)
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { STORAGE_KEYS } from '@/core/persist';

export type TourPhase =
  /** Launch: the storage hasn't answered yet. */
  | 'pending'
  /** Opened from the Save screen: it fades in over it. */
  | 'entering'
  | 'open'
  /** It fades out over the home screen, which is back already. */
  | 'leaving'
  | 'closed';

export const useTour = create<{ readonly phase: TourPhase }>()(() => ({ phase: 'pending' }));

const isIn = (...phases: TourPhase[]) => phases.includes(useTour.getState().phase);
const enter = (phase: TourPhase) => useTour.setState({ phase });

/** What the storage holds: nothing before the tour has come up, then one of these. */
const STARTED = 'started';
const SEEN = 'seen';
let seen = false;

function markSeen(): void {
  if (seen) return;
  seen = true;
  AsyncStorage.setItem(STORAGE_KEYS.tour, SEEN).catch(() => {
    // Then it comes once more: `startTour()` has noted that it was started.
  });
}

/**
 * At launch: shows the tour, unless it has been seen. First it's noted that the tour was started. Where the storage
 * can't keep that, there is no tour, or it would come at every start. If the app was closed in the middle of it, it
 * comes back, but only once.
 */
export async function startTour(): Promise<void> {
  try {
    const noted = await AsyncStorage.getItem(STORAGE_KEYS.tour);
    seen ||= noted === SEEN;
    if (!isIn('pending')) return;
    if (!seen) {
      await AsyncStorage.setItem(STORAGE_KEYS.tour, noted === null ? STARTED : SEEN);
      if (isIn('pending')) enter('open');
    }
  } catch {
    // The storage can't be read, or can't be written.
  }
  if (isIn('pending')) enter('closed');
}

/** The splash can't stay any longer: a storage that takes this long gets no tour, this time. */
export function giveUpTour(): void {
  if (isIn('pending')) enter('closed');
}

/**
 * Whether the home screen shows, and not the tour. At launch it answers once that's known. Whatever the user would notice,
 * such as a look at the clipboard, waits for it.
 */
export async function homeShows(): Promise<boolean> {
  if (isIn('pending')) {
    await new Promise<void>((resolve) => {
      const stop = useTour.subscribe(() => {
        stop();
        resolve();
      });
    });
  }
  return isIn('closed', 'leaving');
}

/** How it works, in the Save screen's header. */
export function openTour(): void {
  if (isIn('closed')) enter('entering');
}

/** Get started, Skip, or Back on the first step. */
export function closeTour(): void {
  if (!isIn('entering', 'open')) return;
  markSeen();
  enter('leaving');
}

/** The fade in or out is over. */
export function settleTour(): void {
  if (isIn('entering')) enter('open');
  else if (isIn('leaving')) enter('closed');
}

/**
 * Ends the tour at once, for good. A post came in, by a share or a link: it goes first, and whoever shares into the app
 * knows how it works. Or the tour can't be drawn (./components/tour-host.tsx).
 */
export function endTour(): void {
  markSeen();
  enter('closed');
}
