/**
 * Storage for the library index (native): a JSON file in the app's documents folder.
 *
 * Not AsyncStorage: on Android it keeps each value in one SQLite row read through a 2 MB cursor window
 * (in a database capped at 6 MB), which a full library can outgrow.
 *
 * A save never leaves a half-written index: the new text goes to a temporary file next to the index,
 * which then replaces it. Replacing deletes the old index before moving the new file in (that's how
 * expo-file-system overwrites on both platforms, and what we do ourselves if a move refuses to
 * overwrite), so if the app dies in between (or the move fails), the next read or save finds only the
 * temporary file, which is complete, and puts it in place before anything else.
 */
import { File, Paths } from 'expo-file-system';
import type { PersistStorage } from 'zustand/middleware';

import { jsonStorage, type TextStorage } from './persist';

/** 'xvideo.library' → xvideo-library.json, its temporary file and the backup of unreadable data. */
function filesFor(key: string) {
  const base = key.replace(/[^\w-]+/g, '-');
  return {
    index: new File(Paths.document, `${base}.json`),
    temp: new File(Paths.document, `${base}.json.tmp`),
    backup: new File(Paths.document, `${base}.corrupt.json`),
  };
}

let queue: Promise<unknown> = Promise.resolve();

/** Runs file operations one at a time, in order, so a read never sees a save half done. */
function serially<T>(operation: () => Promise<T>): Promise<T> {
  const result = queue.then(operation);
  queue = result.catch(() => undefined);
  return result;
}

/**
 * Moves or copies a file onto `destination`, replacing what's there. If the platform won't overwrite,
 * the old file is deleted first; callers only do this once the source is complete.
 */
async function replace(destination: File, relocate: (overwrite: boolean) => Promise<void>): Promise<void> {
  try {
    await relocate(true);
  } catch (error) {
    if (!destination.exists) throw error;
    destination.delete();
    await relocate(false);
  }
}

/**
 * Finishes an interrupted save: the old index is gone and the temporary file holds the complete new one.
 * Until then that file is the only good copy, so nothing may write over it. (Its own File objects: a
 * move points the moved object at the destination.)
 */
async function recover(key: string): Promise<void> {
  const { index, temp } = filesFor(key);
  if (!index.exists && temp.exists) await temp.move(index);
}

const indexFiles: TextStorage = {
  getItem: (key) =>
    serially(async () => {
      await recover(key);
      const { index } = filesFor(key);
      return index.exists ? await index.text() : null;
    }),
  setItem: (key, value) =>
    serially(async () => {
      // A replace that failed after deleting the index leaves things this way in a running app, too.
      await recover(key);
      const { index, temp } = filesFor(key);
      await temp.write(value);
      await replace(index, (overwrite) => temp.move(index, { overwrite }));
    }),
  removeItem: (key) =>
    serially(async () => {
      const { index, temp } = filesFor(key);
      for (const file of [temp, index]) if (file.exists) file.delete();
    }),
};

/**
 * The library index as zustand storage. Unreadable data is copied aside (replacing an older copy)
 * before the library starts over, then `onReset` lets the app explain what happened.
 */
export function createLibraryStorage<S>(onReset: () => void): PersistStorage<S> {
  return jsonStorage<S>(indexFiles, {
    onCorrupt: async (key) => {
      await serially(async () => {
        const { index, backup } = filesFor(key);
        await replace(backup, (overwrite) => index.copy(backup, { overwrite }));
      });
      onReset();
    },
  });
}
