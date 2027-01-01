/**
 * The History (docs/DESIGN.md 7.1): what was saved, so that the Save screen still lists it once the app was closed.
 *
 * It holds a few facts about each item, never its file: who posted it, the post's link and text, the address of its
 * picture on X, its type and size. They are kept on this phone alone (./persist.ts), and left out of its backups.
 *
 * - An item enters on top, the moment Photos (Gallery) has it. Saved again it moves up: there's one entry per item.
 * - The last MAX_ITEMS stay. Older ones fall out.
 * - What the user removes is deleted from the storage at once, not only when Undo is no longer offered: closed a second
 *   later, the app has forgotten it. Undo writes it back.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { create } from 'zustand';

import type { MediaType, Post } from '@/engine/types';

import { type DownloadJob, useDownloads } from './downloads';
import { STORAGE_KEYS } from './persist';

export interface SavedItem {
  /** The media's key: which item of which post it is. */
  readonly id: string;
  /** When Save was tapped (epoch ms): the same for all items of one save. */
  readonly savedAt: number;
  /** The post: its link, its author and its text, cut after MAX_TEXT characters. */
  readonly url: string;
  readonly name: string;
  readonly handle: string;
  readonly text?: string;
  /** X marks the post as sensitive: the History blurs its picture. */
  readonly sensitive?: true;
  readonly type: MediaType;
  /** 1-based position in the post, and how many items the post has. */
  readonly index: number;
  readonly total: number;
  readonly durationMs?: number;
  /** Its picture on X's media servers. */
  readonly thumbnail?: string;
  /** The size of the file, when known. */
  readonly bytes?: number;
  /** Android: the file in the Gallery, and the name it was saved with, for Share. */
  readonly assetId?: string;
  readonly fileName?: string;
}

export interface HistoryState {
  /** The newest save first, and the items of one save in the post's order. */
  readonly items: readonly SavedItem[];
  /** The storage has answered, or the app stopped waiting for it. */
  readonly loaded: boolean;
}

/** So the list stays well under a megabyte: on Android, AsyncStorage can't read back an entry of more than 2 MB. */
export const MAX_ITEMS = 200;
export const MAX_TEXT = 1000;

export const useHistory = create<HistoryState>()(() => ({ items: [], loaded: false }));

let loading: Promise<void> | undefined;
/** The storage refused to be read, so what it holds isn't known. */
let unread = false;
let writing: Promise<void> = Promise.resolve();

/** Call once, as the app loads: reads the storage, and from then on notes every item that gets saved. */
export function startHistory(): void {
  if (loading) return;
  loading = load();
  useDownloads.subscribe((state, before) => {
    if (state.jobs === before.jobs) return;
    for (const job of Object.values(state.jobs)) {
      if (job === before.jobs[job.id] || !job.savedToPhotos || before.jobs[job.id]?.savedToPhotos) continue;
      const post = state.batches[job.batchId]?.post;
      if (post) change((items) => ordered([savedItem(job, post), ...items]));
    }
  });
}

/** The storage takes too long: the app goes on without the History, which joins in whenever it comes. */
export function giveUpHistory(): void {
  useHistory.setState({ loaded: true });
}

/** Takes items out, for good unless `restoreToHistory()` brings them back. */
export function removeFromHistory(ids: ReadonlySet<string>): void {
  change((items) => items.filter((item) => !ids.has(item.id)));
}

/** Undo: puts removed items back in their places. One that was saved again meanwhile keeps its new entry. */
export function restoreToHistory(removed: readonly SavedItem[]): void {
  change((items) => ordered([...items, ...removed]));
}

