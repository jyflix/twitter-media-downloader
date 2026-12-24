/**
 * What the app keeps between launches, in AsyncStorage (localStorage on web): under one key, the links the clipboard
 * suggestion doesn't offer again (src/core/clipboard.ts). At launch, what earlier versions saved goes
 * (`removeLegacyKeys()`).
 *
 * The rest is persistence for zustand stores, versioned so their shape can migrate safely. No store in the app uses it.
 * Three rules protect saved data:
 * - a store never writes a key it hasn't read successfully in this session (`guardWrites`), so a failed
 *   read can't be followed by its empty starting state being saved over the user's data; a load that
 *   fails after the read (a `migrate` step that throws) blocks the key again (`block`);
 * - data saved by a newer version of the app (after a downgrade, or a reinstall of an older build) fails
 *   the read (`NewerDataError`): this version can't know what it holds, so it leaves it for that version;
 * - text that isn't a saved state is reported (`onCorrupt`) and the read resolves empty, so the store
 *   starts over deliberately instead of failing on every launch.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PersistStorage, StorageValue } from 'zustand/middleware';

/** Storage keys, namespaced so other libraries can't collide with them. */
export const STORAGE_KEYS = {
  clipboard: 'xvideo.clipboard',
} as const;

/**
 * What earlier versions saved that nothing reads anymore: the settings, the Library's index where the web preview
 * kept it (natively it was a file, which src/core/files.ts deletes), the prefs of the removed how-to sheet, and the
 * downloads list's saved items (the list now lasts only as long as the app's process).
 */
export const LEGACY_KEYS = ['xvideo.settings', 'xvideo.library', 'xvideo.library.corrupt', 'xvideo.prefs', 'xvideo.saved'] as const;

/** Deletes LEGACY_KEYS. Best effort: a failure leaves them for the next launch. */
export async function removeLegacyKeys(): Promise<void> {
  try {
    await AsyncStorage.multiRemove([...LEGACY_KEYS]);
  } catch {
    // They hold nothing anyone can reach, so there's nothing to tell.
  }
}

/** Where a store's text lives (AsyncStorage's shape). Reads resolve null for a missing key and reject on I/O errors. */
export interface TextStorage {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
}

export interface JsonStorageOptions {
  /**
   * Called with stored text that isn't a saved state (e.g. cut short). The read then resolves empty and
   * the store starts from its defaults. Throwing fails the read instead, leaving the data alone.
   */
  onCorrupt?: (key: string, text: string) => void | Promise<void>;
}

/** zustand storage over text, as JSON. */
export function jsonStorage<S>(storage: TextStorage, options: JsonStorageOptions = {}): PersistStorage<S> {
  // The text each key holds (or is being given), so saving an unchanged state costs nothing.
  const stored = new Map<string, string>();
  return {
    getItem: async (key) => {
      const text = await storage.getItem(key);
      if (text === null) return null;
      const value = parseStorageValue<S>(text);
      if (!value) {
        await options.onCorrupt?.(key, text);
        return null;
      }
      stored.set(key, text);
      return value;
    },
    setItem: async (key, value) => {
      const text = JSON.stringify(value);
      if (stored.get(key) === text) return;
      stored.set(key, text);
      try {
        await storage.setItem(key, text);
      } catch (error) {
        // Nobody awaits a store's save: report it, and let the next change try again.
        stored.delete(key);
        console.warn(`Couldn't save ${key}`, error);
      }
    },
    removeItem: async (key) => {
      stored.delete(key);
      await storage.removeItem(key);
    },
  };
}

/** The saved state in `text`, or undefined when it isn't one. */
function parseStorageValue<S>(text: string): StorageValue<S> | undefined {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null || Array.isArray(value) || !('state' in value)) return undefined;
    return value as StorageValue<S>;
  } catch {
    return undefined;
  }
}

/** Saved data whose version is newer than the store's: written by a newer version of the app. */
export class NewerDataError extends Error {
  constructor(key: string, savedVersion: number, version: number) {
    super(`${key} was saved by version ${savedVersion} of its data; this app reads up to version ${version}`);
    this.name = 'NewerDataError';
  }
}

/** zustand storage that saves a key only after reading it (`guardWrites`). */
export type GuardedStorage<S> = PersistStorage<S> & {
  /**
   * Blocks saves of `key` again, until its next successful read. For a load that fails after the read:
   * zustand then reports the error, but the store's next change would still be saved over the data.
   */
  block: (key: string) => void;
};

/**
 * Lets a store write a key only once a read of it has succeeded in this session. When the saved data
 * can't be read (an I/O error, a value too big for the storage…) the store opens without it, and this
 * keeps its next change from being saved over the data that is still there.
 *
 * Data saved at a `version` newer than the store's counts as unreadable, even when it parses: zustand
 * would hand it to `migrate`, which only knows older versions, and then save the result over it. Here
 * the read fails instead, so the store opens on its defaults with nothing saved, and the data is still
 * there for the newer version when the user updates again.
 */
export function guardWrites<S>(storage: PersistStorage<S>, version: number): GuardedStorage<S> {
  const readable = new Set<string>();
  return {
    getItem: async (key) => {
      const value = await storage.getItem(key);
      if (typeof value?.version === 'number' && value.version > version) {
        // Also after an earlier successful read: something newer has written the key since (another tab on web).
        readable.delete(key);
        throw new NewerDataError(key, value.version, version);
      }
      readable.add(key);
      return value;
    },
    setItem: (key, value) => (readable.has(key) ? storage.setItem(key, value) : undefined),
    removeItem: (key) => (readable.has(key) ? storage.removeItem(key) : undefined),
    block: (key) => void readable.delete(key),
  };
}

/** AsyncStorage (localStorage on web) as zustand storage. */
export function appStorage<S>(options?: JsonStorageOptions): PersistStorage<S> {
  return jsonStorage<S>(AsyncStorage, options);
}
