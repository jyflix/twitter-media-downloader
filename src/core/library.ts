/**
 * The Library: everything the user has saved, newest first (persisted).
 *
 * Each item keeps enough of the post to render without the network (author, text, thumbnail URL)
 * and, when "Keep a copy in the app" is on, the URI of the app's own copy. Removing a file keeps
 * the history entry, so it can be downloaded again later.
 *
 * Loading is careful with the user's data: if the saved library can't be read, or was saved by a newer
 * version of the app, the app opens without it (`loadFailed`) and saves nothing over it until `retryLoad`
 * succeeds; if it can't be parsed, it is set aside and the library starts over (`libraryReset`).
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { Author, MediaType, VerificationKind } from '@/engine';

import { seedLibrary } from './dev-aids';
import { clearLibraryFiles, deleteFile, fileExists, libraryDirectory, rebaseLibraryUris, uniqueFile } from './files';
import { createLibraryStorage } from './library-storage';
import { guardWrites, type LoadError, loadErrorOf, STORAGE_KEYS } from './persist';

export interface LibraryItem {
  /** Unique per media item and quality, e.g. "1732824684683784516:1:1080p". */
  id: string;
  postId: string;
  postUrl: string;
  mediaKey: string;
  mediaIndex: number;
  /** How many media items the post had (for "2 of 4" labels). */
  mediaCount: number;
  type: MediaType;
  /** Quality label, e.g. "1080p" (videos only). */
  quality?: string;
  width?: number;
  height?: number;
  aspectRatio: number;
  durationMs?: number;
  bytes?: number;
  author: Pick<Author, 'name' | 'handle' | 'avatarUrl' | 'avatarShape'> & { verified?: VerificationKind };
  /** Post text, trimmed for display. */
  text: string;
  /** Set when the media came from a quoted post. */
  quotedFrom?: string;
  thumbnailUrl: string;
  /** Direct media URL, for downloading again. */
  sourceUrl: string;
  fileName: string;
  /** App copy; undefined when not kept or removed. */
  fileUri?: string;
  savedToPhotos: boolean;
  savedAt: number;
}

interface LibraryStore {
  items: LibraryItem[];
  hydrated: boolean;
  /** The saved library couldn't be read: it isn't shown, and nothing is saved over it until `retryLoad` works. */
  loadFailed: boolean;
  /** Why, while `loadFailed`: unreadable, or saved by a newer version of the app (8.9). Null otherwise. Not saved. */
  loadError: LoadError | null;
  /** The saved library was unreadable: it was set aside (xvideo-library.corrupt.json) and the library started over. */
  libraryReset: boolean;
  /** Reads the saved library again (after `loadFailed`). Items saved meanwhile are kept. */
  retryLoad: () => Promise<void>;
  /** Clears `libraryReset` once the user has been told. */
  dismissReset: () => void;
  /** Adds an item, replacing an older save of the same media and quality. */
  upsert: (item: LibraryItem) => void;
  update: (id: string, patch: Partial<LibraryItem>) => void;
  /** Deletes the history entry and its file. */
  remove: (id: string) => void;
  /** Deletes only the app copy, keeping the history entry. */
  removeFile: (id: string) => void;
  /** Deletes every file in the library folder (even ones no entry points to), keeping the history. */
  clearFiles: () => void;
  clearHistory: () => void;
  /** Drops file references whose files no longer exist (e.g. the OS cleared storage). */
  reconcile: () => void;
}

const MAX_ITEMS = 2000;

/**
 * The version of the saved library's shape. Raise it only for a change `savedItems` can't absorb (a field
 * that changes meaning), and teach `migrate` the step from the version before.
 */
const VERSION = 1;

type SavedLibrary = Pick<LibraryStore, 'items'>;

// A library saved by a newer version fails to load here: `loadFailed`, and nothing is saved over it.
const storage = guardWrites<SavedLibrary>(
  createLibraryStorage(() => {
    // Reported while the store loads, when writes are still blocked: this only sets the flag.
    useLibrary.setState({ libraryReset: true });
  }),
  VERSION,
);

