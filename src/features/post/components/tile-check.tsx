/**
 * The 26 pt selection circle of a MediaTile and a MediaList row (docs/DESIGN.md 6.12, 6.13). It draws only; the
 * tile or row around it is the `checkbox` element.
 *
 * - On media (tiles): ringed with `media.selectedRing` (1 pt dark outside, 2 pt white inside) so it reads on any
 *   image. Selected is `accent.fill` with a 14 pt `check` (stroke 3) in `accent.on`; unselected is ink at 0.30.
 * - On the card (list rows), where a white ring would vanish: the list-select look of 6.29, a 1.5 pt `line.strong`
 *   ring, filled `accent.fill` when selected.
 * - Checking pops it 0.85 → 1 with `spring.pop`; with Reduce Motion it doesn't move.
 */
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { Icon, withAlpha } from '@/ui';

/** The circle's size, rings included (6.12). */
export const CHECK_SIZE = 26;
/** The unselected fill on media: ink at 0.30 (6.12). */
const UNSELECTED_ALPHA = 0.3;
/** The surface ring, as the list-select checkbox draws it (6.29). */
const SURFACE_RING = 1.5;

export type TileCheckProps = {
  checked: boolean;
  /** What it sits on. */
  on: 'media' | 'surface';
};

export function TileCheck({ checked, on }: TileCheckProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const scale = useSharedValue(1);
  const wasChecked = useRef(checked);

  useEffect(() => {
    // Only a change to checked pops; a theme or setting change re-runs this without one.
    if (checked && !wasChecked.current && !motionReduced) {
      scale.set(0.85);
      scale.set(withSpring(1, theme.motion.spring.pop));
    }
    wasChecked.current = checked;
  }, [checked, motionReduced, scale, theme]);

  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const check = checked ? <Icon name="check" size={14} strokeWidth={3} color="accent.on" /> : null;

  if (on === 'surface') {
    return (
      <Animated.View
        style={[
          styles.circle,
          checked ? { backgroundColor: theme.colors.accent.fill } : { borderWidth: SURFACE_RING, borderColor: theme.colors.line.strong },
          pop,
        ]}
      >
        {check}
      </Animated.View>
    );
  }

  const ring = theme.fixed.media.selectedRing;
  const inner = CHECK_SIZE - 2 * ring.outerWidth;
  return (
    <Animated.View style={[styles.circle, { borderWidth: ring.outerWidth, borderColor: ring.outerColor }, pop]}>
      <View
        style={[
          styles.center,
          {
            width: inner,
            height: inner,
            borderRadius: inner / 2,
            borderWidth: ring.width,
            borderColor: ring.color,
            backgroundColor: checked ? theme.colors.accent.fill : withAlpha(theme.fixed.brand.ink, UNSELECTED_ALPHA),
          },
        ]}
      >
        {check}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  circle: { width: CHECK_SIZE, height: CHECK_SIZE, borderRadius: CHECK_SIZE / 2, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
});
