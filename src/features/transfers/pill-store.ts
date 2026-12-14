/**
 * The TransferPill's state (docs/DESIGN.md 6.20, 9.5). It follows the downloads store and keeps the Save canvas's
 * summary: every transfer but the batch the Save screen shows, which its Dock speaks for.
 *
 * The text changes at most once a second (9.5), and an active summary never goes backward (6.20, `steadyPill()`).
 * "Saved 2 items" leaves after 2.5 s (10 s with a screen reader on, 12.4), so a timer re-reads the store when it's
 * due.
 */
import { create } from 'zustand';

import { type PillSummary, pillSummary, useDownloads } from '@/core/downloads';
import { useA11y } from '@/theme/a11y';

import { pillDoneMs, pillShowAt, samePill, steadyPill } from './pill';

export interface PillState {
  readonly summary?: PillSummary;
  /** When `summary` was last replaced. */
  readonly shownAt: number;
}

export const usePill = create<PillState>()(() => ({ shownAt: 0 }));

let paceTimer: ReturnType<typeof setTimeout> | undefined;
let doneTimer: ReturnType<typeof setTimeout> | undefined;

function follow(): void {
  const now = Date.now();
  const doneWithin = pillDoneMs(useA11y.getState().screenReader);
  const latest = pillSummary(useDownloads.getState(), { now, doneWithin });
  pace(latest, now);
  // Re-read when "Saved…" is due to leave.
  clearTimeout(doneTimer);
  if (latest?.kind === 'done') doneTimer = setTimeout(follow, Math.max(0, latest.finishedAt + doneWithin - now));
}

function pace(latest: PillSummary | undefined, now: number): void {
  const shown = usePill.getState();
  const next = steadyPill(shown.summary, latest);
  clearTimeout(paceTimer);
  if (samePill(shown.summary, next)) return;
  const at = pillShowAt(shown.summary, shown.shownAt, next, now);
  if (at <= now) usePill.setState({ summary: next, shownAt: now });
  else paceTimer = setTimeout(follow, at - now);
}

useDownloads.subscribe(follow);
useA11y.subscribe((state, previous) => {
  if (state.screenReader !== previous.screenReader) follow();
});
follow();
