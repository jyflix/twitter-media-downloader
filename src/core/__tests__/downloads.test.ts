import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DownloadJob } from '@/core/downloads';
import { createMockClient, EngineError, type Post } from '@/engine';

// --- Native module stand-ins -------------------------------------------------------------------

const storage = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => void storage.set(key, value),
    removeItem: async (key: string) => void storage.delete(key),
  },
}));

// The library index lives in a file on native; here, in memory.
const libraryIndex = new Map<string, string>();
vi.mock('@/core/library-storage', async () => {
  const { jsonStorage } = await import('@/core/persist');
  return {
    createLibraryStorage: () =>
      jsonStorage({
        getItem: async (key) => libraryIndex.get(key) ?? null,
        setItem: async (key, value) => void libraryIndex.set(key, value),
        removeItem: async (key) => void libraryIndex.delete(key),
      }),
  };
});

// The app's own files (files.ts, for real) on an in-memory Android file system.
vi.mock('expo-file-system', () => import('@/core/__tests__/fake-file-system'));
vi.mock('expo-file-system/legacy', () => ({ getFreeDiskStorageAsync: async () => Number.NaN }));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));

// Most tests script the download; the rest run the real downloader over the fake native download tasks.
const downloadFile = vi.fn();
vi.mock('@/core/downloader', () => ({ downloadFile: (request: unknown) => downloadFile(request) }));

const saveToPhotos = vi.fn();
vi.mock('@/core/saver', () => ({ saveToPhotos: (uri: string) => saveToPhotos(uri) }));

let offline = false;
const checkOffline = vi.fn<() => Promise<boolean>>();
vi.mock('@/core/network', () => ({
  checkOffline: () => checkOffline(),
  onReconnect: () => () => undefined,
}));

const fs = await import('@/core/__tests__/fake-file-system');
const realDownloader = await vi.importActual<typeof import('@/core/downloader')>('@/core/downloader');
const { useDownloads, batchJobs, batchProgress, batchState, jobProgress, jobEta } = await import('@/core/downloads');
const { useLibrary } = await import('@/core/library');
const { useSettings } = await import('@/core/settings');

// --- Helpers ----------------------------------------------------------------------------------

const client = createMockClient({ latencyMs: 0 });
let video: Post;
let photos: Post;
let mixed: Post;

interface FakeRequest {
  url: string;
  destination: string;
  signal: AbortSignal;
  onProgress: (progress: { bytesWritten: number; totalBytes?: number }) => void;
}

/** A scripted download that writes `bytes` bytes to its destination. */
function succeedingDownload(bytes = 1000) {
  return async ({ destination, onProgress }: FakeRequest) => {
    onProgress({ bytesWritten: bytes / 2, totalBytes: bytes });
    onProgress({ bytesWritten: bytes, totalBytes: bytes });
    fs.writeFile(destination, 'x'.repeat(bytes));
    return { uri: destination, bytes };
  };
}

const libraryFolder = () => new fs.Directory(fs.Paths.document, 'library');
const downloadsFolder = () => new fs.Directory(fs.Paths.cache, 'downloads');
const isIn = (folder: { uri: string }, uri: string | undefined) => !!uri && uri.startsWith(folder.uri.replace(/\/?$/, '/'));
const exists = (uri: string | undefined) => !!uri && fs.readFile(uri) !== undefined;

/** The native download task of a job's `attempt`th run (1 = the first), once it has started. */
async function taskFor(job: DownloadJob, attempt = 1) {
  const tasks = () => fs.disk().downloads.filter((task) => task.url === job.url);
  await vi.waitFor(() => expect(tasks().length).toBeGreaterThanOrEqual(attempt));
  return tasks()[attempt - 1];
}

