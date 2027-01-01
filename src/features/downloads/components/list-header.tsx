/** The title of a part of the list, Downloads or History, with its Clear at the trailing edge (docs/DESIGN.md 7.1). */
import { StyleSheet, View } from 'react-native';

import { t } from '@/copy';
import { BUTTON, Button, Text } from '@/ui';

export type ListHeaderProps = {
  title: string;
  /** What Clear clears, for screen readers: both parts have one. */
  clearLabel: string;
  /** Without it there's nothing to clear, and no button. */
  onClear?: () => void;
};

export function ListHeader({ title, clearLabel, onClear }: ListHeaderProps) {
  return (
    <View style={styles.header}>
      {/* Level 2 under the screen title: React Native Web makes a heading with no level an h1. Native ignores it. */}
      <Text role="headline" accessibilityRole="header" aria-level={2} numberOfLines={1} style={styles.title}>
        {title}
      </Text>
      {onClear ? (
        <Button
          variant="tertiary"
          size="S"
          on="canvas"
          label={t('transfers.list.clear')}
          accessibilityLabel={clearLabel}
          onPress={onClear}
          style={styles.clear}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, gap: 12 },
  title: { flexShrink: 1 },
  // The label ends at the cards' edge: the pill hugs it, and its own padding hangs into the screen's margin.
  clear: { minWidth: 0, marginRight: -BUTTON.S.paddingX },
});
