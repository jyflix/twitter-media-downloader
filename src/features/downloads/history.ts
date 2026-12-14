/**
 * The saved items behind the downloads list (docs/DESIGN.md 7.1): the last `HISTORY_CAP`, kept in AsyncStorage
 * (localStorage on web) under `xvideo.saved`, so the list still shows them, and shares their files, after a relaunch.
 * It follows the downloads store from the first import: a job whose save finishes joins it at once.
 *
 * `hidden` holds the rows taken off the list while their job is still in the downloads store, for this run only.
 * Nothing here ever touches Photos or the Gallery.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { useDownloads } from '@/core/downloads';
import { appStorage, guardWrites, STORAGE_KEYS } from '@/core/persist';

import { addSaved, isSavedItem, type SavedItem, savedItemOf } from './list';

const VERSION = 1;

interface Stored {
  readonly items: readonly SavedItem[];
}

export interface HistoryState {
  /** Newest first. */
  readonly items: readonly SavedItem[];
  /** Job ids whose rows left the list. */
  readonly hidden: readonly string[];
}

const storage = guardWrites<Stored>(appStorage<Stored>(), VERSION);

export const useHistory = create<HistoryState>()(
  persist<HistoryState, [], [], Stored>(() => ({ items: [], hidden: [] }), {
    name: STORAGE_KEYS.saved,
    version: VERSION,
    storage,
    partialize: (state): Stored => ({ items: state.items }),
    // What isn't a saved item is dropped, and saves that finished before the read join the stored ones.
    merge: (stored, current) => {
      const items = (stored as Partial<Stored> | undefined)?.items;
      return { ...current, items: addSaved(Array.isArray(items) ? items.filter(isSavedItem) : [], current.items) };
    },
    onRehydrateStorage: () => (_state, error) => {
      if (error) storage.block(STORAGE_KEYS.saved);
    },
  }),
);

/** The saved item a row's Share reads, by job id. */
export function savedItem(id: string): SavedItem | undefined {
  return useHistory.getState().items.find((item) => item.id === id);
}

useDownloads.subscribe((state, previous) => {
  if (state.jobs === previous.jobs) return;
  const saved: SavedItem[] = [];
  for (const job of Object.values(state.jobs)) {
    if (job.status !== 'done' || previous.jobs[job.id]?.status === 'done') continue;
    const batch = state.batches[job.batchId];
    const item = batch ? savedItemOf(job, batch.post) : undefined;
    if (item) saved.push(item);
  }
  if (saved.length > 0) useHistory.setState((history) => ({ items: addSaved(history.items, saved) }));
});
