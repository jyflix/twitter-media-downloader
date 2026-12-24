/**
 * Tells screen readers how a save ended when it isn't the one on the Dock (docs/DESIGN.md 12.2): "Saved 2 items", "1 save
 * failed". The Save flow speaks for the one on the Dock, and the rows of the downloads list announce nothing.
 *
 * Importing this file starts it: it follows the downloads store for as long as the app runs.
 */
import { jobsOf, useDownloads } from '@/core/downloads';
import { platformSide } from '@/ui';
import { announce } from '@/ui/a11y/announce';

import { endedAnnouncement, hasEnded } from './rows';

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
