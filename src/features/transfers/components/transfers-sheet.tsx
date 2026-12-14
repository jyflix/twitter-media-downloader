/**
 * The Transfers sheet's content (docs/DESIGN.md 7.9): "In progress", one DownloadCard per batch with its × "Cancel
 * all" (relaunch rows included, 9.7); "Done", the last 10 finished batches as compact rows; then the tertiary "Clear
 * finished". With nothing to show, the EmptyState "No transfers right now".
 *
 * Batches held in a cancel's Undo window are in neither list until Undo brings them back (9.6). Cards and rows fade in
 * and out (160) while the rest reflows (`spring.smooth`); with Reduce Motion the fades are 150 ms and the reflow is
 * instant (4.5).
 */
import { StyleSheet, View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { useShallow } from 'zustand/react/shallow';

import { copyFor } from '@/copy';
import { finishedBatchIds, inProgressBatchIds, relaunchBatchIds, useDownloads } from '@/core/downloads';
import { haptics } from '@/core/haptics';
import { motion, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { Button, EmptyState, fadeIn, fadeOut, platformSide, Text } from '@/ui';

import { cancelAll } from '../actions';
import { useClock } from '../clock';
import { transfersSections } from '../rows';
import { DoneRow } from './done-row';
import { DownloadCard } from './download-card';

const reflow = LinearTransition.springify()
  .stiffness(motion.spring.smooth.stiffness)
  .damping(motion.spring.smooth.damping)
  .mass(motion.spring.smooth.mass);

export function TransfersSheet() {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const side = platformSide();
  const { t } = copyFor(side);
  const now = useClock();
  const order = useDownloads((state) => state.order);
  const inProgress = useDownloads(useShallow(inProgressBatchIds));
  const relaunch = useDownloads(useShallow(relaunchBatchIds));
  const finished = useDownloads(useShallow((state) => finishedBatchIds(state)));
  const sections = transfersSections(order, { inProgress, relaunch, finished });

  if (sections.inProgress.length === 0 && sections.done.length === 0) {
    return <EmptyState on="surface" title={t('transfers.empty.title')} body={t('transfers.empty.body')} style={styles.empty} />;
  }

  const entering = fadeIn(motionReduced, motion.dur.fast);
  const exiting = fadeOut(motionReduced, motion.dur.fast);
  return (
    <View style={{ gap: theme.layout.sectionGap }}>
      {sections.inProgress.length > 0 ? (
        <Animated.View layout={reflow} style={{ gap: theme.layout.cardGap }}>
          <Text role="footnote" weight={600} color="text.secondary" accessibilityRole="header">
            {t('transfers.inProgress')}
          </Text>
          {sections.inProgress.map((batchId) => (
            <Animated.View key={batchId} layout={reflow} entering={entering} exiting={exiting}>
              <DownloadCard batchId={batchId} now={now} onCancelAll={() => cancelAll(batchId, side)} />
            </Animated.View>
          ))}
        </Animated.View>
      ) : null}
      {sections.done.length > 0 ? (
        <Animated.View layout={reflow}>
          <Text role="footnote" weight={600} color="text.secondary" accessibilityRole="header" style={styles.doneHeader}>
            {t('transfers.done')}
          </Text>
          {sections.done.map((batchId) => (
            <Animated.View key={batchId} layout={reflow} entering={entering} exiting={exiting}>
              <DoneRow batchId={batchId} now={now} />
            </Animated.View>
          ))}
        </Animated.View>
      ) : null}
      {sections.clearable ? (
        <Animated.View layout={reflow} style={styles.clear}>
          <Button
            variant="tertiary"
            label={t('transfers.clearFinished')}
            onPress={() => {
              // It runs at once, with no dialog (0.2); `tap` is its feedback (section 5).
              haptics.tap();
              useDownloads.getState().clearFinished();
            }}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { paddingVertical: 32 },
  doneHeader: { marginBottom: 4 },
  clear: { alignItems: 'center' },
});
