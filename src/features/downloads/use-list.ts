/** The rows of the downloads list (./list.ts) and the items of the History (./history.ts), read from their stores. */
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

import type { Side } from '@/copy';
import { type DownloadJob, isLive, jobProgress, rowState, useDownloads } from '@/core/downloads';
import { type SavedItem, useHistory } from '@/core/history';
import { useClock } from '@/features/transfers/clock';

import { isListed, type ListJob, type ListRow, listRows } from './list';
import { useVisit } from './visit';

/** The job ids of the rows taken off the list (Remove, Clear): in memory, for this run only, like the jobs. */
export const useHiddenRows = create<{ readonly ids: readonly string[] }>()(() => ({ ids: [] }));

// A row taken off the list comes back once its job runs again: a new save of the same post continues a failed one,
// and the saves that Photos access blocked run again once it is on.
useDownloads.subscribe((state) => {
  const { ids } = useHiddenRows.getState();
  const back = ids.filter((id) => {
    const job = state.jobs[id];
    return job !== undefined && isLive(job);
  });
  if (back.length > 0) useHiddenRows.setState({ ids: ids.filter((id) => !back.includes(id)) });
});

export function useListRows(side: Side): ListRow[] {
  const { jobs, batches, order } = useDownloads(useShallow((state) => ({ jobs: state.jobs, batches: state.batches, order: state.order })));
  // Time only matters to a running download: without bytes for a while, its row says so.
  const now = useClock(Object.values(jobs).some((job) => job.status === 'downloading'));
  const hidden = useHiddenRows((state) => state.ids);
  const visitStart = useVisit((state) => state.startedAt);
  const live: ListJob[] = order.flatMap((batchId) => {
    const batch = batches[batchId];
    if (!batch) return [];
    return batch.jobIds.flatMap((jobId) => {
      const job = jobs[jobId];
      if (!job || !isListed(job, hidden, visitStart)) return [];
      return [{ job, state: rowState(job, now), progress: jobProgress(job), post: batch.post }];
    });
  });
  return listRows(live, side);
}

/** The media on the downloads list, by key. It doesn't change with every progress tick. */
function useListedKeys(): readonly string[] {
  const hidden = useHiddenRows((state) => state.ids);
  const visitStart = useVisit((state) => state.startedAt);
  return useDownloads(
    useShallow((state) =>
      Object.values(state.jobs)
        .filter((job) => isListed(job, hidden, visitStart))
        .map((job) => job.media.key),
    ),
  );
}

/** The saved jobs that have a row on the downloads list. */
export function listedSaves(jobs: Readonly<Record<string, DownloadJob>>, hidden: readonly string[], visitStart: number): DownloadJob[] {
  return Object.values(jobs).filter((job) => job.savedToPhotos && isListed(job, hidden, visitStart));
}

/**
 * What the History shows, newest first: everything saved that isn't on the downloads list above it as saved. An item that
 * is being saved again, or failed to, is still there with its last save.
 */
export function useEarlierItems(): readonly SavedItem[] {
  const hidden = useHiddenRows((state) => state.ids);
  const visitStart = useVisit((state) => state.startedAt);
  const above = useDownloads(useShallow(({ jobs }) => listedSaves(jobs, hidden, visitStart).map((job) => job.media.key)));
  const items = useHistory((state) => state.items);
  return items.filter(({ id }) => !above.includes(id));
}

/** Whether there is anything to list, saving or saved. */
export function useListed(): boolean {
  const listed = useListedKeys().length > 0;
  const remembered = useHistory((state) => state.items.length > 0);
  return listed || remembered;
}

/** The media whose downloaded file the app still has, by key: until it's closed, Share can send those on an iPhone too. */
export function useKeptKeys(): readonly string[] {
  return useDownloads(
    useShallow((state) =>
      Object.values(state.jobs)
        .filter((job) => job.status === 'done' && job.fileUri)
        .map((job) => job.media.key),
    ),
  );
}
