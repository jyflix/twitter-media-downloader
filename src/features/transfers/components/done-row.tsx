/**
 * A finished batch in the Transfers sheet's "Done" (docs/DESIGN.md 7.9): the 24 pt avatar and "4 items · Saved 2 min
 * ago" with **Share** while the batch keeps a saved file (6.17), or "1 failed" (`status.danger`) with **Retry**, which
 * retries the batch's failed items (8.8).
 */
import { StyleSheet, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';

import { jobsOf, shareJob, useDownloads } from '@/core/downloads';
import { Button, platformSide, Text } from '@/ui';

import { retryFailedBatch, shareBatch } from '../actions';
import { doneRow } from '../rows';
import { CardAvatar } from './card-avatar';

export type DoneRowProps = {
  batchId: string;
  /** The clock "Saved 2 min ago" ages with. */
  now: number;
};

export function DoneRow({ batchId, now }: DoneRowProps) {
  const side = platformSide();
  const batch = useDownloads((state) => state.batches[batchId]);
  const jobs = useDownloads(useShallow((state) => jobsOf(state, batchId)));
  if (!batch || jobs.length === 0) return null;

  const view = doneRow(batch, jobs, now, side, shareJob(jobs) !== undefined);
  return (
    <View style={styles.row}>
      <View accessible accessibilityLabel={view.accessibilityLabel} style={styles.item}>
        <CardAvatar author={batch.post.author} />
        <Text role="callout" color={view.retry ? 'status.danger' : 'text.secondary'} numberOfLines={1} style={styles.text}>
          {view.text}
        </Text>
      </View>
      {view.retry ? <Button variant="tertiary" size="S" label={view.retry.label} onPress={() => retryFailedBatch(batchId, side)} /> : null}
      {view.share ? <Button variant="tertiary" size="S" label={view.share.label} onPress={() => shareBatch(batchId)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 },
  item: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { flex: 1 },
});
