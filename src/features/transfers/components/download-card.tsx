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
 *
 * The Save canvas shows it under the PostCard for a batch at font scale ≥ 1.5 or with a screen reader on (3.2, 6.16):
 * there a failed row's Retry goes through the Save flow (`onRetry`), and a sensitive post's thumbnails stay `covered`.
 */
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import { useShallow } from 'zustand/react/shallow';

import { copyFor } from '@/copy';
import { batchProgress, type DownloadJob, jobsOf, rowState, useDownloads } from '@/core/downloads';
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
  /** A failed row's Retry. Default: the sheet's, with the recovery it runs off screen (8.7). */
  onRetry?: (job: DownloadJob) => void;
  /** The rows' thumbnails show their type glyph instead of the image (6.9). */
  covered?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function DownloadCard({ batchId, now, onCancelAll, onRetry, covered = false, style }: DownloadCardProps) {
  const theme = useTheme();
  const side = platformSide();
  const batch = useDownloads((state) => state.batches[batchId]);
  const jobs = useDownloads(useShallow((state) => jobsOf(state, batchId)));
  if (!batch || jobs.length === 0) return null;

  const progress = batchProgress(jobs);
  const header = cardHeader(batch, jobs, progress, side);
  return (
    <View style={[styles.card, { backgroundColor: theme.colors.bg.surface, borderRadius: theme.radius.lg }, theme.elevation.e1, style]}>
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
          onAction={(kind) => (kind === 'retry' && onRetry ? onRetry(job) : runRowAction(job, kind, side))}
          covered={covered}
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
