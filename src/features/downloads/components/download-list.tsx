/**
 * The downloads list (docs/DESIGN.md 7.1), which takes the post card's place on the Save screen once Save is tapped: a
 * header with Clear, then one row per item, newest first (../list.ts).
 *
 * New rows fade in, leaving ones fade out and the rest move up. The rows already there when the list appears don't fade in
 * one by one, since the whole list does. With Reduce Motion, and on the web, rows only fade.
 */
import { type ComponentProps, memo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';

import { copyFor } from '@/copy';
import { reflow } from '@/features/post/components/reflow';
import { motion } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { BUTTON, Button, EnteringView, fadeIn, fadeOut, platformSide, Text } from '@/ui';

import { removeRows } from '../actions';
import { clearable } from '../list';
import { useListRows } from '../use-list';
import { ListRowView, type ListRowViewProps } from './list-row';

const WEB = Platform.OS === 'web';

export function DownloadList() {
  const side = platformSide();
  const { t } = copyFor(side);
  const motionReduced = useA11y((state) => state.motionReduced);
  const rows = useListRows(side);
  const entering = fadeIn(motionReduced, motion.dur.base);
  const exiting = fadeOut(motionReduced, motion.dur.micro);

  return (
    <View style={styles.list}>
      <View style={styles.header}>
        {/* Level 2 under the screen title: React Native Web makes a heading with no level an h1. Native ignores it. */}
        <Text role="headline" accessibilityRole="header" aria-level={2} numberOfLines={1} style={styles.title}>
          {t('transfers.list.title')}
        </Text>
        {clearable(rows) ? (
          <Button
            variant="tertiary"
            size="S"
            on="canvas"
            label={t('transfers.list.clear')}
            onPress={() => removeRows(rows, side, true)}
            style={styles.clear}
          />
        ) : null}
      </View>
      <LayoutAnimationConfig skipEntering>
        {rows.map((row) => (
          <Row
            key={row.id}
            row={row}
            side={side}
            entering={entering}
            exiting={exiting}
            layout={WEB || motionReduced ? undefined : reflow}
          />
        ))}
      </LayoutAnimationConfig>
    </View>
  );
}

type RowProps = ListRowViewProps & Pick<ComponentProps<typeof EnteringView>, 'entering' | 'exiting' | 'layout'>;

/**
 * One row. While an item downloads, the list draws again many times a second. `listRows()` keeps the row object of an
 * item that didn't change, so with `memo` only the row that did is drawn.
 */
const Row = memo(function Row({ row, side, ...motionProps }: RowProps) {
  return (
    <EnteringView {...motionProps}>
      <ListRowView row={row} side={side} />
    </EnteringView>
  );
});

const styles = StyleSheet.create({
  list: { gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, gap: 12 },
  title: { flexShrink: 1 },
  // The label ends at the cards' edge: the pill hugs it, and its own padding hangs into the screen's margin.
  clear: { minWidth: 0, marginRight: -BUTTON.S.paddingX },
});
