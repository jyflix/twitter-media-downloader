/**
 * The transfer announcer (docs/DESIGN.md 12.2): a batch that only the TransferPill shows says how it ended, in the
 * pill's words as spoken ("Saved 2 items", "1 save failed, Review"). The Save flow speaks for the batch on its Dock
 * (12.5), so that one is left to it; the pill never announces.
 *
 * It follows the downloads store from the first import.
 */

import { jobsOf, useDownloads } from '@/core/downloads';
import { platformSide } from '@/ui';
import { announce } from '@/ui/a11y/announce';

import { endedAnnouncement, hasEnded } from './pill';

useDownloads.subscribe((state, previous) => {
  if (state.jobs === previous.jobs) return;
  for (const batchId of state.order) {
    const before = jobsOf(previous, batchId);
    const after = jobsOf(state, batchId);
    if (before.length === 0 || hasEnded(before) || !hasEnded(after)) continue;
    // The Dock speaks for its own batch; a dismissed batch has been seen.
    if (batchId === state.screenBatchId || state.batches[batchId]?.dismissed) continue;
    const message = endedAnnouncement(after, platformSide());
    if (message) announce(message);
  }
});