/** Lets every pending continuation run. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function settle(batchId: string | undefined) {
  if (!batchId) throw new Error('no batch');
  await vi.waitFor(() => {
    const jobs = batchJobs(batchId);
    expect(jobs.length).toBeGreaterThan(0);
    expect(batchState(jobs)).not.toBe('active');
  });
  return batchJobs(batchId);
}

beforeEach(async () => {
  video ??= await client.getPost('1001');
  photos ??= await client.getPost('1004');
  mixed ??= await client.getPost('1005');
  fs.resetDisk('android');
  offline = false;
  checkOffline.mockReset().mockImplementation(async () => offline);
  downloadFile.mockReset().mockImplementation(succeedingDownload());
  saveToPhotos.mockReset().mockResolvedValue(undefined);
  useSettings.setState({ saveToPhotos: true, keepInLibrary: true });
  useLibrary.setState({ items: [] });
  useDownloads.setState({ jobs: {}, batches: {}, order: [] });
});

afterEach(() => {
  // Jobs left running by a failed test would hold the download slots in the next ones.
  for (const jobId of Object.keys(useDownloads.getState().jobs)) useDownloads.getState().cancel(jobId);
});

// --- Tests ------------------------------------------------------------------------------------

describe('download manager', () => {
  it('downloads into the library, saves to Photos and records the item', async () => {
    const media = video.media[0];
    const jobs = await settle(useDownloads.getState().start(video, [{ media }], 'input'));

    expect(jobs).toHaveLength(1);
    const [job] = jobs;
    expect(job.status).toBe('done');
    expect(job.savedToPhotos).toBe(true);
    expect(isIn(libraryFolder(), job.fileUri)).toBe(true);
    // Downloaded into the caches first, then moved.
    expect(isIn(downloadsFolder(), downloadFile.mock.calls[0][0].destination)).toBe(true);
    expect(saveToPhotos).toHaveBeenCalledWith(job.fileUri);

    const [item] = useLibrary.getState().items;
    expect(item.fileUri).toBe(job.fileUri);
    expect(item.savedToPhotos).toBe(true);
    expect(item.bytes).toBe(1000);
    expect(item.author.handle).toBe(video.author.handle);
    expect(item.quality).toBe(media.type === 'video' ? media.variants[0].label : undefined);
  });

  it('uses the chosen quality', async () => {
    const media = video.media[0];
    if (media.type !== 'video') throw new Error('expected a video');
    const smallest = media.variants[media.variants.length - 1];
    const [job] = await settle(useDownloads.getState().start(video, [{ media, variant: smallest }], 'input'));
    expect(downloadFile.mock.calls[0][0].url).toBe(smallest.url);
    expect(job.variant?.label).toBe(smallest.label);
  });

  it('without a kept copy, saves from a temporary file, deletes it and keeps history', async () => {
    useSettings.setState({ keepInLibrary: false });
    const [job] = await settle(useDownloads.getState().start(video, [{ media: video.media[0] }], 'share'));

    expect(job.status).toBe('done');
    const saved = saveToPhotos.mock.calls[0][0] as string;
    expect(isIn(downloadsFolder(), saved)).toBe(true);
    expect(exists(saved)).toBe(false);
    const [item] = useLibrary.getState().items;
    expect(item.fileUri).toBeUndefined();
    expect(item.savedToPhotos).toBe(true);
  });

  it('keeps a copy when Photos saving is off, even if keeping copies is off too', async () => {
    useSettings.setState({ keepInLibrary: false, saveToPhotos: false });
    const [job] = await settle(useDownloads.getState().start(video, [{ media: video.media[0] }], 'input'));
    expect(job.status).toBe('done');
    expect(saveToPhotos).not.toHaveBeenCalled();
    expect(useLibrary.getState().items[0].fileUri).toBe(job.fileUri);
    expect(exists(job.fileUri)).toBe(true);
  });

  it('retries only the save after a Photos permission problem', async () => {
    saveToPhotos.mockRejectedValueOnce(new EngineError('permission_denied', 'Photos access is off', { detail: 'denied' }));
    const batchId = useDownloads.getState().start(video, [{ media: video.media[0] }], 'input');
    const [failed] = await settle(batchId);

    expect(failed.status).toBe('failed');
    expect(failed.stage).toBe('save');
    expect(failed.error?.code).toBe('permission_denied');
    expect(failed.fileUri).toBeDefined();
    expect(jobProgress(failed)).toBe(1);

    useDownloads.getState().retry(failed.id);
    const [retried] = await settle(batchId);
    expect(retried.status).toBe('done');
    expect(downloadFile).toHaveBeenCalledTimes(1);
    expect(saveToPhotos).toHaveBeenCalledTimes(2);
    expect(useLibrary.getState().items).toHaveLength(1);
    expect(useLibrary.getState().items[0].savedToPhotos).toBe(true);
  });

  it('reports a failed download as offline when the device is offline', async () => {
    downloadFile.mockRejectedValueOnce(new EngineError('download_failed', 'Download failed'));
    offline = true;
    const batchId = useDownloads.getState().start(video, [{ media: video.media[0] }], 'input');
    const [job] = await settle(batchId);
    expect(job.status).toBe('failed');
    expect(job.stage).toBe('download');
    expect(job.error?.code).toBe('offline');

    offline = false;
    useDownloads.getState().retryOffline();
    const [retried] = await settle(batchId);
    expect(retried.status).toBe('done');
  });

  it('stops before downloading when storage is short', async () => {
    const media = video.media[0];
    if (media.type !== 'video') throw new Error('expected a video');
    fs.disk().freeSpace = 10;
    const [job] = await settle(useDownloads.getState().start(video, [{ media }], 'input'));
    if (media.variants[0].estimatedBytes === undefined) {
      expect(job.status).toBe('done');
      return;
    }
    expect(job.status).toBe('failed');
    expect(job.error?.code).toBe('storage_full');
    expect(downloadFile).not.toHaveBeenCalled();
  });

  it('cancels a running download', async () => {
    downloadFile.mockImplementation(
      ({ signal }: FakeRequest) =>
        new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(new EngineError('cancelled', 'Cancelled')));
        }),
    );
    const batchId = useDownloads.getState().start(video, [{ media: video.media[0] }], 'input');
    await vi.waitFor(() => expect(batchJobs(batchId as string)[0].status).toBe('downloading'));
    useDownloads.getState().cancelBatch(batchId as string);
    const [job] = await settle(batchId);
    expect(job.status).toBe('cancelled');
    expect(batchState([job])).toBe('cancelled');
    expect(useLibrary.getState().items).toHaveLength(0);
  });

  it('finishes a save to Photos that has started, even when cancelled', async () => {
    let saved: (() => void) | undefined;
    saveToPhotos.mockImplementationOnce(() => new Promise<void>((resolve) => (saved = resolve)));
    const batchId = useDownloads.getState().start(video, [{ media: video.media[0] }], 'input') as string;
    await vi.waitFor(() => expect(batchJobs(batchId)[0].status).toBe('saving'));

    useDownloads.getState().cancelBatch(batchId);
    useDownloads.getState().cancel(batchJobs(batchId)[0].id);
    expect(batchJobs(batchId)[0].status).toBe('saving');
    saved?.();
    const [job] = await settle(batchId);
    expect(job).toMatchObject({ status: 'done', savedToPhotos: true });
    expect(useLibrary.getState().items[0].savedToPhotos).toBe(true);
  });

  it('drops a download that completes after it was cancelled', async () => {
    let complete: (() => void) | undefined;
    downloadFile.mockImplementationOnce(
      (request: FakeRequest) =>
        new Promise((resolve) => {
          // A transfer that finishes anyway.
          complete = () => {
            fs.writeFile(request.destination, 'x'.repeat(10));
            resolve({ uri: request.destination, bytes: 10 });
          };
        }),
    );
    const batchId = useDownloads.getState().start(video, [{ media: video.media[0] }], 'input') as string;
    await vi.waitFor(() => expect(complete).toBeDefined());

    useDownloads.getState().cancel(batchJobs(batchId)[0].id);
    complete?.();
    await tick();
    expect(batchJobs(batchId)[0].status).toBe('cancelled');
    expect(useLibrary.getState().items).toEqual([]);
    expect(saveToPhotos).not.toHaveBeenCalled();
    expect(fs.filesIn(libraryFolder())).toEqual([]);
    expect(fs.filesIn(downloadsFolder())).toEqual([]);
  });

  it('never lets a cancelled run change the job, even after its retry has finished', async () => {
    let answer: ((offline: boolean) => void) | undefined;
    checkOffline.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    downloadFile.mockRejectedValueOnce(new EngineError('download_failed', 'Download failed'));
    const batchId = useDownloads.getState().start(video, [{ media: video.media[0] }], 'input') as string;
    const [job] = batchJobs(batchId);
    await vi.waitFor(() => expect(answer).toBeDefined());

    // Cancelled while its failure is still being looked at, then retried to the end.
    useDownloads.getState().cancel(job.id);
    useDownloads.getState().retry(job.id);
    expect((await settle(batchId))[0].status).toBe('done');

    answer?.(true);
    await tick();
    expect(batchJobs(batchId)[0]).toMatchObject({ status: 'done', error: undefined });
    expect(useLibrary.getState().items).toHaveLength(1);
  });

  it('cancels queued jobs without starting them', async () => {
    const pending: Array<() => void> = [];
    downloadFile.mockImplementation(
      (request: FakeRequest) =>
        new Promise((resolve) => {
          pending.push(() => {
            fs.writeFile(request.destination, 'x'.repeat(10));
            resolve({ uri: request.destination, bytes: 10 });
          });
        }),
    );
    const selections = mixed.media.map((media) => ({ media }));
    expect(selections.length).toBeGreaterThanOrEqual(3);
    const batchId = useDownloads.getState().start(mixed, selections, 'input') as string;
    await vi.waitFor(() => expect(downloadFile).toHaveBeenCalledTimes(2));

    const queued = batchJobs(batchId).find((job) => job.status === 'queued');
    expect(queued).toBeDefined();
    useDownloads.getState().cancel(queued?.id as string);
    for (const finish of pending) finish();

    const jobs = await settle(batchId);
    expect(downloadFile).toHaveBeenCalledTimes(2);
    expect(jobs.filter((job) => job.status === 'done')).toHaveLength(2);
    expect(batchState(jobs)).toBe('partial');
  });

  it('runs at most two downloads at a time', async () => {
    let active = 0;
    let peak = 0;
    downloadFile.mockImplementation(async (request: FakeRequest) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      fs.writeFile(request.destination, 'x'.repeat(10));
      return { uri: request.destination, bytes: 10 };
    });
    const jobs = await settle(
      useDownloads.getState().start(
        mixed,
        mixed.media.map((media) => ({ media })),
        'input',
      ),
    );
    expect(jobs.every((job) => job.status === 'done')).toBe(true);
    expect(peak).toBe(2);
  });

  it("doesn't queue the same media twice while it's in progress", async () => {
    let finish: (() => void) | undefined;
    downloadFile.mockImplementation(
      (request: FakeRequest) =>
        new Promise((resolve) => {
          finish = () => {
            fs.writeFile(request.destination, 'x'.repeat(10));
            resolve({ uri: request.destination, bytes: 10 });
          };
        }),
    );
    const first = useDownloads.getState().start(photos, [{ media: photos.media[0] }], 'input');
    const second = useDownloads.getState().start(photos, [{ media: photos.media[0] }], 'clipboard');
    expect(second).toBe(first);
    expect(Object.keys(useDownloads.getState().jobs)).toHaveLength(1);
    await vi.waitFor(() => expect(finish).toBeDefined());
    finish?.();
    await settle(first);
  });

  it('saves photos without a quality', async () => {
    const jobs = await settle(
      useDownloads.getState().start(
        photos,
        photos.media.map((media) => ({ media })),
        'input',
      ),
    );
    expect(jobs.map((job) => job.status)).toEqual(['done', 'done']);
    expect(jobs[0].variant).toBeUndefined();
    expect(useLibrary.getState().items.map((item) => item.type)).toEqual(['photo', 'photo']);
  });

  it('dismiss forgets a finished batch and cleans up unsaved temporary files', async () => {
    useSettings.setState({ keepInLibrary: false });
    saveToPhotos.mockRejectedValueOnce(new EngineError('save_failed', "Couldn't save"));
    const batchId = useDownloads.getState().start(video, [{ media: video.media[0] }], 'input') as string;
    const [job] = await settle(batchId);
    expect(job.status).toBe('failed');
    expect(exists(job.fileUri)).toBe(true);

    useDownloads.getState().dismiss(batchId);
    expect(exists(job.fileUri)).toBe(false);
    expect(useDownloads.getState().batches[batchId]).toBeUndefined();
    expect(useDownloads.getState().order).not.toContain(batchId);
  });
});

describe('downloads on the device', () => {
  beforeEach(() => {
    downloadFile.mockImplementation(realDownloader.downloadFile);
  });

  it('treats a dropped connection as a failure, never a cancel, so it resumes once back online', async () => {
    offline = true;
    const batchId = useDownloads.getState().start(video, [{ media: video.media[0] }], 'share') as string;
    const [job] = batchJobs(batchId);
    const dropped = await taskFor(job);
    dropped.progress(400, 1000);
    dropped.fail('Unable to download a file: Software caused connection abort');
    expect((await settle(batchId))[0]).toMatchObject({ status: 'failed', stage: 'download', error: { code: 'offline' } });

    offline = false;
    useDownloads.getState().retryOffline();
    (await taskFor(job, 2)).finish(1000);
    expect((await settle(batchId))[0].status).toBe('done');
  });

  it('reports a dropped connection while online as a failed download', async () => {
    const batchId = useDownloads.getState().start(video, [{ media: video.media[0] }], 'share') as string;
    (await taskFor(batchJobs(batchId)[0])).fail('Unable to download a file: Software caused connection abort');
    expect((await settle(batchId))[0]).toMatchObject({ status: 'failed', error: { code: 'download_failed' } });
  });

  it('frees the slot as soon as a download is cancelled, even when Android never settles it', async () => {
    fs.disk().cancelMode = 'hang';
    const batchId = useDownloads.getState().start(
      mixed,
      mixed.media.map((media) => ({ media })),
      'input',
    ) as string;
    const [first, second, third] = batchJobs(batchId);
    const [stuck, other] = [await taskFor(first), await taskFor(second)];
    stuck.progress(300, 1000);

    useDownloads.getState().cancel(first.id);
    expect(batchJobs(batchId)[0].status).toBe('cancelled');
    const next = await taskFor(third);
    expect(stuck.settled).toBe(false);
    expect(exists(stuck.target.uri)).toBe(false);

    // The cancelled transfer finishing after all changes nothing.
    stuck.finish(1000);
    other.finish(1000);
    next.finish(1000);
    const jobs = await settle(batchId);
    expect(jobs.map((job) => job.status)).toEqual(['cancelled', 'done', 'done']);
    expect(useLibrary.getState().items).toHaveLength(2);
    await vi.waitFor(() => expect(stuck.released).toBe(true));
    expect(exists(stuck.target.uri)).toBe(false);
  });

  it('retries into a new file while the cancelled attempt is still winding down', async () => {
    fs.disk().cancelMode = 'hang';
    const batchId = useDownloads.getState().start(video, [{ media: video.media[0] }], 'input') as string;
    const [job] = batchJobs(batchId);
    const cancelled = await taskFor(job);
    cancelled.progress(400, 1000);

    useDownloads.getState().cancel(job.id);
    useDownloads.getState().retry(job.id);
    const retried = await taskFor(job, 2);
    expect(retried.target.uri).not.toBe(cancelled.target.uri);
    retried.finish(1000);
    const [done] = await settle(batchId);
    cancelled.finish(2000);

    expect(done.status).toBe('done');
    await vi.waitFor(() => expect(cancelled.released).toBe(true));
    expect(useLibrary.getState().items).toHaveLength(1);
    expect(fs.readFile(done.fileUri as string)).toHaveLength(1000);
  });

  it('keeps two qualities of the same video in separate files, even downloading side by side', async () => {
    const media = video.media[0];
    if (media.type !== 'video') throw new Error('expected a video');
    const [high, low] = [media.variants[0], media.variants[media.variants.length - 1]];
    const best = useDownloads.getState().start(video, [{ media, variant: high }], 'input') as string;
    const small = useDownloads.getState().start(video, [{ media, variant: low }], 'input') as string;
    const highTask = await taskFor(batchJobs(best)[0]);
    const lowTask = await taskFor(batchJobs(small)[0]);
    expect(highTask.target.uri).not.toBe(lowTask.target.uri);

    highTask.progress(1000, 3000);
    lowTask.finish(1000);
    await settle(small);
    highTask.finish(3000);
    await settle(best);

    const items = useLibrary.getState().items;
    const highFile = items.find((item) => item.quality === high.label)?.fileUri as string;
    const lowItem = items.find((item) => item.quality === low.label);
    expect(highFile).not.toBe(lowItem?.fileUri);
    expect(fs.readFile(highFile)).toHaveLength(3000);
    expect(fs.readFile(lowItem?.fileUri as string)).toHaveLength(1000);
    useLibrary.getState().remove(lowItem?.id as string);
    expect(fs.readFile(highFile)).toHaveLength(3000);
  });

  it('never leaves an interrupted download in the library folder', async () => {
    const batchId = useDownloads.getState().start(video, [{ media: video.media[0] }], 'share') as string;
    const task = await taskFor(batchJobs(batchId)[0]);
    task.progress(400, 1000); // Android writes the bytes as they arrive.
    expect(fs.filesIn(libraryFolder())).toEqual([]);
    expect(fs.filesIn(downloadsFolder())).toEqual([task.target.uri]);

    // The app is closed mid-download; the next launch clears what was left behind.
    vi.resetModules();
    const relaunched = await import('@/core/downloads');
    relaunched.initDownloads();
    expect(fs.filesIn(downloadsFolder())).toEqual([]);
    expect(fs.filesIn(libraryFolder())).toEqual([]);

    // (This test's first "launch" lets go of its download.)
    useDownloads.getState().cancelBatch(batchId);
    await settle(batchId);
  });

  it("doesn't start a batch's queued jobs while cancelling it", async () => {
    const batchId = useDownloads.getState().start(
      mixed,
      mixed.media.map((media) => ({ media })),
      'input',
    ) as string;
    const [first, second, queued] = batchJobs(batchId);
    await Promise.all([taskFor(first), taskFor(second)]);

    useDownloads.getState().cancelBatch(batchId);
    expect(batchJobs(batchId).map((job) => job.status)).toEqual(['cancelled', 'cancelled', 'cancelled']);
    expect(batchJobs(batchId)[2].startedAt).toBeUndefined();
    await settle(batchId);
    expect(fs.disk().downloads.filter((task) => task.url === queued.url)).toEqual([]);
  });
});

describe('progress helpers', () => {
  const base = {
    id: 'j',
    batchId: 'b',
    postId: 'p',
    media: undefined as never,
    url: 'https://video.twimg.com/x.mp4',
    fileName: 'x.mp4',
    stage: 'download' as const,
    savedToPhotos: false,
    createdAt: 0,
  };

  it('uses the server size, then the estimate (capped below 100%)', () => {
    expect(jobProgress({ ...base, status: 'downloading', bytesWritten: 50, totalBytes: 100 })).toBe(0.5);
    expect(jobProgress({ ...base, status: 'downloading', bytesWritten: 200, expectedBytes: 100 })).toBe(0.95);
    expect(jobProgress({ ...base, status: 'downloading', bytesWritten: 10 })).toBeUndefined();
    expect(jobProgress({ ...base, status: 'queued', bytesWritten: 0 })).toBe(0);
    expect(jobProgress({ ...base, status: 'saving', bytesWritten: 0 })).toBe(1);
  });

  it('weights batches by size', () => {
    const big = { ...base, status: 'downloading' as const, bytesWritten: 900, totalBytes: 1000 };
    const small = { ...base, status: 'downloading' as const, bytesWritten: 0, totalBytes: 100 };
    expect(batchProgress([big, small])).toBeCloseTo(900 / 1100);
    expect(batchProgress([])).toBe(0);
  });

  it('estimates time left from speed', () => {
    expect(jobEta({ ...base, status: 'downloading', bytesWritten: 500, totalBytes: 1500, speed: 250 })).toBe(4);
    expect(jobEta({ ...base, status: 'downloading', bytesWritten: 500, totalBytes: 1500 })).toBeUndefined();
    expect(jobEta({ ...base, status: 'saving', bytesWritten: 1500, totalBytes: 1500, speed: 250 })).toBeUndefined();
  });

  it('summarizes batch state', () => {
    const done = { ...base, status: 'done' as const, bytesWritten: 1 };
    const failed = { ...base, status: 'failed' as const, bytesWritten: 0 };
    const cancelled = { ...base, status: 'cancelled' as const, bytesWritten: 0 };
    const queued = { ...base, status: 'queued' as const, bytesWritten: 0 };
    expect(batchState([done, done])).toBe('done');
    expect(batchState([done, failed])).toBe('partial');
    expect(batchState([failed, cancelled])).toBe('failed');
    expect(batchState([cancelled])).toBe('cancelled');
    expect(batchState([done, queued])).toBe('active');
  });
});
