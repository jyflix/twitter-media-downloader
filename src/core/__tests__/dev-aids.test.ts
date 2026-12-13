import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersistStorage, StorageValue } from 'zustand/middleware';

import type { SeedFiles } from '@/core/dev-aids';
import type { LibraryItem } from '@/core/library';
import { type Media, MOCK_CRASH_MARK, MOCK_FAIL_HOST, type MockImages, mediaFileName, mockPost } from '@/engine';

// The client decides whether the mock engine is on; these tests switch it per test.
const client = vi.hoisted(() => ({ mock: true, images: undefined as MockImages | undefined }));
vi.mock('@/core/client', () => ({
  get isMockEngine() {
    return client.mock;
  },
  get demoImages() {
    return client.images;
  },
}));

const aids = await import('@/core/dev-aids');
const { isMockAppCrash, librarySeedSize, seedItems, seedLibrary, throwIfMockAppCrash, throwIfMockCrash, withStorageAids } = aids;

const DEMO: MockImages = {
  thumbnails: [1, 2, 3, 4, 5, 6].map((n) => `/demo/media-${n}.jpg`),
  avatars: [1, 2, 3, 4].map((n) => `/demo/avatar-${n}.png`),
};

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const NOW = Date.UTC(2026, 11, 13, 12);

/** The 15-item media cycle of DESIGN.md 16.2: [mock post, media index, type]. */
const CYCLE = [
  ['1001', 1, 'video'],
  ['1007', 1, 'video'],
  ['1007', 2, 'video'],
  ['1007', 3, 'video'],
  ['1007', 4, 'video'],
  ['1003', 1, 'gif'],
  ['1004', 1, 'photo'],
  ['1004', 2, 'photo'],
  ['1005', 1, 'video'],
  ['1005', 2, 'gif'],
  ['1005', 3, 'photo'],
  ['1002', 1, 'video'],
  ['1002', 2, 'video'],
  ['1008', 1, 'video'],
  ['1008', 2, 'video'],
] as const;

/** A native build (the default) or the web preview, with the page's query string. */
function platform(os: 'ios' | 'android' | 'web', search = '') {
  vi.stubEnv('EXPO_OS', os);
  vi.stubGlobal('window', { location: { search } });
}

/** Seed file stand-in: every file is created, at a URI that names its position. */
const anyFile = (fileName: string, position: number) => `file:///library/${position}/${fileName}`;

const hostOf = (url: string) => new URL(url).host;

