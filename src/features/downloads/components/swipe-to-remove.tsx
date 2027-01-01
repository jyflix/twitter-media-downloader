/**
 * A row that leaves its list with a swipe to the left, which uncovers a red "Remove" panel (docs/DESIGN.md 7.1). Past the
 * threshold it opens, and opening removes the row. The web preview has no swipe: a long press removes there, too.
 */
import type { ReactNode } from 'react';
import { Platform, StyleSheet } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { Text } from '@/ui';

/** The width of the Remove panel. */
const PANEL = 96;
/** Between a card and its panel. */
const GAP = 8;

export type SwipeToRemoveProps = {
  onRemove: () => void;
  /** The radius of a row that is a card of its own. A row inside a card has none, and its panel touches it. */
  radius?: number;
  children: ReactNode;
};

export function SwipeToRemove({ onRemove, radius = 0, children }: SwipeToRemoveProps) {
  if (Platform.OS === 'web') return children;
  return (
    <ReanimatedSwipeable
      friction={1.5}
      rightThreshold={PANEL / 2}
      overshootRight={false}
      onSwipeableWillOpen={onRemove}
      renderRightActions={(progress) => <RemovePanel progress={progress} radius={radius} />}
      containerStyle={styles.swipeable}
    >
      {children}
    </ReanimatedSwipeable>
  );
}

function RemovePanel({ progress, radius }: { progress: SharedValue<number>; radius: number }) {
  const theme = useTheme();
  // Behind a closed row it would show as a red hairline around the card's rounded corners.
  const whileSwiped = useAnimatedStyle(() => ({ opacity: progress.get() > 0 ? 1 : 0 }));
  return (
    <Animated.View
      aria-hidden
      style={[
        styles.panel,
        { backgroundColor: theme.colors.status.danger, borderRadius: radius, marginLeft: radius > 0 ? GAP : 0 },
        whileSwiped,
      ]}
    >
      <Text role="subhead" weight={600} color="status.onDanger">
        {t('transfers.action.remove')}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Clipped, as it is by default, a card would lose its shadow.
  swipeable: { overflow: 'visible' },
  panel: { width: PANEL, alignItems: 'center', justifyContent: 'center' },
});
