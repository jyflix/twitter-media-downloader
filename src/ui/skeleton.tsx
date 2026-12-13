/**
 * A skeleton block (docs/DESIGN.md 6.23): a `skeleton.base` shape that clips the shimmer band of its
 * `SkeletonGroup`. The band is a `LinearGradient` (`skeleton.base` → `skeleton.highlight` → `skeleton.base`) 40% of
 * the group wide, moved by `translateX` from −40% to 140% of the group, so one band crosses the whole card. A block
 * finds its offset in the group when it lays out. Outside a running group (Reduce Motion, no group) it is static.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { useRef } from 'react';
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

  const onLayout = () => {
    const group = shimmer?.group.current;
    if (group) block.current?.measureLayout(group, (left) => offset.set(left));
  };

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
