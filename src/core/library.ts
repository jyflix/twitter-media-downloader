/**
 * The Library: everything the user has saved, newest first (persisted).
 *
 * Each item keeps enough of the post to render without the network (author, text, thumbnail URL)
 * and, when "Keep a copy in the app" is on, the URI of the app's own copy. Removing a file keeps
 * the history entry, so it can be downloaded again later.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { Author, MediaType, VerificationKind } from '@/engine';

import { deleteFile, fileExists } from './files';
import { appStorage, STORAGE_KEYS } from './persist';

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
  /** Adds an item, replacing an older save of the same media and quality. */
  upsert: (item: LibraryItem) => void;
  update: (id: string, patch: Partial<LibraryItem>) => void;
  /** Deletes the history entry and its file. */
  remove: (id: string) => void;
  /** Deletes only the app copy, keeping the history entry. */
  removeFile: (id: string) => void;
  clearFiles: () => void;
  clearHistory: () => void;
  /** Drops file references whose files no longer exist (e.g. the OS cleared storage). */
  reconcile: () => void;
}

const MAX_ITEMS = 2000;

export const useLibrary = create<LibraryStore>()(
  persist(
    (set, get) => ({
      items: [],
      hydrated: false,
      upsert: (item) =>
        set(({ items }) => {
          const previous = items.find((existing) => existing.id === item.id);
          if (previous?.fileUri && previous.fileUri !== item.fileUri) deleteFile(previous.fileUri);
          const rest = items.filter((existing) => existing.id !== item.id);
          return { items: [item, ...rest].slice(0, MAX_ITEMS) };
        }),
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
        set(({ items }) => ({ items: items.map((item) => ({ ...item, fileUri: undefined })) }));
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
      storage: appStorage,
      version: 1,
      partialize: ({ items }) => ({ items }),
      merge: (persisted, current) => {
        const items = (persisted as { items?: unknown })?.items;
        return { ...current, items: Array.isArray(items) ? (items.filter(isLibraryItem) as LibraryItem[]) : [] };
      },
      onRehydrateStorage: () => () => {
        useLibrary.setState({ hydrated: true });
        useLibrary.getState().reconcile();
      },
    },
  ),
);

function isLibraryItem(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Partial<LibraryItem>;
  return (
    typeof item.id === 'string' &&
    typeof item.postId === 'string' &&
    typeof item.thumbnailUrl === 'string' &&
    typeof item.savedAt === 'number' &&
    (item.type === 'video' || item.type === 'gif' || item.type === 'photo') &&
    typeof item.author === 'object' &&
    item.author !== null
  );
}

/** Bytes used by the app's own copies. */
export function libraryBytes(items: LibraryItem[]): number {
  return items.reduce((sum, item) => sum + (item.fileUri ? (item.bytes ?? 0) : 0), 0);
}
