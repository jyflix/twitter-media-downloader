/**
 * The frame of a skeleton (docs/DESIGN.md 6.23, 4.4): it owns the one shimmer clock every `Skeleton` block inside
 * reads, `withRepeat(withTiming(1, { duration: 1200, easing: linear }), -1)`, and is the screen-reader element:
 * "Loading post" by default, busy (`aria-busy`), with its blocks hidden (`aria-hidden`). The web drops the grouping
 * and the label of a View, so there a `WebLabel` reads the label (12.1). With Reduce Motion the clock stops and the
 * blocks are static `skeleton.base`.
 */
import { createContext, type ReactNode, use, useEffect, useRef, useState } from 'react';
import { type HostInstance, type LayoutChangeEvent, type StyleProp, View, type ViewStyle } from 'react-native';
import { cancelAnimation, type SharedValue, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';

import { WebLabel } from './a11y/web-label';
import { easing } from './animation';

/** What the blocks of a running skeleton read: the clock, the group's width and the group's view. */
export type Shimmer = { clock: SharedValue<number>; width: number; group: { readonly current: HostInstance | null } };

const ShimmerContext = createContext<Shimmer | null>(null);

/** The shimmer of the enclosing group, or null when the skeleton is static (Reduce Motion, no group, not laid out). */
export function useShimmer(): Shimmer | null {
  return use(ShimmerContext);
}

export type SkeletonGroupProps = {
  /** Default "Loading post" (`a11y.skeleton`). */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

export function SkeletonGroup({ accessibilityLabel, style, children }: SkeletonGroupProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const clock = useSharedValue(0);
  const group = useRef<HostInstance>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (motionReduced) {
      cancelAnimation(clock);
      clock.set(0);
      return;
    }
    clock.set(0);
    clock.set(withRepeat(withTiming(1, { duration: theme.motion.dur.shimmer, easing: easing.linear }), -1));
    return () => cancelAnimation(clock);
  }, [motionReduced, clock, theme]);

  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);
  const label = accessibilityLabel ?? t('a11y.skeleton');

  return (
    <View ref={group} onLayout={onLayout} accessible accessibilityLabel={label} aria-busy style={style}>
      <WebLabel label={label} />
      <ShimmerContext value={motionReduced || width === 0 ? null : { clock, width, group }}>
        <View aria-hidden>{children}</View>
      </ShimmerContext>
    </View>
  );
}
