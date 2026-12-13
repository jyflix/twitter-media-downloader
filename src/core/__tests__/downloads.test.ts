import { beforeEach, describe, expect, it, vi } from 'vitest';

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
vi.mock('../library-storage', async () => {
  const { jsonStorage } = await import('../persist');
  return {
    createLibraryStorage: () =>
      jsonStorage({
        getItem: async (key) => libraryIndex.get(key) ?? null,
        setItem: async (key, value) => void libraryIndex.set(key, value),
        removeItem: async (key) => void libraryIndex.delete(key),
      }),
  };
});

const files = new Set<string>();
let fileCounter = 0;
vi.mock('../files', () => ({
  tempDownloadUri: (folder: string, name: string) => `file:///temp/${folder}/${name}`,
  isTempFile: (uri: string) => uri.startsWith('file:///temp/'),
  fileExists: (uri: string | undefined) => !!uri && files.has(uri),
  fileSize: () => undefined,
  deleteFile: (uri: string | undefined) => {
    if (uri) files.delete(uri);
  },
  moveToLibrary: (uri: string, name: string) => {
    if (!files.delete(uri)) throw new Error(`${uri} does not exist`);
    const target = `file:///library/${++fileCounter}-${name}`;
    files.add(target);
    return target;
  },
  rebaseLibraryUris: <T>(items: T[]) => items,
  clearLibraryFiles: () => {
    for (const uri of files) if (uri.startsWith('file:///library/')) files.delete(uri);
  },
  availableBytes: async () => free,
  clearTempDownloads: () => undefined,
}));
let free: number | undefined;

const downloadFile = vi.fn();
vi.mock('../downloader', () => ({ downloadFile: (request: unknown) => downloadFile(request) }));

const saveToPhotos = vi.fn();
vi.mock('../saver', () => ({ saveToPhotos: (uri: string) => saveToPhotos(uri) }));

let offline = false;
vi.mock('../network', () => ({
  checkOffline: async () => offline,
  onReconnect: () => () => undefined,
}));

const { useDownloads, batchJobs, batchProgress, batchState, jobProgress, jobEta } = await import('../downloads');
const { useLibrary } = await import('../library');
const { useSettings } = await import('../settings');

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

function succeedingDownload(bytes = 1000) {
  return async ({ destination, onProgress }: FakeRequest) => {
    onProgress({ bytesWritten: bytes / 2, totalBytes: bytes });
    onProgress({ bytesWritten: bytes, totalBytes: bytes });
    files.add(destination);
    return { uri: destination, bytes };
  };
}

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
  files.clear();
  free = undefined;
  offline = false;
  downloadFile.mockReset().mockImplementation(succeedingDownload());
  saveToPhotos.mockReset().mockResolvedValue(undefined);
  useSettings.setState({ saveToPhotos: true, keepInLibrary: true });
  useLibrary.setState({ items: [] });
  useDownloads.setState({ jobs: {}, batches: {}, order: [] });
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
    expect(job.fileUri).toMatch(/^file:\/\/\/library\//);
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
    expect(saved).toMatch(/^file:\/\/\/temp\//);
    expect(files.has(saved)).toBe(false);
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
    expect(files.has(job.fileUri as string)).toBe(true);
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
    free = 10;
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

  it('cancels queued jobs without starting them', async () => {
    const pending: Array<() => void> = [];
    downloadFile.mockImplementation(
      (request: FakeRequest) =>
        new Promise((resolve) => {
          pending.push(() => {
            files.add(request.destination);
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
      files.add(request.destination);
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
            files.add(request.destination);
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
    expect(files.has(job.fileUri as string)).toBe(true);

    useDownloads.getState().dismiss(batchId);
    expect(files.has(job.fileUri as string)).toBe(false);
    expect(useDownloads.getState().batches[batchId]).toBeUndefined();
    expect(useDownloads.getState().order).not.toContain(batchId);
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