/** What the History keeps of a saved job. */
export function savedItem(job: DownloadJob, post: Post): SavedItem {
  const { media } = job;
  const text = post.text.trim();
  const bytes = job.totalBytes ?? job.bytesWritten;
  const thumbnail = media.thumbnail.small || media.thumbnail.medium || media.thumbnail.large;
  return {
    id: media.key,
    savedAt: saveTime(job),
    url: post.url,
    name: post.author.name,
    handle: post.author.handle,
    ...(text ? { text: cut(text) } : {}),
    ...(post.sensitive ? { sensitive: true as const } : {}),
    type: media.type,
    index: media.index,
    total: post.media.length,
    ...(media.type === 'video' && media.durationMs !== undefined ? { durationMs: media.durationMs } : {}),
    ...(thumbnail ? { thumbnail } : {}),
    ...(bytes > 0 ? { bytes } : {}),
    // On iOS the app may only add to Photos, so there it could do nothing with it.
    ...(Platform.OS === 'android' && job.assetId ? { assetId: job.assetId, fileName: job.fileName } : {}),
  };
}

/** The text of a post, at most MAX_TEXT characters of it. An emoji counts as two, and isn't cut in half. */
function cut(text: string): string {
  if (text.length <= MAX_TEXT) return text;
  const start = text.slice(0, MAX_TEXT - 1).replace(/[\uD800-\uDBFF]$/, '');
  return `${start.trimEnd()}…`;
}

/**
 * When Save was tapped. What only got saved on a later day, by Retry or in a night, counts for that day: for its first
 * second, in the order of the taps. The items of one save all have the same time, so they keep the post's order.
 */
function saveTime({ createdAt, savedAt = createdAt }: DownloadJob): number {
  const day = new Date(savedAt).setHours(0, 0, 0, 0);
  // Each day that a tap lies back takes 86 ms off that second.
  return createdAt >= day ? createdAt : Math.max(day, day + 1000 - (day - createdAt) / 1e6);
}

/** Newest save first, post by post, in the post's order. Of two entries for one item the newer stays, and at most MAX_ITEMS. */
function ordered(items: readonly SavedItem[]): SavedItem[] {
  const newest = new Map<string, SavedItem>();
  for (const item of [...items].sort((a, b) => b.savedAt - a.savedAt || a.url.localeCompare(b.url) || a.index - b.index)) {
    if (!newest.has(item.id)) newest.set(item.id, item);
  }
  return [...newest.values()].slice(0, MAX_ITEMS);
}

function change(next: (items: readonly SavedItem[]) => readonly SavedItem[]): void {
  const { items } = useHistory.getState();
  const changed = next(items);
  if (changed.length === items.length && changed.every((item, index) => item === items[index])) return;
  useHistory.setState({ items: changed });
  // One after the other, and never over a list that hasn't been read yet.
  writing = writing.then(() => loading).then(write);
}

async function write(): Promise<void> {
  // It may hold a list that couldn't be read, which this would replace. So it's asked once more.
  if (unread) await load();
  unread = false;
  const { items } = useHistory.getState();
  try {
    if (items.length > 0) await AsyncStorage.setItem(STORAGE_KEYS.history, JSON.stringify(items));
    else await AsyncStorage.removeItem(STORAGE_KEYS.history);
  } catch {
    // The next change tries again. Until then the list is right for as long as the app runs.
  }
}

async function load(): Promise<void> {
  let stored: SavedItem[] = [];
  let text: string | null = null;
  try {
    text = await AsyncStorage.getItem(STORAGE_KEYS.history);
  } catch {
    unread = true;
  }
  try {
    const parsed: unknown = JSON.parse(text ?? '[]');
    if (Array.isArray(parsed)) stored = parsed.filter(isSavedItem);
  } catch {
    // Broken, so it starts anew.
  }
  // Something may have been saved while it was read.
  useHistory.setState(({ items }) => ({ items: ordered([...items, ...stored]), loaded: true }));
}

const TYPES: ReadonlySet<unknown> = new Set<MediaType>(['video', 'gif', 'photo']);

/** Whether a stored entry has what a row can't do without. */
function isSavedItem(value: unknown): value is SavedItem {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Partial<Record<keyof SavedItem, unknown>>;
  return (
    [item.id, item.url, item.name, item.handle].every((field) => typeof field === 'string') &&
    [item.savedAt, item.index, item.total].every((field) => Number.isFinite(field)) &&
    TYPES.has(item.type)
  );
}
