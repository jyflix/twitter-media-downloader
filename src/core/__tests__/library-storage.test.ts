import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { StorageValue } from 'zustand/middleware';

vi.mock('expo-file-system', () => import('@/core/__tests__/fake-file-system'));
// localStorage, as the web preview's AsyncStorage.
const webStorage = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => webStorage.get(key) ?? null,
    setItem: async (key: string, value: string) => void webStorage.set(key, value),
    removeItem: async (key: string) => void webStorage.delete(key),
  },
}));

const { disk, File, Paths, readFile, resetDisk, writeFile } = await import('@/core/__tests__/fake-file-system');
const { createLibraryStorage } = await import('@/core/library-storage');
const web = await import('@/core/library-storage.web');

type Library = { items: Array<{ id: string }> };

const KEY = 'xvideo.library';
const index = () => new File(Paths.document, 'xvideo-library.json');
const temp = () => new File(Paths.document, 'xvideo-library.json.tmp');
const backup = () => new File(Paths.document, 'xvideo-library.corrupt.json');
const saved = (...ids: string[]): StorageValue<Library> => ({ state: { items: ids.map((id) => ({ id })) }, version: 1 });
const onDisk = (file: { uri: string }) => JSON.parse(readFile(file.uri) ?? 'null');
const storage = (onReset = vi.fn()) => createLibraryStorage<Library>(onReset);

beforeEach(() => {
  resetDisk('android');
  webStorage.clear();
});

describe('library index storage', () => {
  it('keeps the library in a JSON file in the documents folder', async () => {
    expect(await storage().getItem(KEY)).toBeNull();
    await storage().setItem(KEY, saved('a', 'b'));
    expect(onDisk(index())).toEqual(saved('a', 'b'));
    expect(await storage().getItem(KEY)).toEqual(saved('a', 'b'));
  });

  it('saves to a temporary file first, which then replaces the index', async () => {
    writeFile(index().uri, JSON.stringify(saved('a')));
    await storage().setItem(KEY, saved('a', 'b'));
    expect(disk().log).toEqual([
      'write xvideo-library.json.tmp',
      'delete xvideo-library.json',
      'move xvideo-library.json.tmp -> xvideo-library.json',
    ]);
    expect(temp().exists).toBe(false);
  });

  it('deletes the old index itself where a move refuses to overwrite it', async () => {
    writeFile(index().uri, JSON.stringify(saved('a')));
    disk().refuseOverwrite = true;
    await storage().setItem(KEY, saved('a', 'b'));
    expect(onDisk(index())).toEqual(saved('a', 'b'));
    expect(temp().exists).toBe(false);
  });

  it('reads the temporary file when a save was interrupted after the old index was deleted', async () => {
    writeFile(temp().uri, JSON.stringify(saved('a', 'b')));
    expect(await storage().getItem(KEY)).toEqual(saved('a', 'b'));
    // Put in place, so the next save can't overwrite the only good copy halfway.
    expect(onDisk(index())).toEqual(saved('a', 'b'));
    expect(temp().exists).toBe(false);
  });

  it('puts an interrupted save in place before saving again, so a failed write never loses the only copy', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // A replace deleted the old index, then its move failed: the temporary file is the only complete copy.
    writeFile(temp().uri, JSON.stringify(saved('a', 'b')));
    disk().failWrites.add('xvideo-library.json.tmp'); // the disk is full
    await storage().setItem(KEY, saved('a', 'b', 'c'));
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();

    disk().failWrites.clear();
    const onReset = vi.fn();
    expect(await storage(onReset).getItem(KEY)).toEqual(saved('a', 'b'));
    expect(onReset).not.toHaveBeenCalled();
  });

  it('ignores a temporary file cut short while the index is still there', async () => {
    writeFile(index().uri, JSON.stringify(saved('a')));
    writeFile(temp().uri, '{"state":{"items":[{"id":"a"},{"i');
    expect(await storage().getItem(KEY)).toEqual(saved('a'));
  });

  it('keeps the previous index when a save fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    writeFile(index().uri, JSON.stringify(saved('a')));
    disk().failWrites.add('xvideo-library.json.tmp');
    await storage().setItem(KEY, saved('b'));
    expect(onDisk(index())).toEqual(saved('a'));
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('passes read errors on, leaving the file alone', async () => {
    writeFile(index().uri, JSON.stringify(saved('a')));
    disk().failReads.add('xvideo-library.json');
    await expect(storage().getItem(KEY)).rejects.toThrow('I/O error');
    expect(onDisk(index())).toEqual(saved('a'));
  });
});

describe('unreadable library index', () => {
  const corrupt = '{"state":{"items":[{"id":"a"},{"id":"b"';

  it('is backed up, replacing an older backup, and reported before the library starts over', async () => {
    writeFile(backup().uri, 'an older backup');
    writeFile(index().uri, corrupt);
    const onReset = vi.fn();
    expect(await storage(onReset).getItem(KEY)).toBeNull();
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(readFile(backup().uri)).toBe(corrupt);
  });

  it('is backed up over an older backup where copies refuse to overwrite', async () => {
    writeFile(backup().uri, 'an older backup');
    writeFile(index().uri, corrupt);
    disk().refuseOverwrite = true;
    expect(await storage().getItem(KEY)).toBeNull();
    expect(readFile(backup().uri)).toBe(corrupt);
  });

  it('fails the read, leaving the data alone, when it cannot be backed up', async () => {
    writeFile(index().uri, corrupt);
    disk().failWrites.add('xvideo-library.corrupt.json');
    const onReset = vi.fn();
    await expect(storage(onReset).getItem(KEY)).rejects.toThrow('No space left');
    expect(onReset).not.toHaveBeenCalled();
    expect(readFile(index().uri)).toBe(corrupt);
  });
});

describe('library index storage on the web preview', () => {
  it('stays in AsyncStorage, keeping unreadable data under a second key before starting over', async () => {
    const storage = web.createLibraryStorage<Library>(vi.fn());
    await storage.setItem(KEY, saved('a'));
    expect(JSON.parse(webStorage.get(KEY) ?? 'null')).toEqual(saved('a'));
    expect(await storage.getItem(KEY)).toEqual(saved('a'));

    webStorage.set(KEY, '{"state":{"items":[{"id":"a"');
    const onReset = vi.fn();
    expect(await web.createLibraryStorage<Library>(onReset).getItem(KEY)).toBeNull();
    expect(webStorage.get(`${KEY}.corrupt`)).toBe('{"state":{"items":[{"id":"a"');
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
