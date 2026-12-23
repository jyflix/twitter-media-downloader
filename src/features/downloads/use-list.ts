/**
 * The downloads list's rows (./list.ts) from the downloads store, for the screen. Rows age on a one-second clock while
 * the list is on screen, so a download that stops getting bytes turns "Waiting for the file…" (9.5).
 */
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

import type { Side } from '@/copy';
import { isLive, jobProgress, rowState, useDownloads } from '@/core/downloads';
import { useClock } from '@/features/transfers/clock';

import { hasRows, type ListJob, type ListRow, listRows } from './list';

/** The job ids of the rows taken off the list (Remove, Clear): in memory, for this run only, like the list. */
export const useHiddenRows = create<{ readonly ids: readonly string[] }>()(() => ({ ids: [] }));

// A row taken off the list comes back once its job runs again: a new save of the same post continues a failed one,
// and Photos access coming back retries the saves it blocked (8.7).
useDownloads.subscribe((state) => {
  const { ids } = useHiddenRows.getState();
  const back = ids.filter((id) => {
    const job = state.jobs[id];
    return job !== undefined && isLive(job);
  });
  if (back.length > 0) useHiddenRows.setState({ ids: ids.filter((id) => !back.includes(id)) });
});

export function useListRows(side: Side): ListRow[] {
  const now = useClock();
  const { jobs, batches, order } = useDownloads(useShallow((state) => ({ jobs: state.jobs, batches: state.batches, order: state.order })));
  const hidden = useHiddenRows((state) => state.ids);
  const live: ListJob[] = order.flatMap((batchId) => {
    const batch = batches[batchId];
    if (!batch) return [];
    return batch.jobIds.flatMap((jobId) => {
      const job = jobs[jobId];
      return job ? [{ job, state: rowState(job, now), progress: jobProgress(job), post: batch.post }] : [];
    });
  });
  return listRows(live, new Set(hidden), side);
}

/** Whether the list has a row, without following every progress tick. */
export function useListed(): boolean {
  const hidden = useHiddenRows((state) => state.ids);
  return useDownloads((state) => hasRows(Object.values(state.jobs), hidden));
}
