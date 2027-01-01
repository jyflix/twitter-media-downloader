/**
 * The History (src/core/history.ts): what it keeps of a save, in which order, what it forgets, and that the storage always
 * holds what the list shows.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DownloadJob } from '@/core/downloads';
import type { SavedItem } from '@/core/history';
import type { Post } from '@/engine/types';
import { gif, job, photo, post, video } from '@/features/transfers/__tests__/fixtures';

type Downloads = { jobs: Record<string, DownloadJob>; batches: Record<string, { post: Post }> };

const mocks = vi.hoisted(() => ({
  platform: { OS: 'android' },
  stored: new Map<string, string>(),
  getItem: vi.fn<(key: string) => Promise<string | null>>(),
  setItem: vi.fn<(key: string, value: string) => Promise<void>>(),
  removeItem: vi.fn<(key: string) => Promise<void>>(),
  downloads: { state: { jobs: {}, batches: {} } as unknown, listeners: [] as ((state: unknown, before: unknown) => void)[] },
}));

vi.mock('react-native', () => ({ Platform: mocks.platform }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: mocks.getItem, setItem: mocks.setItem, removeItem: mocks.removeItem },
}));
vi.mock('@/core/downloads', () => ({
  useDownloads: {
    getState: () => mocks.downloads.state,
    subscribe: (listener: (state: unknown, before: unknown) => void) => mocks.downloads.listeners.push(listener),
  },
}));

const KEY = 'xvideo.history';
const NOON = new Date(2026, 11, 31, 12).getTime();
const DAY = 86_400_000;
/** The first moment of the day after. */
const MIDNIGHT = new Date(2027, 0, 1).getTime();

/** The module, fresh, as after a start of the app. */
async function launch() {
  vi.resetModules();
  mocks.downloads.state = { jobs: {}, batches: {} };
  mocks.downloads.listeners = [];
  const history = await import('@/core/history');
  history.startHistory();
  return history;
}

/** Changes the downloads store, as saves do. */
function downloads(change: (state: Downloads) => Downloads): void {
  const before = mocks.downloads.state as Downloads;
  mocks.downloads.state = change(before);
  for (const listener of mocks.downloads.listeners) listener(mocks.downloads.state, before);
}

