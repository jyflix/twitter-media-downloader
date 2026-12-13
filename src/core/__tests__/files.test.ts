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

  it('clear every library file on request, leaving downloads alone', () => {
    writeFile(files.tempDownloadUri('job-a-1', 'partial.mp4'), 'x');
    writeFile(new File(Paths.document, 'library', 'kept.mp4').uri, 'x');
    writeFile(new File(Paths.document, 'library', 'stray.mp4').uri, 'x');
    files.clearLibraryFiles();
    expect(filesIn(new Directory(Paths.document, 'library'))).toEqual([]);
    expect(filesIn(new Directory(Paths.cache, 'downloads'))).toHaveLength(1);
  });
});

describe('download folders (9.7)', () => {
  it.each(['android', 'ios'] as const)('are listed, found from a file and deleted one at a time (%s)', (os) => {
    platform = os;
    resetDisk(os);
    const partial = files.tempDownloadUri('job-a-1', 'my clip #2.mp4');
    writeFile(partial, 'x');
    files.tempDownloadUri('job-b-2', 'clip.mp4');
    expect(files.tempFolders().sort()).toEqual(['job-a-1', 'job-b-2']);
    expect(files.tempFolderOf(partial)).toBe('job-a-1');
    expect(files.tempFolderOf(new File(Paths.document, 'library', 'clip.mp4').uri)).toBeUndefined();
    expect(files.tempFolderOf(undefined)).toBeUndefined();

    files.deleteTempFolder('job-a-1');
    files.deleteTempFolder('job-gone-1');
    expect(readFile(partial)).toBeUndefined();
    expect(files.tempFolders()).toEqual(['job-b-2']);
  });

  it('are none before the first download', () => {
    expect(files.tempFolders()).toEqual([]);
  });

  it('name files again from a record, without creating anything', () => {
    const uri = files.tempFileUri('job-c-1', 'clip.mp4');
    expect(uri).toBe(new File(Paths.cache, 'downloads', 'job-c-1', 'clip.mp4').uri);
    expect(uri).toBe(files.tempDownloadUri('job-c-1', 'clip.mp4'));
    files.deleteTempFolder('job-c-1');
    expect(files.tempFileUri('job-c-1', 'clip.mp4')).toBe(uri);
    expect(new Directory(Paths.cache, 'downloads', 'job-c-1').exists).toBe(false);
    expect(files.libraryFileUri('my clip #2.mp4')).toBe(new File(Paths.document, 'library', 'my clip #2.mp4').uri);
  });
});

describe('transfer records (9.7)', () => {
  const records = () => new File(Paths.document, 'transfers.json').uri;
  const temp = () => new File(Paths.document, 'transfers.json.tmp').uri;

  it('are written to a temporary file that then replaces them', () => {
    expect(files.readTransferRecords()).toBeUndefined();
    files.writeTransferRecords('one');
    files.writeTransferRecords('two');
    expect(files.readTransferRecords()).toBe('two');
    expect(readFile(temp())).toBeUndefined();
    expect(disk().log).toEqual([
      'write transfers.json.tmp',
      'move transfers.json.tmp -> transfers.json',
      'write transfers.json.tmp',
      'delete transfers.json',
      'move transfers.json.tmp -> transfers.json',
    ]);
  });

  it('stay whole when a write fails', () => {
    files.writeTransferRecords('one');
    disk().failWrites.add('transfers.json.tmp');
    expect(() => files.writeTransferRecords('two')).toThrow();
    expect(files.readTransferRecords()).toBe('one');
    disk().failWrites.clear();
    files.writeTransferRecords('three');
    expect(files.readTransferRecords()).toBe('three');
  });

  it('are recovered from the temporary file when a save stopped between its steps', () => {
    files.writeTransferRecords('one');
    disk().files.delete(records());
    writeFile(temp(), 'two');
    expect(files.readTransferRecords()).toBe('two');
    expect(readFile(temp())).toBeUndefined();
  });

  it('replace the old ones where a move will not overwrite', () => {
    files.writeTransferRecords('one');
    disk().refuseOverwrite = true;
    files.writeTransferRecords('two');
    expect(files.readTransferRecords()).toBe('two');
    expect(readFile(temp())).toBeUndefined();
  });

  it('read as none when the file cannot be read', () => {
    files.writeTransferRecords('one');
    disk().failReads.add('transfers.json');
    expect(files.readTransferRecords()).toBeUndefined();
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

  it('keep job records in memory, and no download folders', () => {
    expect(web.tempFolderOf(web.tempDownloadUri('job-a-1', 'clip.mp4'))).toBe('job-a-1');
    expect(web.tempFolderOf(web.libraryFileUri('clip.mp4'))).toBeUndefined();
    expect(web.tempFileUri('job-a-1', 'clip.mp4')).toBe(web.tempDownloadUri('job-a-1', 'clip.mp4'));
    expect(web.tempFolders()).toEqual([]);
    expect(web.readTransferRecords()).toBeUndefined();
    web.writeTransferRecords('one');
    expect(web.readTransferRecords()).toBe('one');
  });
});
