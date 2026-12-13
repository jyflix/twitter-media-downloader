import { beforeEach, describe, expect, it, vi } from 'vitest';

let platform: 'ios' | 'android' = 'android';
vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return platform;
    },
  },
}));
const getFreeDiskStorageAsync = vi.fn<() => Promise<number>>();
vi.mock('expo-file-system/legacy', () => ({ getFreeDiskStorageAsync: () => getFreeDiskStorageAsync() }));
vi.mock('expo-file-system', () => import('@/core/__tests__/fake-file-system'));

const { Directory, disk, File, filesIn, moveContainer, Paths, readFile, resetDisk, writeFile } = await import(
  '@/core/__tests__/fake-file-system'
);
const files = await import('@/core/files');
const web = await import('@/core/files.web');

const GB = 1024 ** 3;

beforeEach(() => {
  platform = 'android';
  resetDisk('android');
  getFreeDiskStorageAsync.mockReset();
});

describe('availableBytes', () => {
  it('asks the legacy API on iOS, which counts the space iOS frees for a save', async () => {
    platform = 'ios';
    resetDisk('ios');
    disk().freeSpace = 0.1 * GB; // systemFreeSize, without purgeable space
    getFreeDiskStorageAsync.mockResolvedValue(12 * GB); // volumeAvailableCapacityForImportantUsage
    expect(await files.availableBytes()).toBe(12 * GB);
    expect(getFreeDiskStorageAsync).toHaveBeenCalledTimes(1);
  });

  it('reads Paths.availableDiskSpace on Android', async () => {
    disk().freeSpace = 5 * GB;
    expect(await files.availableBytes()).toBe(5 * GB);
    expect(getFreeDiskStorageAsync).not.toHaveBeenCalled();
  });

  it('is unknown when the platform has no answer', async () => {
    platform = 'ios';
    getFreeDiskStorageAsync.mockRejectedValueOnce(new Error('unavailable'));
    expect(await files.availableBytes()).toBeUndefined();
    getFreeDiskStorageAsync.mockResolvedValueOnce(Number.NaN);
    expect(await files.availableBytes()).toBeUndefined();
    platform = 'android';
    disk().freeSpace = 0;
    expect(await files.availableBytes()).toBeUndefined();
  });
});

describe('downloads and library copies', () => {
  it('download into a folder of their own in the caches, under the file name', () => {
    const first = files.tempDownloadUri('job-a-1', 'clip.mp4');
    const second = files.tempDownloadUri('job-b-2', 'clip.mp4');
    expect(first).not.toBe(second);
    expect(first).toBe(new File(Paths.cache, 'downloads', 'job-a-1', 'clip.mp4').uri);
    expect(new File(first).parentDirectory.exists).toBe(true);
    expect(files.isTempFile(first)).toBe(true);
    expect(files.isTempFile(new File(Paths.document, 'library', 'clip.mp4').uri)).toBe(false);
  });

  it('move into the library under a free name, so equal names never collide', () => {
    const first = files.tempDownloadUri('job-a-1', 'clip.mp4');
    const second = files.tempDownloadUri('job-b-2', 'clip.mp4');
    writeFile(first, 'high');
    writeFile(second, 'low');
    const moved = [files.moveToLibrary(first, 'clip.mp4'), files.moveToLibrary(second, 'clip.mp4')];
    expect(moved).toEqual([new File(Paths.document, 'library', 'clip.mp4').uri, new File(Paths.document, 'library', 'clip (2).mp4').uri]);
    expect(moved.map(readFile)).toEqual(['high', 'low']);
    expect([first, second].map(readFile)).toEqual([undefined, undefined]);
  });

  it('are cleared: temporary downloads at startup, every library file on request', () => {
    writeFile(files.tempDownloadUri('job-a-1', 'partial.mp4'), 'x');
    writeFile(new File(Paths.document, 'library', 'kept.mp4').uri, 'x');
    writeFile(new File(Paths.document, 'library', 'stray.mp4').uri, 'x');
    files.clearTempDownloads();
    expect(filesIn(new Directory(Paths.cache, 'downloads'))).toEqual([]);
    expect(filesIn(new Directory(Paths.document, 'library'))).toHaveLength(2);
    files.clearLibraryFiles();
    expect(filesIn(new Directory(Paths.document, 'library'))).toEqual([]);
  });
});

describe('rebaseLibraryUris', () => {
  it('points saved file URIs at the library folder as it is now, by file name', () => {
    platform = 'ios';
    resetDisk('ios');
    const before = [
      { id: 'a', fileUri: new File(Paths.document, 'library', 'a.mp4').uri },
      { id: 'b', fileUri: new File(Paths.document, 'library', 'my clip #2.mp4').uri },
      { id: 'c', fileUri: 'mock://library/3/c.mp4' },
      { id: 'd' },
    ];
    moveContainer('file:///var/mobile/Containers/Data/Application/9F8E7D6C-NEW');
    expect(files.rebaseLibraryUris(before)).toEqual([
      { id: 'a', fileUri: 'file:///var/mobile/Containers/Data/Application/9F8E7D6C-NEW/Documents/library/a.mp4' },
      { id: 'b', fileUri: 'file:///var/mobile/Containers/Data/Application/9F8E7D6C-NEW/Documents/library/my%20clip%20%232.mp4' },
      { id: 'c', fileUri: 'mock://library/3/c.mp4' },
      { id: 'd' },
    ]);
  });

  it('leaves lists without file URIs as they are', () => {
    const items = [{ id: 'c', fileUri: 'mock://library/3/c.mp4' }, { id: 'd' }];
    expect(files.rebaseLibraryUris(items)).toBe(items);
  });
});

describe('web preview stand-ins', () => {
  it('have plenty of room and keep the same flow: one temporary file per attempt, then the library', async () => {
    expect(await web.availableBytes()).toBeGreaterThan(GB);
    const first = web.tempDownloadUri('job-a-1', 'clip.mp4');
    expect(web.tempDownloadUri('job-b-2', 'clip.mp4')).not.toBe(first);

    const kept = web.moveToLibrary(first, 'clip.mp4');
    expect([web.fileExists(first), web.fileExists(kept)]).toEqual([false, true]);
    const items = [{ fileUri: kept }];
    expect(web.rebaseLibraryUris(items)).toBe(items);
    web.clearLibraryFiles();
    expect(web.fileExists(kept)).toBe(false);
  });
});