/** Photos (Gallery) has the file of `target`, a job of `source`. */
function save(target: DownloadJob, source: Post): void {
  const batches = { [target.batchId]: { post: source } };
  downloads((state) => ({
    jobs: { ...state.jobs, [target.id]: { ...target, status: 'saving' } },
    batches: { ...state.batches, ...batches },
  }));
  const saved = { ...target, status: 'saving' as const, savedToPhotos: true, savedAt: target.savedAt ?? target.createdAt + 5000 };
  downloads((state) => ({ ...state, jobs: { ...state.jobs, [target.id]: saved } }));
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const stored = (): SavedItem[] => JSON.parse(mocks.stored.get(KEY) ?? '[]');
const ids = (items: readonly SavedItem[]) => items.map(({ id }) => id);

const entry = (id: string, savedAt: number, fields: Partial<SavedItem> = {}): SavedItem => ({
  id,
  savedAt,
  url: 'https://x.com/nasa/status/100',
  name: 'NASA',
  handle: 'nasa',
  type: 'video',
  index: 1,
  total: 1,
  ...fields,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.platform.OS = 'android';
  mocks.stored.clear();
  mocks.getItem.mockImplementation(async (key) => mocks.stored.get(key) ?? null);
  mocks.setItem.mockImplementation(async (key, value) => void mocks.stored.set(key, value));
  mocks.removeItem.mockImplementation(async (key) => void mocks.stored.delete(key));
});

describe('a save', () => {
  it('enters the moment Photos has it, with what its row needs, and is there again after a restart', async () => {
    const { useHistory } = await launch();
    const source = { ...post([video(1)]), text: '  Liftoff!  ' };
    const thumbnail = { small: 'https://pbs.twimg.com/small.jpg', medium: 'https://pbs.twimg.com/medium.jpg', large: '' };
    save(job({ ...video(1), thumbnail }, { createdAt: NOON, totalBytes: 24_000_000, assetId: 'content://media/7' }), source);
    const expected: SavedItem = {
      id: '100:1',
      savedAt: NOON,
      url: 'https://x.com/nasa/status/100',
      name: 'NASA',
      handle: 'nasa',
      text: 'Liftoff!',
      type: 'video',
      index: 1,
      total: 1,
      durationMs: 87_000,
      thumbnail: 'https://pbs.twimg.com/small.jpg',
      bytes: 24_000_000,
      assetId: 'content://media/7',
      fileName: 'file-1',
    };
    expect(useHistory.getState().items).toEqual([expected]);
    await settle();
    expect(stored()).toEqual([expected]);

    const restarted = await launch();
    await settle();
    expect(restarted.useHistory.getState()).toEqual({ items: [expected], loaded: true });
  });

  it('counts once: neither what runs nor what failed or was canceled, nor the same save again', async () => {
    const { useHistory } = await launch();
    const source = post([video(1)]);
    downloads(() => ({ jobs: { a: job(video(1), { id: 'a', status: 'downloading' }) }, batches: { 'batch-1': { post: source } } }));
    downloads((state) => ({ ...state, jobs: { a: job(video(1), { id: 'a', status: 'failed' }) } }));
    downloads((state) => ({ ...state, jobs: { a: job(video(1), { id: 'a', status: 'cancelled' }) } }));
    expect(useHistory.getState().items).toEqual([]);

    save(job(video(1), { id: 'b', createdAt: NOON }), source);
    const { items } = useHistory.getState();
    downloads((state) => ({ ...state, jobs: { ...state.jobs, b: { ...state.jobs.b, status: 'done' } } }));
    expect(useHistory.getState().items).toBe(items);
    expect(items).toHaveLength(1);
  });

  it('leaves out what isn’t known, and on an iPhone the photo’s id, which the app could do nothing with', async () => {
    mocks.platform.OS = 'ios';
    const { useHistory } = await launch();
    save(job(gif(1), { createdAt: NOON, assetId: 'ED7AC36B/L0/001' }), { ...post([gif(1)]), text: '' });
    expect(Object.keys(useHistory.getState().items[0])).toEqual(['id', 'savedAt', 'url', 'name', 'handle', 'type', 'index', 'total']);
  });

  it('notes that a post is sensitive, and cuts a very long text', async () => {
    const { MAX_TEXT, useHistory } = await launch();
    save(job(photo(1), { createdAt: NOON }), { ...post([photo(1)]), sensitive: true, text: `${'word '.repeat(1000)}end` });
    const [item] = useHistory.getState().items;
    expect(item).toMatchObject({ sensitive: true, type: 'photo' });
    expect(item?.text).toMatch(/^(?:word ){199}word…$/);
    expect(item?.text?.length).toBeLessThanOrEqual(MAX_TEXT);
  });

  it('never cuts an emoji in half', async () => {
    const { MAX_TEXT, useHistory } = await launch();
    for (const before of [MAX_TEXT - 3, MAX_TEXT - 2, MAX_TEXT - 1]) {
      const text = `${'a'.repeat(before)}🎈${'b'.repeat(20)}`;
      save(job(photo(1), { id: `${before}`, createdAt: NOON + before }), { ...post([photo(1)]), text });
      const kept = useHistory.getState().items[0]?.text ?? '';
      expect(kept).toBe(before === MAX_TEXT - 3 ? `${'a'.repeat(before)}🎈…` : `${'a'.repeat(Math.min(before, MAX_TEXT - 1))}…`);
      expect(kept.length).toBeLessThanOrEqual(MAX_TEXT);
    }
  });

  it('lists the newest save first and the items of one save in the post’s order, whichever ends first', async () => {
    const { useHistory } = await launch();
    const source = post([photo(1), photo(2), photo(3)]);
    for (const index of [2, 3, 1]) save(job(photo(index), { createdAt: NOON }), source);
    const other = { ...video(1), key: '200:1' };
    save(job(other, { id: 'other', batchId: 'batch-2', createdAt: NOON + 1000 }), post([other]));
    expect(ids(useHistory.getState().items)).toEqual(['200:1', '100:1', '100:2', '100:3']);
  });

  it('moves an item up when it’s saved again, instead of listing it twice', async () => {
    const { useHistory } = await launch();
    const source = post([photo(1), photo(2)]);
    for (const index of [1, 2]) save(job(photo(index), { createdAt: NOON }), source);
    save(job(photo(2), { id: 'again', batchId: 'batch-2', createdAt: NOON + DAY }), source);
    expect(useHistory.getState().items.map(({ id, savedAt }) => [id, savedAt])).toEqual([
      ['100:2', NOON + DAY],
      ['100:1', NOON],
    ]);
  });

  it('counts for the day it was saved when a Retry comes a day later', async () => {
    const { useHistory } = await launch();
    save(job(video(1), { createdAt: NOON, savedAt: NOON + DAY }), post([video(1)]));
    const [item] = useHistory.getState().items;
    expect(item?.savedAt).toBeGreaterThanOrEqual(MIDNIGHT);
    expect(item?.savedAt).toBeLessThanOrEqual(MIDNIGHT + 1000);
  });

  it('keeps the order of the taps for posts that only got saved later, from one day or several, and below what was tapped then', async () => {
    const { useHistory } = await launch();
    const taps = [NOON - DAY, NOON - 2000, NOON - 1000, NOON, MIDNIGHT + 60_000];
    for (const at of [3, 0, 4, 2, 1]) {
      const id = `${500 + ((at * 2) % 5)}`;
      const source = { ...post([photo(1)]), url: `https://x.com/nasa/status/${id}` };
      const done = job({ ...photo(1), key: `${at}` }, { id, batchId: id, createdAt: taps[at], savedAt: NOON + DAY + at });
      save(done, source);
    }
    expect(ids(useHistory.getState().items)).toEqual(['4', '3', '2', '1', '0']);
  });

  it('keeps the post’s order when its items end at different times of a later day, and one post after the other', async () => {
    const { useHistory } = await launch();
    const photos = post([photo(1), photo(2), photo(3)]);
    const other = { ...post([photo(1), photo(2)]), url: 'https://x.com/zoo/status/200' };
    const late = (index: number, minutes: number) => ({ ...photo(index), key: `200:${index}`, minutes });
    save(job(photo(1), { id: 'a1', createdAt: NOON, savedAt: NOON + 1000 }), photos);
    save(job(photo(3), { id: 'a3', createdAt: NOON, savedAt: NOON + DAY }), photos);
    save(job(late(2, 1), { id: 'b2', batchId: 'batch-2', createdAt: NOON, savedAt: NOON + DAY + 60_000 }), other);
    save(job(photo(2), { id: 'a2', createdAt: NOON, savedAt: NOON + DAY + 120_000 }), photos);
    save(job(late(1, 3), { id: 'b1', batchId: 'batch-2', createdAt: NOON, savedAt: NOON + DAY + 180_000 }), other);
    expect(ids(useHistory.getState().items)).toEqual(['100:2', '100:3', '200:1', '200:2', '100:1']);
  });

  it('keeps the last 200', async () => {
    const { MAX_ITEMS } = await import('@/core/history');
    mocks.stored.set(KEY, JSON.stringify(Array.from({ length: MAX_ITEMS }, (_, n) => entry(`old:${n}`, NOON - n))));
    const { useHistory } = await launch();
    await settle();
    save(job(video(1), { createdAt: NOON + 1 }), post([video(1)]));
    const { items } = useHistory.getState();
    expect(items).toHaveLength(MAX_ITEMS);
    expect(items[0]?.id).toBe('100:1');
    expect(items.at(-1)?.id).toBe(`old:${MAX_ITEMS - 2}`);
  });
});

describe('the storage', () => {
  it('never loses what was there when something is saved before it was read', async () => {
    mocks.stored.set(KEY, JSON.stringify([entry('old:1', NOON - DAY)]));
    let answer = () => {};
    mocks.getItem.mockImplementationOnce((key) => {
      const found = mocks.stored.get(key) ?? null;
      return new Promise((resolve) => {
        answer = () => resolve(found);
      });
    });
    const { useHistory } = await launch();
    save(job(video(1), { createdAt: NOON }), post([video(1)]));
    await settle();
    expect(useHistory.getState().loaded).toBe(false);
    expect(mocks.setItem).not.toHaveBeenCalled();
    answer();
    await settle();
    expect(ids(useHistory.getState().items)).toEqual(['100:1', 'old:1']);
    expect(ids(stored())).toEqual(['100:1', 'old:1']);
  });

  it('ends up with the last of several quick changes', async () => {
    const { removeFromHistory } = await launch();
    await settle();
    const source = post([photo(1), photo(2), photo(3)]);
    for (const index of [1, 2, 3]) save(job(photo(index), { createdAt: NOON }), source);
    removeFromHistory(new Set(['100:2']));
    await settle();
    expect(ids(stored())).toEqual(['100:1', '100:3']);
  });

  it.each([
    ['nothing', undefined],
    ['broken text', '[{"id":'],
    ['something else', '{"id":"100:1"}'],
  ])('starts an empty History from %s', async (_, value) => {
    if (value) mocks.stored.set(KEY, value);
    const { useHistory } = await launch();
    await settle();
    expect(useHistory.getState()).toEqual({ items: [], loaded: true });
  });

  it('drops entries that a row couldn’t show, and keeps the others', async () => {
    const good = entry('100:1', NOON);
    const bad = [
      null,
      7,
      'x',
      {},
      { ...good, type: 'audio' },
      { ...good, url: undefined },
      { ...good, savedAt: 'today' },
      { ...good, total: null },
    ];
    mocks.stored.set(KEY, JSON.stringify([...bad, good]));
    const { useHistory } = await launch();
    await settle();
    expect(useHistory.getState().items).toEqual([good]);
  });

  it('asks again for a list that it was refused before it writes one, or that would be lost', async () => {
    mocks.stored.set(KEY, JSON.stringify([entry('1:1', 3), entry('2:1', 2)]));
    mocks.getItem.mockRejectedValueOnce(new Error('Could not allocate CursorWindow'));
    const { useHistory } = await launch();
    await settle();
    expect(useHistory.getState()).toEqual({ items: [], loaded: true });
    save(job(video(1), { createdAt: NOON }), post([video(1)]));
    await settle();
    expect(ids(stored())).toEqual(['100:1', '1:1', '2:1']);
    expect(ids(useHistory.getState().items)).toEqual(['100:1', '1:1', '2:1']);
  });

  it('can be waited for too long: the app goes on, and the list joins in when it comes', async () => {
    mocks.stored.set(KEY, JSON.stringify([entry('1:1', 3)]));
    let answer = () => {};
    mocks.getItem.mockImplementationOnce((key) => new Promise((resolve) => (answer = () => resolve(mocks.stored.get(key) ?? null))));
    const { giveUpHistory, useHistory } = await launch();
    giveUpHistory();
    expect(useHistory.getState()).toEqual({ items: [], loaded: true });
    answer();
    await settle();
    expect(ids(useHistory.getState().items)).toEqual(['1:1']);
  });

  it('still lets the app start, and lists what is saved, when it fails', async () => {
    mocks.getItem.mockRejectedValue(new Error('database is locked (code 5 SQLITE_BUSY)'));
    mocks.setItem.mockRejectedValue(new Error('database or disk is full (code 13 SQLITE_FULL)'));
    const { useHistory } = await launch();
    await settle();
    expect(useHistory.getState().loaded).toBe(true);
    save(job(video(1), { createdAt: NOON }), post([video(1)]));
    await settle();
    expect(ids(useHistory.getState().items)).toEqual(['100:1']);
  });

  it('is read once, however often it is started', async () => {
    const { startHistory } = await launch();
    startHistory();
    await settle();
    expect(mocks.getItem).toHaveBeenCalledTimes(1);
    expect(mocks.downloads.listeners).toHaveLength(1);
  });
});

describe('removing', () => {
  const items = [entry('a', NOON), entry('b', NOON - 1), entry('c', NOON - 2)];

  it('deletes from the storage at once, and leaves no empty list behind', async () => {
    mocks.stored.set(KEY, JSON.stringify(items));
    const { removeFromHistory, useHistory } = await launch();
    await settle();
    removeFromHistory(new Set(['b']));
    expect(ids(useHistory.getState().items)).toEqual(['a', 'c']);
    await settle();
    expect(ids(stored())).toEqual(['a', 'c']);
    removeFromHistory(new Set(['a', 'c']));
    await settle();
    expect(mocks.stored.has(KEY)).toBe(false);
  });

  it('is undone with every item in its place', async () => {
    mocks.stored.set(KEY, JSON.stringify(items));
    const { removeFromHistory, restoreToHistory, useHistory } = await launch();
    await settle();
    removeFromHistory(new Set(['a', 'b', 'c']));
    restoreToHistory([items[1]]);
    restoreToHistory([items[2], items[0]]);
    expect(useHistory.getState().items).toEqual(items);
    await settle();
    expect(stored()).toEqual(items);
  });

  it('is undone without bringing back the old entry of an item saved again meanwhile', async () => {
    const { removeFromHistory, restoreToHistory, useHistory } = await launch();
    save(job(video(1), { createdAt: NOON }), post([video(1)]));
    const [old] = useHistory.getState().items;
    removeFromHistory(new Set(['100:1']));
    save(job(video(1), { id: 'again', batchId: 'batch-2', createdAt: NOON + 1000 }), post([video(1)]));
    restoreToHistory([old]);
    expect(useHistory.getState().items.map(({ savedAt }) => savedAt)).toEqual([NOON + 1000]);
  });

  it('changes and writes nothing when there is nothing to remove', async () => {
    mocks.stored.set(KEY, JSON.stringify(items));
    const { removeFromHistory, useHistory } = await launch();
    await settle();
    const before = useHistory.getState().items;
    removeFromHistory(new Set(['z']));
    await settle();
    expect(useHistory.getState().items).toBe(before);
    expect(mocks.setItem).not.toHaveBeenCalled();
  });
});
