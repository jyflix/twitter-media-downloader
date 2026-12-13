import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { LibraryItem } from '@/core/library';

// The real library store, storage and file helpers, over an in-memory file system.
vi.mock('expo-file-system', () => import('@/core/__tests__/fake-file-system'));
vi.mock('expo-file-system/legacy', () => ({ getFreeDiskStorageAsync: async () => 0 }));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));

const { Directory, disk, File, filesIn, moveContainer, Paths, readFile, resetDisk, writeFile } = await import(
  '@/core/__tests__/fake-file-system'
);

/** A cold start of the app: a fresh library store that loads whatever is on the disk. */
async function launch() {
  vi.resetModules();
  const { useLibrary } = await import('@/core/library');
  await vi.waitFor(() => expect(useLibrary.getState().hydrated).toBe(true));
  return useLibrary;
}

/** Lets pending saves run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const index = () => new File(Paths.document, 'xvideo-library.json');
const backup = () => new File(Paths.document, 'xvideo-library.corrupt.json');
const libraryFolder = () => new Directory(Paths.document, 'library');
const libraryFile = (name: string) => new File(Paths.document, 'library', name).uri;
const savedLibrary = () => JSON.parse(readFile(index().uri) ?? 'null') as { state: Record<string, unknown> & { items: LibraryItem[] } };
const savedIds = () => savedLibrary().state.items.map((item) => item.id);
const ids = (items: LibraryItem[]) => items.map((item) => item.id);

function item(id: string, fileUri?: string): LibraryItem {
  return {
    id,
    postId: '1',
    postUrl: 'https://x.com/a/status/1',
    mediaKey: id,
    mediaIndex: 1,
    mediaCount: 1,
    type: 'video',
    aspectRatio: 1,
    author: { name: 'A', handle: 'a', avatarUrl: 'https://pbs.twimg.com/a.jpg', avatarShape: 'circle' },
    text: '',
    thumbnailUrl: 'https://pbs.twimg.com/t.jpg',
    sourceUrl: 'https://video.twimg.com/v.mp4',
    fileName: `${id}.mp4`,
    fileUri,
    savedToPhotos: true,
    savedAt: 1,
  };
}

function writeLibrary(items: LibraryItem[]): string {
  const text = JSON.stringify({ state: { items }, version: 1 });
  writeFile(index().uri, text);
  return text;
}

beforeEach(() => {
  resetDisk('android');
});

describe('a library that fails to load', () => {
  it('is never saved over, so the next launch still has it', async () => {
    const original = writeLibrary([item('a'), item('b')]);
    disk().failReads.add('xvideo-library.json');
    const useLibrary = await launch();
    expect(useLibrary.getState()).toMatchObject({ hydrated: true, loadFailed: true, loadError: 'unreadable', items: [] });

    useLibrary.getState().upsert(item('c'));
    useLibrary.getState().clearHistory();
    await settle();
    expect(readFile(index().uri)).toBe(original);
    expect(disk().log.filter((entry) => entry.includes('xvideo-library'))).toEqual([]);

    disk().failReads.clear();
    expect(ids((await launch()).getState().items)).toEqual(['a', 'b']);
  });

  it('loads on Retry, keeping what was saved meanwhile, and only then checks the files', async () => {
    writeLibrary([item('a'), item('b')]);
    disk().failReads.add('xvideo-library.json');
    const useLibrary = await launch();
    const gone = libraryFile('gone.mp4');
    useLibrary.getState().upsert(item('c', gone));

    // Still unreadable: nothing changes, not even the file check.
    await useLibrary.getState().retryLoad();
    expect(useLibrary.getState()).toMatchObject({ loadFailed: true, loadError: 'unreadable', items: [{ id: 'c', fileUri: gone }] });

    disk().failReads.clear();
    await useLibrary.getState().retryLoad();
    expect(useLibrary.getState()).toMatchObject({ loadFailed: false, loadError: null });
    expect(ids(useLibrary.getState().items)).toEqual(['c', 'a', 'b']);
    expect(useLibrary.getState().items[0].fileUri).toBeUndefined();
    await vi.waitFor(() => expect(savedIds()).toEqual(['c', 'a', 'b']));
    // The reason stays in memory, like the flag.
    expect(Object.keys(savedLibrary().state)).toEqual(['items']);
  });
});

describe('a library saved by a newer version of the app', () => {
  it('is left as it is: the app opens without it and never saves over it, even after Retry', async () => {
    const newer = JSON.stringify({ state: { items: [item('a'), item('b')], albums: [] }, version: 2 });
    writeFile(index().uri, newer);
    const useLibrary = await launch();
    expect(useLibrary.getState()).toMatchObject({ hydrated: true, loadFailed: true, loadError: 'newer', libraryReset: false, items: [] });

    useLibrary.getState().upsert(item('c'));
    useLibrary.getState().clearHistory();
    await useLibrary.getState().retryLoad();
    await settle();
    expect(useLibrary.getState()).toMatchObject({ hydrated: true, loadFailed: true, loadError: 'newer', libraryReset: false });
    expect(readFile(index().uri)).toBe(newer);
    expect(disk().log.filter((entry) => entry.includes('xvideo-library'))).toEqual([]);
  });
});

describe('a library saved by an older version of the app', () => {
  it('keeps its valid items, and is saved again at the current version', async () => {
    writeFile(index().uri, JSON.stringify({ state: { items: [item('a'), { id: 'b' }, item('c')] }, version: 0 }));
    const useLibrary = await launch();
    expect(useLibrary.getState()).toMatchObject({ hydrated: true, loadFailed: false, loadError: null, libraryReset: false });
    expect(ids(useLibrary.getState().items)).toEqual(['a', 'c']);
    await vi.waitFor(() =>
      expect(JSON.parse(readFile(index().uri) ?? 'null')).toEqual({ state: { items: [item('a'), item('c')] }, version: 1 }),
    );
  });
});

describe('a library whose load fails after it was read', () => {
  it('is not saved over either (a migration step that throws)', async () => {
    const useLibrary = await launch();
    // The launch saves the empty library first; the older data must land after that save.
    await vi.waitFor(() => expect(savedIds()).toEqual([]));
    const older = JSON.stringify({ state: { items: [item('a')] }, version: 0 });
    writeFile(index().uri, older);
    useLibrary.persist.setOptions({
      migrate: () => {
        throw new Error('unknown shape');
      },
    });
    await useLibrary.getState().retryLoad();
    expect(useLibrary.getState()).toMatchObject({ hydrated: true, loadFailed: true, loadError: 'unreadable' });

    useLibrary.getState().upsert(item('c'));
    await settle();
    expect(readFile(index().uri)).toBe(older);
  });
});

describe('an unreadable library', () => {
  it('is set aside and the library starts over, saving normally', async () => {
    const corrupt = '{"state":{"items":[{"id":"a","postId":"1"';
    writeFile(backup().uri, 'an older backup');
    writeFile(index().uri, corrupt);
    const useLibrary = await launch();
    expect(useLibrary.getState()).toMatchObject({ hydrated: true, loadFailed: false, loadError: null, libraryReset: true, items: [] });
    expect(readFile(backup().uri)).toBe(corrupt);

    useLibrary.getState().upsert(item('c'));
    await vi.waitFor(() => expect(savedIds()).toEqual(['c']));
    // The flags stay in memory.
    expect(Object.keys(savedLibrary().state)).toEqual(['items']);

    useLibrary.getState().dismissReset();
    expect(useLibrary.getState().libraryReset).toBe(false);
    expect((await launch()).getState()).toMatchObject({ libraryReset: false, loadFailed: false, items: [{ id: 'c' }] });
  });
});

describe('kept copies', () => {
  it('follow the app container when iOS moves it', async () => {
    resetDisk('ios');
    let useLibrary = await launch();
    const plain = libraryFile('a.mp4');
    const spaced = libraryFile('my clip #2.mp4');
    writeFile(plain, 'video a');
    writeFile(spaced, 'video b');
    useLibrary.getState().upsert(item('a', plain));
    useLibrary.getState().upsert(item('b', spaced));
    useLibrary.getState().upsert(item('c', libraryFile('deleted-meanwhile.mp4')));
    await vi.waitFor(() => expect(savedIds()).toEqual(['c', 'b', 'a']));

    // An app update: same files, new container path.
    moveContainer('file:///var/mobile/Containers/Data/Application/9F8E7D6C-NEW');
    useLibrary = await launch();
    const [missing, b, a] = useLibrary.getState().items;
    expect(a.fileUri).toBe(libraryFile('a.mp4'));
    expect(b.fileUri).toBe(libraryFile('my clip #2.mp4'));
    expect(readFile(a.fileUri as string)).toBe('video a');
    expect(readFile(b.fileUri as string)).toBe('video b');
    // Files that are really gone are still dropped.
    expect(missing.fileUri).toBeUndefined();
    await vi.waitFor(() => expect(savedLibrary().state.items.map((entry) => entry.fileUri)).toEqual([undefined, b.fileUri, a.fileUri]));
  });

  it('are deleted with the oldest entries when the library is full', async () => {
    const useLibrary = await launch();
    const oldest = libraryFile('oldest.mp4');
    const newest = libraryFile('newest.mp4');
    writeFile(oldest, 'x');
    writeFile(newest, 'x');
    const items = Array.from({ length: 2000 }, (_, i) => item(`item-${i}`, i === 0 ? newest : i === 1999 ? oldest : undefined));
    useLibrary.setState({ items });

    useLibrary.getState().upsert(item('fresh'));
    const kept = useLibrary.getState().items;
    expect(kept).toHaveLength(2000);
    expect(kept[0].id).toBe('fresh');
    expect(ids(kept)).not.toContain('item-1999');
    expect(readFile(oldest)).toBeUndefined();
    expect(readFile(newest)).toBe('x');
  });

  it('all go with Clear library files, even ones no entry points to', async () => {
    const useLibrary = await launch();
    const kept = libraryFile('kept.mp4');
    writeFile(kept, 'x');
    writeFile(libraryFile('stray.mp4'), 'x');
    useLibrary.getState().upsert(item('a', kept));

    useLibrary.getState().clearFiles();
    expect(filesIn(libraryFolder())).toEqual([]);
    expect(useLibrary.getState().items).toEqual([item('a')]);
  });
});

describe('the seeded Library of mock builds (DESIGN.md 16.2)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  /** A mock build with `EXPO_PUBLIC_SEED_LIBRARY=<size>`. */
  const seedBuild = (size: string) => {
    vi.stubEnv('EXPO_PUBLIC_ENGINE', 'mock');
    vi.stubEnv('EXPO_PUBLIC_SEED_LIBRARY', size);
  };

  it('fills an empty Library, with 1-byte placeholder files the file check keeps, and saves it', async () => {
    seedBuild('20');
    const useLibrary = await launch();
    const { items } = useLibrary.getState();
    expect(items).toHaveLength(20);
    // Items 3 and 7 have no file; every other one has its own placeholder in the library folder.
    expect(items.flatMap((entry, i) => (entry.fileUri ? [] : [i + 1]))).toEqual([3, 7]);
    const placeholders = items.flatMap((entry) => (entry.fileUri ? [entry.fileUri] : []));
    expect(new Set(placeholders).size).toBe(18);
    expect(filesIn(libraryFolder()).sort()).toEqual([...placeholders].sort());
    for (const uri of placeholders) expect(new File(uri).size).toBe(1);
    await vi.waitFor(() => expect(savedIds()).toEqual(ids(items)));

    // The next launch loads it as saved: nothing is dropped, and nothing is seeded again.
    expect((await launch()).getState().items).toEqual(items);
    expect(filesIn(libraryFolder())).toHaveLength(18);
  });

  it('leaves a Library that has items as it is', async () => {
    seedBuild('20');
    writeLibrary([item('a'), item('b')]);
    const useLibrary = await launch();
    expect(ids(useLibrary.getState().items)).toEqual(['a', 'b']);
    expect(filesIn(libraryFolder())).toEqual([]);
  });

  it('waits for a Library that failed to load, and seeds it once it loads empty', async () => {
    seedBuild('5');
    writeLibrary([]);
    disk().failReads.add('xvideo-library.json');
    const useLibrary = await launch();
    expect(useLibrary.getState()).toMatchObject({ loadFailed: true, items: [] });
    expect(filesIn(libraryFolder())).toEqual([]);

    disk().failReads.clear();
    await useLibrary.getState().retryLoad();
    expect(useLibrary.getState()).toMatchObject({ loadFailed: false, loadError: null });
    expect(useLibrary.getState().items).toHaveLength(5);
  });

  it('needs the mock engine', async () => {
    vi.stubEnv('EXPO_PUBLIC_ENGINE', undefined);
    vi.stubEnv('EXPO_PUBLIC_SEED_LIBRARY', '20');
    const useLibrary = await launch();
    expect(useLibrary.getState().items).toEqual([]);
    expect(filesIn(libraryFolder())).toEqual([]);
  });
});
