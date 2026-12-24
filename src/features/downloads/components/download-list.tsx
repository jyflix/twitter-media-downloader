/**
 * The downloads list (docs/DESIGN.md 7.1): the Save canvas from the moment Save is tapped, and whenever the canvas has
 * no post while something is listed. A header, "Downloads" with the tertiary **Clear** while a row is finished, then
 * one ListRowView per item, newest first, 8 apart (rules in ../list.ts).
 *
 * New rows fade in (220) and leaving ones fade out (120) while the rest reflow (`spring.smooth`); the rows already
 * there when the list appears don't play their entrance, the canvas fades them in. The web preview fades only. With
 * Reduce Motion, 150 ms fades and no reflow (4.5).
 */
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
import { ListRowView } from './list-row';

/** Rows sit 8 apart. */
const ROW_GAP = 8;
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
          <EnteringView key={row.id} entering={entering} exiting={exiting} layout={WEB || motionReduced ? undefined : reflow}>
            <ListRowView row={row} side={side} />
          </EnteringView>
        ))}
      </LayoutAnimationConfig>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: ROW_GAP },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, gap: 12 },
  title: { flexShrink: 1 },
  // The label ends at the cards' edge: the pill hugs it, and its own padding hangs into the screen's margin.
  clear: { minWidth: 0, marginRight: -BUTTON.S.paddingX },
});