beforeEach(() => {
  client.mock = true;
  client.images = undefined;
  platform('android');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('isMockEngine', () => {
  it('is the client’s', () => {
    expect(aids.isMockEngine).toBe(true);
    client.mock = false;
    expect(aids.isMockEngine).toBe(false);
  });
});

describe('the screen crash (mock 9000)', () => {
  it('throws for a post that carries the crash mark', () => {
    expect(() => throwIfMockCrash(mockPost('9000'))).toThrow(MOCK_CRASH_MARK);
    expect(() => throwIfMockCrash({ text: `Anything ${MOCK_CRASH_MARK}` })).toThrow();
  });

  it('lets every other post render', () => {
    expect(() => throwIfMockCrash(mockPost('1001'))).not.toThrow();
    expect(() => throwIfMockCrash({ text: '' })).not.toThrow();
  });

  it('does nothing without the mock engine', () => {
    client.mock = false;
    expect(() => throwIfMockCrash(mockPost('9000'))).not.toThrow();
  });
});

describe('the app crash (?crash=app)', () => {
  it('is asked for by the crash parameter', () => {
    expect(isMockAppCrash('app')).toBe(true);
    expect(isMockAppCrash(['screen', 'app'])).toBe(true);
    expect(() => throwIfMockAppCrash('app')).toThrow('?crash=app');
  });

  it('is not asked for by anything else', () => {
    for (const crash of [undefined, '', 'App', 'screen', []]) {
      expect(isMockAppCrash(crash)).toBe(false);
      expect(() => throwIfMockAppCrash(crash)).not.toThrow();
    }
  });

  it('does nothing without the mock engine', () => {
    client.mock = false;
    expect(isMockAppCrash('app')).toBe(false);
    expect(() => throwIfMockAppCrash('app')).not.toThrow();
  });
});

describe('librarySeedSize', () => {
  it('reads EXPO_PUBLIC_SEED_LIBRARY on native', () => {
    vi.stubEnv('EXPO_PUBLIC_SEED_LIBRARY', '20');
    expect(librarySeedSize()).toBe(20);
    platform('ios', '?seed=3');
    expect(librarySeedSize()).toBe(20);
  });

  it('reads ?seed on web, and only that', () => {
    vi.stubEnv('EXPO_PUBLIC_SEED_LIBRARY', '20');
    platform('web', '?seed=3');
    expect(librarySeedSize()).toBe(3);
    platform('web', '?lang=en');
    expect(librarySeedSize()).toBe(0);
  });

  it.each([
    ['nothing', undefined, 0],
    ['0', '0', 0],
    ['a negative number', '-3', 0],
    ['a fraction', '2.5', 0],
    ['words', 'many', 0],
    ['more than the Library keeps', '5000', 2000],
    ['the most the Library keeps', '2000', 2000],
  ])('is %s → %d', (_name, value, size) => {
    vi.stubEnv('EXPO_PUBLIC_SEED_LIBRARY', value);
    expect(librarySeedSize()).toBe(size);
  });

  it('is 0 without the mock engine', () => {
    vi.stubEnv('EXPO_PUBLIC_SEED_LIBRARY', '20');
    client.mock = false;
    expect(librarySeedSize()).toBe(0);
    platform('web', '?seed=3');
    expect(librarySeedSize()).toBe(0);
  });
});

describe('seedItems (DESIGN.md 16.2)', () => {
  it('dates the newest item 5 minutes ago and the oldest 60 days ago, evenly spaced', () => {
    const items = seedItems(31, NOW, anyFile);
    const ages = items.map((item) => NOW - item.savedAt);
    expect(ages[0]).toBe(5 * MINUTE);
    expect(ages[30]).toBe(60 * DAY);
    const steps = ages.slice(1).map((age, i) => age - (ages[i] as number));
    for (const step of steps) expect(Math.abs(step - (60 * DAY - 5 * MINUTE) / 30)).toBeLessThanOrEqual(1);
    expect(seedItems(1, NOW, anyFile)[0]?.savedAt).toBe(NOW - 5 * MINUTE);
  });

  it('follows the 15-item media cycle, then repeats it', () => {
    const items = seedItems(32, NOW, anyFile);
    expect(items).toHaveLength(32);
    items.forEach((item, i) => {
      const [mockId, mediaIndex, type] = CYCLE[i % CYCLE.length] as (typeof CYCLE)[number];
      const post = mockPost(mockId);
      expect({ type: item.type, mediaIndex: item.mediaIndex, mediaCount: item.mediaCount }).toEqual({
        type,
        mediaIndex,
        mediaCount: post.media.length,
      });
      if (i === 6) return; // Item 7 belongs to the missing post, below.
      expect(item.mediaKey).toBe(`${post.id}:${mediaIndex}`);
      expect(item.postId).toBe(post.id);
      expect(item.postUrl).toBe(post.url);
      expect(item.fileName).toBe(mediaFileName(post, post.media[mediaIndex - 1] as Media));
    });
  });

  it('has no GIF in a seed of 2', () => {
    expect(seedItems(2, NOW, anyFile).map((item) => item.type)).toEqual(['video', 'video']);
  });

  it('gives every item its own id, in repeats too', () => {
    const items = seedItems(2000, NOW, anyFile);
    expect(new Set(items.map((item) => item.id)).size).toBe(2000);
  });

  it('removes the files of items 3 and 7, and makes item 7’s post missing so its re-download fails', () => {
    const file = vi.fn(anyFile);
    const items = seedItems(15, NOW, file);
    expect(items.flatMap((item, i) => (item.fileUri ? [] : [i + 1]))).toEqual([3, 7]);
    expect(file.mock.calls.map(([, position]) => position)).toEqual([1, 2, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15]);
    expect(items[0]?.fileUri).toBe(`file:///library/1/${items[0]?.fileName}`);

    const gone = items[6] as LibraryItem;
    expect(gone).toMatchObject({ postId: '4040', mediaKey: '4040:1', type: 'photo' });
    expect(gone.postUrl).toMatch(/\/status\/4040$/);
    expect(gone.fileName).toContain('4040');
    expect(hostOf(gone.sourceUrl)).toBe(MOCK_FAIL_HOST);
    expect(() => mockPost('4040')).toThrow();
    // Only item 7 is touched.
    expect(items.filter((item) => item.sourceUrl.includes(MOCK_FAIL_HOST))).toEqual([gone]);
    expect(items.filter((item) => item.postId === '4040')).toEqual([gone]);
  });

  it('saves what a download would: the fixture’s media, author and text, with a size for Storage', () => {
    const [video, ...rest] = seedItems(15, NOW, anyFile);
    const post = mockPost('1001');
    const media = post.media[0];
    if (media?.type !== 'video') throw new Error('m1001 is a video');
    expect(video).toMatchObject({
      quality: media.variants[0]?.label,
      sourceUrl: media.variants[0]?.url,
      bytes: media.variants[0]?.estimatedBytes,
      durationMs: media.durationMs,
      thumbnailUrl: media.thumbnail.medium,
      author: { name: post.author.name, handle: post.author.handle, avatarUrl: post.author.avatarUrl },
      text: post.text,
      savedToPhotos: true,
    });
    for (const item of [video, ...rest]) {
      expect(item?.bytes).toBeGreaterThan(0);
      expect(item?.quality === undefined).toBe(item?.type !== 'video');
    }
  });

  it('shows the fixtures’ thumbnails on native, and the demo images on web', () => {
    for (const item of seedItems(15, NOW, anyFile)) expect(hostOf(item.thumbnailUrl)).toBe('pbs.twimg.com');
    for (const item of seedItems(15, NOW, anyFile, DEMO)) {
      expect(DEMO.thumbnails).toContain(item.thumbnailUrl);
      expect(DEMO.avatars).toContain(item.author.avatarUrl);
    }
  });

  it('keeps the gone item’s download failing on web, where its media URL is a demo path', () => {
    const gone = seedItems(7, NOW, anyFile, DEMO)[6] as LibraryItem;
    expect(hostOf(gone.sourceUrl)).toBe(MOCK_FAIL_HOST);
  });
});

/** A Library store stand-in. */
function library(items: LibraryItem[] = []) {
  const store = {
    items,
    setState: vi.fn((partial: { items: LibraryItem[] }) => {
      store.items = partial.items;
    }),
  };
  return { getState: () => ({ items: store.items }), setState: store.setState, store };
}

/** File helpers stand-in: a library folder whose files record what was written. */
function files(options: { failOn?: string } = {}) {
  const written = new Map<string, unknown>();
  const helpers = {
    libraryDirectory: vi.fn(() => ({ uri: 'file:///docs/library/' })),
    uniqueFile: vi.fn((directory: { uri: string }, name: string) => {
      const uri = `${directory.uri}${written.has(`${directory.uri}${name}`) ? `copy-${written.size}-${name}` : name}`;
      return {
        uri,
        writeSync: (content: unknown) => {
          if (options.failOn && name.startsWith(options.failOn)) throw new Error('No space left on device');
          written.set(uri, content);
        },
      };
    }),
  };
  // Only `uri` and `writeSync` of the real File and Directory are used.
  return { helpers: helpers as unknown as SeedFiles, written, uniqueFile: helpers.uniqueFile };
}

describe('seedLibrary', () => {
  it('seeds an empty Library on native, with a 1-byte placeholder per file', () => {
    vi.stubEnv('EXPO_PUBLIC_SEED_LIBRARY', '20');
    const target = library();
    const disk = files();
    seedLibrary(target, disk.helpers, NOW);

    const { items } = target.store;
    expect(target.setState).toHaveBeenCalledTimes(1);
    expect(items).toHaveLength(20);
    expect(items.filter((item) => item.fileUri)).toHaveLength(18);
    expect(disk.uniqueFile).toHaveBeenCalledTimes(18);
    for (const item of items) {
      if (!item.fileUri) continue;
      expect(disk.uniqueFile).toHaveBeenCalledWith({ uri: 'file:///docs/library/' }, item.fileName);
      expect(disk.written.get(item.fileUri)).toEqual(new Uint8Array(1));
    }
    expect(items[0]?.savedAt).toBe(NOW - 5 * MINUTE);
  });

  it('lists an item whose placeholder could not be written as removed', () => {
    vi.stubEnv('EXPO_PUBLIC_SEED_LIBRARY', '2');
    const target = library();
    const handle = mockPost('1007').author.handle;
    seedLibrary(target, files({ failOn: handle }).helpers, NOW);
    expect(target.store.items.map((item) => item.fileUri === undefined)).toEqual([false, true]);
  });

  it('seeds the web preview with mock:// files and the demo images', () => {
    client.images = DEMO;
    platform('web', '?seed=4');
    const target = library();
    const disk = files();
    seedLibrary(target, disk.helpers, NOW);

    const { items } = target.store;
    expect(items.map((item) => item.fileUri)).toEqual([
      `mock://library/seed-1/${items[0]?.fileName}`,
      `mock://library/seed-2/${items[1]?.fileName}`,
      undefined,
      `mock://library/seed-4/${items[3]?.fileName}`,
    ]);
    for (const item of items) expect(DEMO.thumbnails).toContain(item.thumbnailUrl);
    expect(disk.uniqueFile).not.toHaveBeenCalled();
  });

  it('leaves a Library that has items as it is', () => {
    vi.stubEnv('EXPO_PUBLIC_SEED_LIBRARY', '20');
    const [first] = seedItems(1, NOW, anyFile);
    const target = library([first as LibraryItem]);
    const disk = files();
    seedLibrary(target, disk.helpers, NOW);
    expect(target.setState).not.toHaveBeenCalled();
    expect(disk.uniqueFile).not.toHaveBeenCalled();
  });

  it('does nothing without a seed size, or without the mock engine', () => {
    const target = library();
    const disk = files();
    seedLibrary(target, disk.helpers, NOW);
    vi.stubEnv('EXPO_PUBLIC_SEED_LIBRARY', '20');
    client.mock = false;
    seedLibrary(target, disk.helpers, NOW);
    expect(target.setState).not.toHaveBeenCalled();
    expect(disk.uniqueFile).not.toHaveBeenCalled();
  });

  it('never throws, since it runs while the Library loads', () => {
    vi.stubEnv('EXPO_PUBLIC_SEED_LIBRARY', '20');
    const broken = {
      getState: () => ({ items: [] }),
      setState: () => {
        throw new Error('store gone');
      },
    };
    expect(() => seedLibrary(broken, files().helpers, NOW)).not.toThrow();
    const unreadable = {
      getState: (): { items: LibraryItem[] } => {
        throw new Error('store gone');
      },
      setState: vi.fn(),
    };
    expect(() => seedLibrary(unreadable, files().helpers, NOW)).not.toThrow();
  });
});

describe('withStorageAids (web)', () => {
  type State = { count: number };
  const saved: StorageValue<State> = { state: { count: 1 }, version: 1 };

  function storage(): PersistStorage<State> {
    return { getItem: vi.fn(async () => saved), setItem: vi.fn(), removeItem: vi.fn() };
  }

  it('makes the first read of the named store fail once, so Try again works (?mockLoadFail)', async () => {
    platform('web', '?mockLoadFail=library');
    const inner = storage();
    const aided = withStorageAids(inner, 'library');
    await expect(aided.getItem('xvideo.library')).rejects.toThrow('mockLoadFail=library');
    expect(inner.getItem).not.toHaveBeenCalled();
    await expect(aided.getItem('xvideo.library')).resolves.toEqual(saved);

    const settings = storage();
    expect(withStorageAids(settings, 'settings')).toBe(settings);
  });

  it('fails the settings’ first read with ?mockLoadFail=settings', async () => {
    platform('web', '?mockLoadFail=settings');
    const aided = withStorageAids(storage(), 'settings');
    await expect(aided.getItem('xvideo.settings')).rejects.toThrow('mockLoadFail=settings');
    await expect(aided.getItem('xvideo.settings')).resolves.toEqual(saved);
  });

  it('delays the Library’s first read by ?mockHydrateMs', async () => {
    vi.useFakeTimers();
    platform('web', '?mockHydrateMs=1500');
    const aided = withStorageAids(storage(), 'library');
    let loaded = false;
    const first = Promise.resolve(aided.getItem('xvideo.library')).then((value) => {
      loaded = true;
      return value;
    });
    await vi.advanceTimersByTimeAsync(1499);
    expect(loaded).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(first).resolves.toEqual(saved);
    // Only the first read waits.
    await expect(aided.getItem('xvideo.library')).resolves.toEqual(saved);

    const settings = storage();
    expect(withStorageAids(settings, 'settings')).toBe(settings);
  });

  it('can delay and then fail the same read', async () => {
    vi.useFakeTimers();
    platform('web', '?mockHydrateMs=300&mockLoadFail=library');
    const aided = withStorageAids(storage(), 'library');
    const outcome = Promise.resolve(aided.getItem('xvideo.library')).then(
      () => 'loaded',
      () => 'failed',
    );
    await vi.advanceTimersByTimeAsync(300);
    expect(await outcome).toBe('failed');
    await expect(aided.getItem('xvideo.library')).resolves.toEqual(saved);
  });

  it('passes saves through', async () => {
    platform('web', '?mockLoadFail=library');
    const inner = storage();
    const aided = withStorageAids(inner, 'library');
    await aided.setItem('xvideo.library', saved);
    await aided.removeItem('xvideo.library');
    expect(inner.setItem).toHaveBeenCalledWith('xvideo.library', saved);
    expect(inner.removeItem).toHaveBeenCalledWith('xvideo.library');
  });

  it.each([
    ['without a parameter', 'web', '', true],
    ['with a bad delay', 'web', '?mockHydrateMs=soon', true],
    ['on native', 'android', '?mockLoadFail=library&mockHydrateMs=500', true],
    ['without the mock engine', 'web', '?mockLoadFail=library&mockHydrateMs=500', false],
  ] as const)('changes nothing %s', (_name, os, search, mock) => {
    client.mock = mock;
    platform(os, search);
    const inner = storage();
    expect(withStorageAids(inner, 'library')).toBe(inner);
    expect(withStorageAids(inner, 'settings')).toBe(inner);
  });
});
