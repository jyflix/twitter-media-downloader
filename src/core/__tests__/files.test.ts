import { beforeEach, describe, expect, it, vi } from 'vitest';

let platform: 'ios' | 'android' = 'android';
const clearCookies = vi.fn();
vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return platform;
    },
  },
  Networking: { clearCookies: (done: () => void) => clearCookies(done) },
}));
const getFreeDiskStorageAsync = vi.fn<() => Promise<number>>();
vi.mock('expo-file-system/legacy', () => ({ getFreeDiskStorageAsync: () => getFreeDiskStorageAsync() }));
vi.mock('expo-file-system', () => import('@/core/__tests__/fake-file-system'));

const { Directory, disk, File, filesIn, Paths, readFile, resetDisk, writeFile } = await import('@/core/__tests__/fake-file-system');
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

describe('downloads', () => {
  it('download into a folder of their own in the caches, under the file name', () => {
    const first = files.tempDownloadUri('job-a-1', 'clip.mp4');
    const second = files.tempDownloadUri('job-b-2', 'clip.mp4');
    expect(first).not.toBe(second);
    expect(first).toBe(new File(Paths.cache, 'downloads', 'job-a-1', 'clip.mp4').uri);
    expect(new File(first).parentDirectory.exists).toBe(true);
    expect(files.isTempFile(first)).toBe(true);
    expect(files.isTempFile(new File(Paths.document, 'clip.mp4').uri)).toBe(false);
  });
});

describe('what earlier versions kept in documents', () => {
  it('goes at launch: the Library, copies and index alike, and the job records, leaving downloads alone', () => {
    const library = new Directory(Paths.document, 'library');
    writeFile(new File(library, 'kept.mp4').uri, 'x');
    writeFile(new File(library, 'kept (2).mp4').uri, 'x');
    const names = ['xvideo-library.json', 'xvideo-library.json.tmp', 'xvideo-library.corrupt.json', 'transfers.json', 'transfers.json.tmp'];
    for (const name of names) writeFile(new File(Paths.document, name).uri, '{}');
    const download = files.tempDownloadUri('job-a-1', 'clip.mp4');
    writeFile(download, 'x');

    files.removeLegacyFiles();
    expect(filesIn(library)).toEqual([]);
    expect(library.exists).toBe(false);
    for (const name of names) expect(readFile(new File(Paths.document, name).uri)).toBeUndefined();
    expect(readFile(download)).toBe('x');
  });

  it('is nothing to remove on a fresh install', () => {
    expect(() => files.removeLegacyFiles()).not.toThrow();
  });
});

describe('cookies', () => {
  it('go on iOS, which keeps them for files and pictures; Android keeps none', () => {
    files.deleteCookies();
    expect(clearCookies).not.toHaveBeenCalled();
    platform = 'ios';
    files.deleteCookies();
    expect(clearCookies).toHaveBeenCalledTimes(1);
    clearCookies.mockImplementationOnce(() => {
      throw new Error('Networking could not be found');
    });
    expect(() => files.deleteCookies()).not.toThrow();
  });
});

describe('download folders (9.7)', () => {
  it.each(['android', 'ios'] as const)('are found from a file and deleted one at a time (%s)', (os) => {
    platform = os;
    resetDisk(os);
    const partial = files.tempDownloadUri('job-a-1', 'my clip #2.mp4');
    writeFile(partial, 'x');
    const other = files.tempDownloadUri('job-b-2', 'clip.mp4');
    writeFile(other, 'x');
    expect(files.tempFolderOf(partial)).toBe('job-a-1');
    expect(files.tempFolderOf(new File(Paths.document, 'clip.mp4').uri)).toBeUndefined();
    expect(files.tempFolderOf(undefined)).toBeUndefined();

    files.deleteTempFolder('job-a-1');
    files.deleteTempFolder('job-gone-1');
    expect(readFile(partial)).toBeUndefined();
    expect(new Directory(Paths.cache, 'downloads', 'job-a-1').exists).toBe(false);
    expect(readFile(other)).toBe('x');
  });

  it.each(['android', 'ios'] as const)("are cleared at launch, but for this run's (%s)", (os) => {
    platform = os;
    resetDisk(os);
    const left = files.tempDownloadUri('job-1-1', 'clip.mp4');
    writeFile(left, 'x');
    files.tempDownloadUri('job-2-1', 'empty.mp4');
    const loose = new File(Paths.cache, 'downloads', 'stray.tmp').uri;
    writeFile(loose, 'x');
    const current = files.tempDownloadUri('job-9-1', 'clip.mp4');
    writeFile(current, 'x');
    const elsewhere = new File(Paths.cache, 'other.bin').uri;
    writeFile(elsewhere, 'x');

    files.clearTempDownloads(new Set(['job-9-1']));
    expect(readFile(left)).toBeUndefined();
    expect(readFile(loose)).toBeUndefined();
    expect(new Directory(Paths.cache, 'downloads', 'job-1-1').exists).toBe(false);
    expect(new Directory(Paths.cache, 'downloads', 'job-2-1').exists).toBe(false);
    expect(readFile(current)).toBe('x');
    expect(readFile(elsewhere)).toBe('x');
  });

  it('are nothing to clear before the first download', () => {
    expect(() => files.clearTempDownloads(new Set())).not.toThrow();
    expect(new Directory(Paths.cache, 'downloads').exists).toBe(false);
  });
});

describe('web preview stand-ins', () => {
  it('have plenty of room and keep the same flow: one temporary file per attempt, gone once deleted', async () => {
    expect(await web.availableBytes()).toBeGreaterThan(GB);
    const first = web.tempDownloadUri('job-a-1', 'clip.mp4');
    expect(web.tempDownloadUri('job-b-2', 'clip.mp4')).not.toBe(first);
    expect(web.fileExists(first)).toBe(true);
    web.deleteFile(first);
    expect(web.fileExists(first)).toBe(false);
    expect(() => web.removeLegacyFiles()).not.toThrow();
  });

  it('find the folder of a file, and have no download folders to clear', () => {
    expect(web.tempFolderOf(web.tempDownloadUri('job-a-1', 'clip.mp4'))).toBe('job-a-1');
    expect(web.tempFolderOf('mock://elsewhere/clip.mp4')).toBeUndefined();
    const kept = web.tempDownloadUri('job-c-1', 'clip.mp4');
    expect(() => web.clearTempDownloads(new Set())).not.toThrow();
    expect(web.fileExists(kept)).toBe(true);
  });
});
