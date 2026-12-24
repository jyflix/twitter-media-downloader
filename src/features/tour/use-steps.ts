/**
 * Which step of the tour is up, and the ways from one to another: Next, Back and a swipe (docs/DESIGN.md 7.10). A new
 * step is announced to screen readers, and starts at its title, wherever the one before it was scrolled to.
 *
 * `position` is where the steps are, counted in steps: 0.5 is halfway from the first to the second. The pages, their
 * pictures and the dots follow it on the UI thread, so they stay under the finger.
 */
import { useRef, useState } from 'react';
import { type ScrollViewInstance, useWindowDimensions } from 'react-native';
import { usePanGesture } from 'react-native-gesture-handler';
import { ReduceMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { motion } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { announce, easing, REDUCED_FADE_MS } from '@/ui';

import { DOUBLE_TAP_MS, dragTo, stepAfterSwipe, type TourStep } from './steps';

export function useSteps(steps: readonly TourStep[]) {
  const motionReduced = useA11y((state) => state.motionReduced);
  const { width } = useWindowDimensions();
  const last = steps.length - 1;
  const [index, setIndex] = useState(0);
  const position = useSharedValue(0);
  const scrollRef = useRef<ScrollViewInstance>(null);

  const slideTo = (target: number, velocity = 0) => {
    'worklet';
    position.set(
      motionReduced
        ? withTiming(target, { duration: REDUCED_FADE_MS, easing: easing.linear, reduceMotion: ReduceMotion.Never })
        : withSpring(target, { ...motion.spring.smooth, velocity }),
    );
  };
  const turnedAt = useRef(0);
  const arrive = (target: number) => {
    if (target === index) return;
    turnedAt.current = Date.now();
    setIndex(target);
    announce(steps[target].label);
    scrollRef.current?.scrollTo({ y: 0, animated: !motionReduced });
  };

  const from = useSharedValue(0);
  const swipe = usePanGesture({
    activeOffsetX: [-10, 10],
    // A drag up or down scrolls texts that are too long for the screen.
    failOffsetY: [-12, 12],
    onActivate: () => {
      'worklet';
      from.set(position.get());
    },
    onUpdate: (event) => {
      'worklet';
      position.set(dragTo(from.get() - event.translationX / width, last));
    },
    onDeactivate: (event) => {
      'worklet';
      // Android takes a swipe from the edge away when it becomes its Back gesture. The step stays, since Back itself follows.
      if (event.canceled) {
        slideTo(index);
        return;
      }
      const velocity = -event.velocityX / width;
      const target = stepAfterSwipe(index, position.get(), velocity, last);
      slideTo(target, velocity);
      scheduleOnRN(arrive, target);
    },
  });

  return {
    index,
    position,
    /** For the view that scrolls the steps when they're too tall for the screen. */
    scrollRef,
    swipe,
    turnTo: (target: number) => {
      slideTo(target);
      arrive(target);
    },
    /** Whether the step has only just come up. */
    justTurned: () => Date.now() - turnedAt.current < DOUBLE_TAP_MS,
  };
}
