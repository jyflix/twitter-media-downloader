/**
 * The illustration's clock (docs/DESIGN.md 6.28.1): ms into the loop of ./loop.ts, which the illustration and the
 * step highlight both read. It runs only while the sheet is mounted and the app is in front: in the background it
 * stops where it is, and it starts over when the app comes back. With Reduce Motion it never runs and holds the
 * still frame (4.5).
 */
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { cancelAnimation, type SharedValue, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useA11y } from '@/theme/a11y';
import { easing } from '@/ui';

import { CYCLE, STILL } from './loop';

function subscribe(onChange: () => void): () => void {
  const subscription = AppState.addEventListener('change', onChange);
  return () => subscription.remove();
}

const inFront = () => AppState.currentState === 'active';

/** The app is in front: not in the background, and not behind the app switcher or Control Center. */
function useAppInFront(): boolean {
  return useSyncExternalStore(subscribe, inFront, inFront);
}

export function useDemoClock(): SharedValue<number> {
  const motionReduced = useA11y((state) => state.motionReduced);
  const active = useAppInFront();
  const clock = useSharedValue(motionReduced ? STILL : 0);

  useEffect(() => {
    if (motionReduced) {
      cancelAnimation(clock);
      clock.set(STILL);
      return;
    }
    if (!active) {
      cancelAnimation(clock);
      return;
    }
    clock.set(0);
    clock.set(withRepeat(withTiming(CYCLE, { duration: CYCLE, easing: easing.linear }), -1));
    return () => cancelAnimation(clock);
  }, [motionReduced, active, clock]);

  return clock;
}
