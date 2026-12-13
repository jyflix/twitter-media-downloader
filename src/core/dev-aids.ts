/**
 * Dev aids for screenshots and QA (DESIGN.md 16.2). Each one does nothing unless the mock engine is on
 * (`EXPO_PUBLIC_ENGINE=mock` builds, and the web preview), so a release build never acts on them.
 *
 * - A seeded Library: `EXPO_PUBLIC_SEED_LIBRARY=<n>` (native) or `?seed=<n>` (web), see `seedLibrary`.
 * - Crashes on demand: `throwIfMockCrash` (mock 9000) and `isMockAppCrash` (`?crash=app`).
 * - Web storage that loads slowly or fails once: `?mockHydrateMs=<ms>`, `?mockLoadFail=library|settings`.
 *
 * Loads no native module (the file helpers are passed in), so the stores that use it stay testable in Node.
 */
import type { PersistStorage } from 'zustand/middleware';

import { type Media, MOCK_CRASH_MARK, MOCK_FAIL_HOST, type MockImages, mediaFileName, mockPost, type Post, postUrl } from '@/engine';

import { demoImages, isMockEngine } from './client';
import type * as Files from './files';
import type { LibraryItem } from './library';

export { isMockEngine };

const isWeb = () => process.env.EXPO_OS === 'web';

/** A query parameter of the web page (`?seed=3`); null on native. */
function webParam(name: string): string | null {
  if (!isWeb() || typeof window === 'undefined') return null;
  try {
    return new URLSearchParams(window.location.search).get(name);
  } catch {
    return null;
  }
}

// Crashes

/**
 * Called by PostCard while it renders: throws for a post whose text carries `#xvideo-mock-crash` (mock 9000), which
 * shows the screen-level crash screen.
 */
export function throwIfMockCrash(post: Pick<Post, 'text'>): void {
  if (isMockEngine && post.text.includes(MOCK_CRASH_MARK)) throw new Error(`Mock crash: the post carries ${MOCK_CRASH_MARK}`);
}

/**
 * Whether the root layout should render a child that throws, for the app-level crash screen: the route's `crash`
 * search parameter is `app` (`xvideo:///?crash=app`, web `/?crash=app`).
 */
export function isMockAppCrash(crash: string | string[] | undefined): boolean {
  if (!isMockEngine) return false;
  return Array.isArray(crash) ? crash.includes('app') : crash === 'app';
}

/** For that child: throws when `crash` asks for the app-level crash screen. */
export function throwIfMockAppCrash(crash: string | string[] | undefined): void {
  if (isMockAppCrash(crash)) throw new Error('Mock crash: ?crash=app');
}

// Web storage

export type AidedStore = 'library' | 'settings';

/**
 * `storage` with the web storage aids for `store`: `?mockHydrateMs=<ms>` delays the Library's first read, and
 * `?mockLoadFail=<store>` makes the store's first read fail, so it opens with `loadFailed` and `loadError:
 * 'unreadable'` (8.9). The next read, from Try again, works. `storage` itself when no aid applies.
 */
export function withStorageAids<S>(storage: PersistStorage<S>, store: AidedStore): PersistStorage<S> {
  if (!isMockEngine || !isWeb()) return storage;
  const delayMs = store === 'library' ? Number(webParam('mockHydrateMs')) : 0;
  let delayNext = Number.isFinite(delayMs) && delayMs > 0;
  let failNext = webParam('mockLoadFail') === store;
  if (!delayNext && !failNext) return storage;
  return {
    getItem: async (name) => {
      if (delayNext) {
        delayNext = false;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
      if (failNext) {
        failNext = false;
        throw new Error(`Mock load failure: ?mockLoadFail=${store}`);
      }
      return storage.getItem(name);
    },
    setItem: (name, value) => storage.setItem(name, value),
    removeItem: (name) => storage.removeItem(name),
  };
}

// Seeded Library

/** As many items as the Library keeps. */
const MAX_SEED = 2000;
const MINUTE = 60_000;
const NEWEST_AGE = 5 * MINUTE;
const OLDEST_AGE = 60 * 24 * 60 * MINUTE;

/** The media cycle of 16.2, 15 items: [mock post, media index]. */
const SEED_CYCLE: readonly (readonly [string, number])[] = [
  ['1001', 1],
  ['1007', 1],
  ['1007', 2],
  ['1007', 3],
  ['1007', 4],
  ['1003', 1],
  ['1004', 1],
  ['1004', 2],
  ['1005', 1],
  ['1005', 2],
  ['1005', 3],
  ['1002', 1],
  ['1002', 2],
  ['1008', 1],
  ['1008', 2],
];

/** Items whose file was removed (1-based). Item 7's post is gone too, so its re-download fails (LB-13). */
const REMOVED = new Set([3, 7]);
const GONE = 7;
const GONE_POST_ID = '4040';

/** How many items to seed: `EXPO_PUBLIC_SEED_LIBRARY` (native) or `?seed=` (web). 0 unless the mock engine is on. */
export function librarySeedSize(): number {
  if (!isMockEngine) return 0;
  const raw = isWeb() ? webParam('seed') : process.env.EXPO_PUBLIC_SEED_LIBRARY;
  const size = Number(raw ?? '');
  return Number.isInteger(size) && size > 0 ? Math.min(size, MAX_SEED) : 0;
}

/**
 * A size for media whose fixture has none (GIFs and photos carry no byte count), so Storage totals look real:
 * about 0.25 bytes per pixel for a photo, 8 for a GIF's short MP4.
 */
function estimatedSize(media: Media): number | undefined {
  if (media.type === 'video') return media.variants[0]?.estimatedBytes;
  if (media.type === 'gif' && media.variant.estimatedBytes) return media.variant.estimatedBytes;
  const pixels = (media.width ?? 0) * (media.height ?? 0);
  if (pixels === 0) return undefined;
  return Math.round(pixels * (media.type === 'photo' ? 0.25 : 8));
}

/** `url` on `MOCK_FAIL_HOST`, which never resolves (a web demo image's path included). */
function onFailHost(url: string): string {
  return url.startsWith('/')
    ? `https://${MOCK_FAIL_HOST}${url}`
    : url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]+/i, `https://${MOCK_FAIL_HOST}`);
}

