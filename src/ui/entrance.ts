/** Entering animations that say when they're over (`entering-view.tsx`). */
import type { EntryExitAnimationFunction, EntryOrExitLayoutType, LayoutAnimation } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** `entering`, which also calls `onEnd` when it's over, whether it ran to its end or something else took over. */
export function withEnd(entering: EntryOrExitLayoutType, onEnd: () => void): EntryExitAnimationFunction {
  // A preset (`FadeIn`, or one with a duration) builds its function, as Reanimated does itself.
  const builds = 'build' in entering ? (entering as { build: () => unknown }).build() : entering;
  const animate = builds as (values: object) => LayoutAnimation;
  return (values: object) => {
    'worklet';
    const animation = animate(values);
    const { callback } = animation;
    return {
      ...animation,
      callback: (finished: boolean) => {
        callback?.(finished);
        scheduleOnRN(onEnd);
      },
    };
  };
}
