/**
 * One block of a loading skeleton (docs/DESIGN.md 6.23): a gray shape that shows its part of the light band crossing the
 * `SkeletonGroup` around it. Without a running group (Reduce Motion) it stands still.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { type RefObject, useEffect, useRef } from 'react';
import { type DimensionValue, type HostInstance, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { useTheme } from '@/theme';

import { SHIMMER_BAND, shimmerX } from './shimmer';
import { type Shimmer, useShimmer } from './skeleton-group';

export type SkeletonProps = {
  /** Default 100%. */
  width?: DimensionValue;
  height: number;
  /** Default 6, the radius of the text bars. */
  radius?: number;
  /** A circle as wide as it is tall: the avatar. */
  circle?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Skeleton({ width = '100%', height, radius = 6, circle = false, style }: SkeletonProps) {
  const theme = useTheme();
  const shimmer = useShimmer();
  const block = useRef<HostInstance>(null);
  const offset = useSharedValue(0);

  // Measured on layout, and again once the shimmer starts: the group knows its width only after its blocks' first layout.
  useEffect(() => measureOffset(block, shimmer, offset), [shimmer, offset]);
  const onLayout = () => measureOffset(block, shimmer, offset);

  const shape: ViewStyle = {
    width: circle ? height : width,
    height,
    borderRadius: circle ? height / 2 : radius,
    backgroundColor: theme.colors.skeleton.base,
  };

  return (
    <View ref={block} onLayout={onLayout} style={[styles.clip, shape, style]}>
      {shimmer ? <Band shimmer={shimmer} offset={offset} /> : null}
    </View>
  );
}

/** The block's left edge in its group's coordinates, which is where the group's band is drawn from. */
function measureOffset(block: RefObject<HostInstance | null>, shimmer: Shimmer | null, offset: SharedValue<number>): void {
  const group = shimmer?.group.current;
  if (group) block.current?.measureLayout(group, (left) => offset.set(left));
}

function Band({ shimmer, offset }: { shimmer: Shimmer; offset: SharedValue<number> }) {
  const theme = useTheme();
  const { clock, width } = shimmer;
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: shimmerX(clock.get(), width) - offset.get() }] }));
  const { base, highlight } = theme.colors.skeleton;
  return (
    <Animated.View style={[styles.band, { width: width * SHIMMER_BAND }, move]}>
      <LinearGradient colors={[base, highlight, base]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  band: { position: 'absolute', top: 0, bottom: 0, left: 0 },
});
