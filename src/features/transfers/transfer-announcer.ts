/**
 * The transfer announcer (docs/DESIGN.md 12.2): a batch that only the TransferPill shows says how it ended, in the
 * pill's words as spoken ("Saved 2 items", "1 save failed, Review"). The Save flow speaks for the batch on its Dock
 * while Save is in front (12.5), so that one is left to it; the pill and the accessory never announce.
 *
 * It follows the downloads store from the first import. The tab in front comes from the tab bar
 * (`useTransferAccessory`); without one (the web preview) Save counts as in front.
 */

import { jobsOf, useDownloads } from '@/core/downloads';
import { platformSide } from '@/ui';
import { announce } from '@/ui/a11y/announce';

import { endedAnnouncement, hasEnded } from './pill';

let frontTab = 'index';

/** The route name of the tab in front. */
export function setFrontTab(tab: string): void {
  frontTab = tab;
}

useDownloads.subscribe((state, previous) => {
  if (state.jobs === previous.jobs) return;
  for (const batchId of state.order) {
    const before = jobsOf(previous, batchId);
    const after = jobsOf(state, batchId);
    if (before.length === 0 || hasEnded(before) || !hasEnded(after)) continue;
    // The Dock speaks for its own batch; a dismissed batch has been seen.
    if ((frontTab === 'index' && batchId === state.screenBatchId) || state.batches[batchId]?.dismissed) continue;
    const message = endedAnnouncement(after, platformSide());
    if (message) announce(message);
  }
});
