/**
 * The picture of a step (docs/DESIGN.md 7.10). It plays when its step comes up, and rests on its last moment. With
 * Reduce Motion that's all it shows.
 */
import { type ReactNode, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, useTapGesture } from 'react-native-gesture-handler';
import { type SharedValue, useAnimatedReaction, useSharedValue, withTiming } from 'react-native-reanimated';

import { useA11y } from '@/theme/a11y';
import { easing, platformSide } from '@/ui';

import { PASTE, SAVE, SHARE, SHARE_IOS, STAGE } from '../scene';
import type { TourStep } from '../steps';
import { PasteScene } from './paste-scene';
import { SaveScene } from './save-scene';
import type { SceneProps } from './scene-parts';
import { ShareScene } from './share-scene';

const SCENES: Readonly<Record<TourStep['scene'], (props: SceneProps) => ReactNode>> = {
  share: ShareScene,
  paste: PasteScene,
  save: SaveScene,
};

/** How long a picture plays, in ms. */
function lengthOf(scene: TourStep['scene']): number {
  if (scene === 'share') return platformSide() === 'ios' ? SHARE_IOS.end : SHARE.end;
  return scene === 'paste' ? PASTE.end : SAVE.end;
}

export type PictureProps = {
  scene: TourStep['scene'];
  scale: number;
  /** Its step is the one on screen. */
  playing: boolean;
  /** Its step, and where the steps are (./tour.tsx). */
  index: number;
  position: SharedValue<number>;
};

export function Picture({ scene, scale, playing, index, position }: PictureProps) {
  const motionReduced = useA11y((state) => state.motionReduced);
  const end = lengthOf(scene);
  const clock = useSharedValue(motionReduced ? end : 0);
  useEffect(() => {
    if (motionReduced) clock.set(end);
    else if (playing) {
      clock.set(0);
      clock.set(withTiming(end, { duration: end, easing: easing.linear }));
    }
  }, [playing, motionReduced, end, clock]);
  // Once it's out of sight it goes back to its start, to come in with that. Only as it leaves: the reaction runs with
  // every move, and would stop a picture that plays already while its page is still coming.
  useAnimatedReaction(
    () => Math.abs(index - position.get()) >= 1,
    (away, wasAway) => {
      if (away && wasAway === false && !motionReduced) clock.set(0);
    },
  );
  // The buttons in it look as if they could be tapped, so a tap gets an answer: it plays again.
  const tap = useTapGesture({
    enabled: playing && !motionReduced,
    // A finger that goes further swipes or scrolls. By default a tap may go any distance.
    maxDistance: 10,
    onActivate: () => {
      'worklet';
      clock.set(0);
      clock.set(withTiming(end, { duration: end, easing: easing.linear }));
    },
  });
  const Scene = SCENES[scene];
  return (
    <GestureDetector gesture={tap} touchAction="pan-y">
      <View style={{ width: STAGE.width * scale, height: STAGE.height * scale }}>
        <View style={[styles.stage, { transform: [{ scale }] }]}>
          <Scene clock={clock} />
        </View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  stage: { ...STAGE, transformOrigin: 'top left' },
});
