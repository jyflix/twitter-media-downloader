/**
 * The list on the Save screen (docs/DESIGN.md 7.1), whenever no post is there to look at: the downloads, with a header and
 * one row per item, newest first (../list.ts), and below them the History (./history-list.tsx).
 *
 * New rows fade in, leaving ones fade out and the rest move up. The rows already there when the list appears don't fade in
 * one by one, since the whole list does. With Reduce Motion, and on the web, rows only fade.
 */
import { type ComponentProps, memo } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';

import { copyFor } from '@/copy';
import { reflow } from '@/features/post/components/reflow';
import { motion } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { EnteringView, fadeIn, fadeOut, platformSide } from '@/ui';

import { removeRows } from '../actions';
import { clearable } from '../list';
import { useListRows } from '../use-list';
import { HistoryList, type HistoryListProps } from './history-list';
import { ListHeader } from './list-header';
import { ListRowView, type ListRowViewProps } from './list-row';

const WEB = Platform.OS === 'web';

export function DownloadList(props: HistoryListProps) {
  return (
    <LayoutAnimationConfig skipEntering>
      <Downloads />
      <HistoryList {...props} />
    </LayoutAnimationConfig>
  );
}

/** What is saving, and what was saved in this visit. Nothing at all while there is none. */
function Downloads() {
  const side = platformSide();
  const { t } = copyFor(side);
  const motionReduced = useA11y((state) => state.motionReduced);
  const rows = useListRows(side);
  if (rows.length === 0) return null;
  const entering = fadeIn(motionReduced, motion.dur.base);
  const exiting = fadeOut(motionReduced, motion.dur.micro);

  return (
    <EnteringView entering={entering} exiting={exiting} style={styles.list}>
      <ListHeader
        title={t('transfers.list.title')}
        clearLabel={t('a11y.list.clear')}
        onClear={clearable(rows) ? () => removeRows(rows, side, true) : undefined}
      />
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
    </EnteringView>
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
  // The room below keeps the History's header apart from the last row.
  list: { gap: 8, paddingBottom: 12 },
});