/** Creates the file for seeded item `position` (1-based) and returns its URI, or undefined when there is none. */
export type SeedFile = (fileName: string, position: number) => string | undefined;

/**
 * The seeded items of 16.2, newest first: item 1 is 5 minutes old and item `size` 60 days old, evenly spaced; the
 * media follow the 15-item cycle; items 3 and 7 have no file, and item 7 belongs to the missing post 4040.
 */
export function seedItems(size: number, now: number, file: SeedFile, images?: MockImages): LibraryItem[] {
  const posts = new Map<string, Post>();
  const postFor = (id: string): Post => {
    const post = posts.get(id) ?? mockPost(id, images);
    posts.set(id, post);
    return post;
  };
  const step = size > 1 ? (OLDEST_AGE - NEWEST_AGE) / (size - 1) : 0;
  const items: LibraryItem[] = [];
  for (let i = 0; i < size; i++) {
    const position = i + 1;
    const [mockId, mediaIndex] = SEED_CYCLE[i % SEED_CYCLE.length] as readonly [string, number];
    const repeat = Math.floor(i / SEED_CYCLE.length);
    const seen = postFor(mockId);
    const gone = position === GONE;
    const post: Post = gone ? { ...seen, id: GONE_POST_ID, url: postUrl(GONE_POST_ID, seen.author.handle), mediaSource: undefined } : seen;
    const media = post.media[mediaIndex - 1];
    if (!media) continue;
    const source = post.mediaSource;
    const author = source?.author ?? post.author;
    const variant = media.type === 'video' ? media.variants[0] : media.type === 'gif' ? media.variant : undefined;
    const quality = media.type === 'video' ? variant?.label : undefined;
    const fileName = mediaFileName(post, media);
    const sourceUrl = media.type === 'photo' ? media.url : (variant?.url ?? '');
    const mediaKey = gone ? `${GONE_POST_ID}:${media.index}` : media.key;
    items.push({
      id: `${mediaKey}:${quality ?? media.type}${repeat > 0 ? `:${repeat + 1}` : ''}`,
      postId: source?.id ?? post.id,
      postUrl: source?.url ?? post.url,
      mediaKey,
      mediaIndex: media.index,
      mediaCount: post.media.length,
      type: media.type,
      quality,
      width: variant?.width ?? media.width,
      height: variant?.height ?? media.height,
      aspectRatio: media.aspectRatio,
      durationMs: media.type === 'video' ? media.durationMs : undefined,
      bytes: estimatedSize(media),
      author: {
        name: author.name,
        handle: author.handle,
        avatarUrl: author.avatarUrl,
        avatarShape: author.avatarShape,
        verified: author.verified,
      },
      text: post.text.slice(0, 500),
      quotedFrom: source ? post.author.handle : undefined,
      thumbnailUrl: media.thumbnail.medium,
      sourceUrl: gone ? onFailHost(sourceUrl) : sourceUrl,
      fileName,
      fileUri: REMOVED.has(position) ? undefined : file(fileName, position),
      savedToPhotos: true,
      savedAt: Math.round(now - NEWEST_AGE - i * step),
    });
  }
  return items;
}

/** The file helpers of src/core/files.ts the seed uses on native, passed in by the Library store. */
export type SeedFiles = Pick<typeof Files, 'libraryDirectory' | 'uniqueFile'>;

interface SeedableLibrary {
  getState(): { items: LibraryItem[] };
  setState(partial: { items: LibraryItem[] }): void;
}

/**
 * Seeds an empty Library after hydration (16.2). On native, each item with a file gets a 1-byte placeholder in the
 * library folder, because `reconcile()` drops references to missing files; it can't play (PL-06). On web, files
 * are `mock://` URIs the web file stand-in treats as present, and thumbnails are the demo images.
 * Never throws: it runs in the store's hydration callback, where an error would count as a failed load.
 */
export function seedLibrary(library: SeedableLibrary, files: SeedFiles, now: number = Date.now()): void {
  try {
    const size = librarySeedSize();
    if (size === 0 || library.getState().items.length > 0) return;
    const web = isWeb();
    const file: SeedFile = (fileName, position) => {
      if (web) return `mock://library/seed-${position}/${fileName}`;
      try {
        const placeholder = files.uniqueFile(files.libraryDirectory(), fileName);
        placeholder.writeSync(new Uint8Array(1));
        return placeholder.uri;
      } catch {
        return undefined; // Without its placeholder the item is listed as removed, which the Library handles.
      }
    };
    library.setState({ items: seedItems(size, now, file, web ? demoImages : undefined) });
  } catch {
    // A seed that fails leaves the Library as it loaded.
  }
}