export const useLibrary = create<LibraryStore>()(
  persist(
    (set, get) => ({
      items: [],
      hydrated: false,
      loadFailed: false,
      loadError: null,
      libraryReset: false,
      retryLoad: (): Promise<void> => useLibrary.persist.rehydrate(),
      dismissReset: () => set({ libraryReset: false }),
      upsert: (item) => {
        const { items } = get();
        const previous = items.find((existing) => existing.id === item.id);
        if (previous?.fileUri && previous.fileUri !== item.fileUri) deleteFile(previous.fileUri);
        const next = [item, ...items.filter((existing) => existing.id !== item.id)];
        const kept = next.slice(0, MAX_ITEMS);
        // The oldest entries fall off the end: nothing could reach their copies any more.
        const referenced = new Set(kept.map((entry) => entry.fileUri));
        for (const dropped of next.slice(MAX_ITEMS)) if (!referenced.has(dropped.fileUri)) deleteFile(dropped.fileUri);
        set({ items: kept });
      },
      update: (id, patch) => set(({ items }) => ({ items: items.map((item) => (item.id === id ? { ...item, ...patch } : item)) })),
      remove: (id) => {
        const item = get().items.find((existing) => existing.id === id);
        deleteFile(item?.fileUri);
        set(({ items }) => ({ items: items.filter((existing) => existing.id !== id) }));
      },
      removeFile: (id) => {
        const item = get().items.find((existing) => existing.id === id);
        deleteFile(item?.fileUri);
        get().update(id, { fileUri: undefined });
      },
      clearFiles: () => {
        for (const item of get().items) deleteFile(item.fileUri);
        clearLibraryFiles();
        set(({ items }) => ({ items: items.map((item) => (item.fileUri ? { ...item, fileUri: undefined } : item)) }));
      },
      clearHistory: () => {
        for (const item of get().items) deleteFile(item.fileUri);
        set({ items: [] });
      },
      reconcile: () =>
        set(({ items }) => {
          let changed = false;
          const next = items.map((item) => {
            if (item.fileUri && !fileExists(item.fileUri)) {
              changed = true;
              return { ...item, fileUri: undefined };
            }
            return item;
          });
          return changed ? { items: next } : {};
        }),
    }),
    {
      name: STORAGE_KEYS.library,
      storage,
      version: VERSION,
      partialize: ({ items }) => ({ items }),
      // A library saved by an older version goes through `merge` like a current one, which keeps the valid items;
      // zustand then saves it at this version. Without `migrate` it would drop them and save the library over them.
      migrate: (persisted) => persisted as SavedLibrary,
      merge: (persisted, current) => {
        const saved = rebaseLibraryUris(savedItems(persisted));
        // Saves that finished before the library loaded (or while it couldn't) are newer than all of it.
        const added = new Set(current.items.map((item) => item.id));
        return { ...current, items: [...current.items, ...saved.filter((item) => !added.has(item.id))] };
      },
      onRehydrateStorage: () => (state, error) => {
        if (error !== undefined || !state) {
          // The read itself may have worked (a `migrate` step threw): what is saved must still not be saved over.
          storage.block(STORAGE_KEYS.library);
          // Open anyway (the splash screen waits for `hydrated`), without touching the saved library.
          useLibrary.setState({ hydrated: true, loadFailed: true, loadError: loadErrorOf(error) });
          return;
        }
        useLibrary.setState({ hydrated: true, loadFailed: false, loadError: null });
        useLibrary.getState().reconcile();
        // Mock builds only: an empty Library gets the screenshot seed (DESIGN.md 16.2).
        seedLibrary(useLibrary, { libraryDirectory, uniqueFile });
      },
    },
  ),
);

/** The valid items of persisted data. */
function savedItems(persisted: unknown): LibraryItem[] {
  const items = (persisted as { items?: unknown } | undefined)?.items;
  return Array.isArray(items) ? items.filter(isLibraryItem) : [];
}

function isLibraryItem(value: unknown): value is LibraryItem {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Partial<LibraryItem>;
  return (
    typeof item.id === 'string' &&
    typeof item.postId === 'string' &&
    typeof item.thumbnailUrl === 'string' &&
    typeof item.savedAt === 'number' &&
    (item.type === 'video' || item.type === 'gif' || item.type === 'photo') &&
    typeof item.author === 'object' &&
    item.author !== null &&
    (item.fileUri === undefined || typeof item.fileUri === 'string')
  );
}

/** Bytes used by the app's own copies. */
export function libraryBytes(items: LibraryItem[]): number {
  return items.reduce((sum, item) => sum + (item.fileUri ? (item.bytes ?? 0) : 0), 0);
}
