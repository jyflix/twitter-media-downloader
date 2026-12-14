/**
 * The downloads list's rows (./list.ts) from the downloads store and the saved history, for the screen. Rows age on a
 * one-second clock while the list is on screen, so a download that stops getting bytes turns "Waiting for X…" (9.5).
 */
import { useShallow } from 'zustand/react/shallow';

import type { Side } from '@/copy';
import { jobProgress, rowState, useDownloads } from '@/core/downloads';
import { useClock } from '@/features/transfers/clock';

import { useHistory } from './history';
import { hasRows, type ListJob, type ListRow, listRows } from './list';

export function useListRows(side: Side): ListRow[] {
  const now = useClock();
  const { jobs, batches, order } = useDownloads(useShallow((state) => ({ jobs: state.jobs, batches: state.batches, order: state.order })));
  const items = useHistory((state) => state.items);
  const hidden = useHistory((state) => state.hidden);
  const live: ListJob[] = order.flatMap((batchId) => {
    const batch = batches[batchId];
    if (!batch) return [];
    return batch.jobIds.flatMap((jobId) => {
      const job = jobs[jobId];
      return job ? [{ job, state: rowState(job, now), progress: jobProgress(job), post: batch.post }] : [];
    });
  });
  return listRows(live, items, new Set(hidden), side);
}

/** Whether the list has a row, without following every progress tick. */
export function useListed(): boolean {
  const hidden = useHistory((state) => state.hidden);
  const saved = useHistory((state) => hasRows([], state.items, state.hidden));
  const live = useDownloads((state) => hasRows(Object.values(state.jobs), [], hidden));
  return saved || live;
}
