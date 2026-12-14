/**
 * The DownloadCard (docs/DESIGN.md 6.16): one batch. Radius 20, `bg.surface`, padding 12, e1.
 *
 * - Header (24 pt): the avatar, "@nasa · 4 items" (`callout` 600), the overall percentage (`numeric.m`,
 *   `text.secondary`) and, when `onCancelAll` is given (the Transfers sheet only), the 36 pt × "Cancel all" while
 *   something is left to cancel.
 * - The 4 pt ProgressBar, 8 below it. It freezes while everything unfinished waits for the connection (6.15).
 * - One 52 pt row per item, with its status and action (`transferRow()`).
 *
 * The header reads as one element: "Saving 4 items from at nasa, 46 percent".
 */
import { StyleSheet, View } from 'react-native';
import { useShallow } from 'zustand/react/shallow';

import { copyFor } from '@/copy';
import { batchProgress, jobsOf, rowState, useDownloads } from '@/core/downloads';
import { useTheme } from '@/theme';
import { IconButton, ProgressBar, platformSide, Text } from '@/ui';

import { runRowAction } from '../actions';
import { cardHeader, transferRow } from '../rows';
import { CardAvatar } from './card-avatar';
import { DownloadRow } from './download-row';

export type DownloadCardProps = {
  batchId: string;
  /** The clock rows read their stalls from (9.5). */
  now: number;
  /** Shows the × "Cancel all" (the Transfers sheet). */
  onCancelAll?: () => void;
};

export function DownloadCard({ batchId, now, onCancelAll }: DownloadCardProps) {
  const theme = useTheme();
  const side = platformSide();
  const batch = useDownloads((state) => state.batches[batchId]);
  const jobs = useDownloads(useShallow((state) => jobsOf(state, batchId)));
  if (!batch || jobs.length === 0) return null;

  const progress = batchProgress(jobs);
  const header = cardHeader(batch, jobs, progress, side);
  return (
    <View style={[styles.card, { backgroundColor: theme.colors.bg.surface, borderRadius: theme.radius.lg }, theme.elevation.e1]}>
      <View style={styles.header}>
        <View accessible accessibilityRole="header" accessibilityLabel={header.accessibilityLabel} style={styles.title}>
          <CardAvatar author={batch.post.author} />
          <Text role="callout" weight={600} numberOfLines={1} style={styles.handle}>
            {header.text}
          </Text>
          <Text role="numeric.m" color="text.secondary">
            {header.percent}
          </Text>
        </View>
        {onCancelAll && header.cancellable ? (
          <IconButton
            icon="x"
            variant="compact"
            accessibilityLabel={copyFor(side).t('transfers.card.cancelAll')}
            onPress={onCancelAll}
            style={styles.cancel}
          />
        ) : null}
      </View>
      <ProgressBar progress={progress} tone={header.frozen ? 'frozen' : 'accent'} style={styles.bar} />
      {jobs.map((job) => (
        <DownloadRow
          key={job.id}
          job={job}
          view={transferRow(job, rowState(job, now), jobs.length, side)}
          onAction={(kind) => runRowAction(job, kind, side)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 12 },
  header: { minHeight: 24, flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  handle: { flex: 1 },
  // The 36 pt × reaches past the 24 pt header without growing it.
  cancel: { marginVertical: -6 },
  bar: { marginTop: 8, marginBottom: 4 },
});
