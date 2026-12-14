/**
 * The TransferPill's shared state (docs/DESIGN.md 6.20, 2.3, 9.5). Every pill reads this one store: the Save canvas's,
 * the Library's and Settings', and the iOS 26 bottom accessory, which iOS renders twice and which holds no state of
 * its own. It follows the downloads store and keeps two summaries:
 *
 * - `save`: for the Save canvas, without the batch the Save screen shows (its Dock speaks for it).
 * - `elsewhere`: for every other tab, where the Save screen's batch is off screen too.
 *
 * Each summary's text changes at most once a second (9.5), and an active one never goes backward (6.20,
 * `steadyPill()`). "Saved 2 items" leaves after 2.5 s (10 s with a screen reader on, 12.4), so a timer re-reads the
 * store when it's due.
 */
import { create } from 'zustand';

import { type DownloadsState, type PillSummary, pillSummary, useDownloads } from '@/core/downloads';
import { useA11y } from '@/theme/a11y';

import { pillDoneMs, pillShowAt, samePill, steadyPill } from './pill';

interface Paced {
  readonly summary?: PillSummary;
  /** When `summary` was last replaced. */
  readonly shownAt: number;
}

export interface PillState {
  readonly save: Paced;
  readonly elsewhere: Paced;
}

/** Which summary a pill reads. */
export type PillPlace = keyof PillState;

export const usePill = create<PillState>()(() => ({ save: { shownAt: 0 }, elsewhere: { shownAt: 0 } }));

const paceTimers: Partial<Record<PillPlace, ReturnType<typeof setTimeout>>> = {};
let doneTimer: ReturnType<typeof setTimeout> | undefined;

function summaries(state: DownloadsState, now: number): Record<PillPlace, PillSummary | undefined> {
  const doneWithin = pillDoneMs(useA11y.getState().screenReader);
  return {
    save: pillSummary(state, { now, doneWithin }),
    elsewhere: pillSummary({ ...state, screenBatchId: undefined }, { now, doneWithin }),
  };
}

function follow(): void {
  const now = Date.now();
  const next = summaries(useDownloads.getState(), now);
  for (const place of ['save', 'elsewhere'] as const) pace(place, next[place], now);
  // Re-read when the newest "Saved…" is due to leave.
  clearTimeout(doneTimer);
  const ends = [next.save, next.elsewhere].flatMap((summary) =>
    summary?.kind === 'done' ? [summary.finishedAt + pillDoneMs(useA11y.getState().screenReader)] : [],
  );
  if (ends.length > 0) doneTimer = setTimeout(follow, Math.max(0, Math.min(...ends) - now));
}

function pace(place: PillPlace, latest: PillSummary | undefined, now: number): void {
  const shown = usePill.getState()[place];
  const next = steadyPill(shown.summary, latest);
  clearTimeout(paceTimers[place]);
  if (samePill(shown.summary, next)) return;
  const at = pillShowAt(shown.summary, shown.shownAt, next, now);
  const value: Paced = { summary: next, shownAt: now };
  if (at <= now) usePill.setState(place === 'save' ? { save: value } : { elsewhere: value });
  else paceTimers[place] = setTimeout(follow, at - now);
}

useDownloads.subscribe(follow);
useA11y.subscribe((state, previous) => {
  if (state.screenReader !== previous.screenReader) follow();
});
follow();
