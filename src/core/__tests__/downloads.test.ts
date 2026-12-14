import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DownloadOutcome, DownloadRequest } from '@/core/downloader';
import type { Batch, DownloadJob, DownloadsState, Selection } from '@/core/downloads';
import { createMockClient, EngineError, type Post, type VideoMedia } from '@/engine';
import { mockSaveFailure, offMockFailHost } from '@/engine/mock';

// --- Native module stand-ins -------------------------------------------------------------------

type NetworkListener = (state: { isConnected: boolean; isInternetReachable: boolean }) => void;

const env = vi.hoisted(() => ({
  platform: 'android' as 'android' | 'ios',
  mock: false,
  appState: 'active',
  offline: false,
  appStateListeners: new Set<(state: string) => void>(),
  networkListeners: new Set<(state: { isConnected: boolean; isInternetReachable: boolean }) => void>(),
  storage: new Map<string, string>(),
  libraryIndex: new Map<string, string>(),
}));
const mocks = vi.hoisted(() => ({
  downloadFile: vi.fn(),
  saveToPhotos: vi.fn(),
  getPhotosAccess: vi.fn(),
  getPost: vi.fn(),
  checkOffline: vi.fn(),
  offlineWithin: vi.fn(),
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => env.storage.get(key) ?? null,
    setItem: async (key: string, value: string) => void env.storage.set(key, value),
    removeItem: async (key: string) => void env.storage.delete(key),
  },
}));
// The library index lives in a file on native; here, in memory.
vi.mock('@/core/library-storage', async () => {
  const { jsonStorage } = await import('@/core/persist');
  return {
    createLibraryStorage: () =>
      jsonStorage({
        getItem: async (key) => env.libraryIndex.get(key) ?? null,
        setItem: async (key, value) => void env.libraryIndex.set(key, value),
        removeItem: async (key) => void env.libraryIndex.delete(key),
      }),
  };
});
// The app's own files (files.ts, for real) on an in-memory file system.
vi.mock('expo-file-system', () => import('@/core/__tests__/fake-file-system'));
vi.mock('expo-file-system/legacy', async () => {
  const fake = await import('@/core/__tests__/fake-file-system');
  return { getFreeDiskStorageAsync: async () => fake.disk().freeSpace };
});
vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return env.platform;
    },
  },
  AppState: {
    get currentState() {
      return env.appState;
    },
    addEventListener: (_type: 'change', listener: (state: string) => void) => {
      env.appStateListeners.add(listener);
      return { remove: () => env.appStateListeners.delete(listener) };
    },
  },
}));
vi.mock('expo-network', () => ({
  addNetworkStateListener: (listener: NetworkListener) => {
    env.networkListeners.add(listener);
    return { remove: () => env.networkListeners.delete(listener) };
  },
}));
vi.mock('@/core/network', () => ({
  isOfflineState: (state: { isConnected?: boolean | null; isInternetReachable?: boolean | null }) =>
    state.isConnected === false || state.isInternetReachable === false,
  checkOffline: () => mocks.checkOffline(),
  offlineWithin: (ms: number, signal?: AbortSignal) => mocks.offlineWithin(ms, signal),
}));
vi.mock('@/core/client', () => ({
  get isMockEngine() {
    return env.mock;
  },
  xClient: { getPost: (id: string, options?: unknown) => mocks.getPost(id, options) },
  demoImages: undefined,
}));
// Most tests script the download; the rest run the real downloader over the fake native download tasks.
vi.mock('@/core/downloader', () => ({ downloadFile: (request: unknown) => mocks.downloadFile(request) }));
vi.mock('@/core/saver', () => ({
  saveToPhotos: (uri: string, options?: { sourceUrl?: string }) => mocks.saveToPhotos(uri, options),
  getPhotosAccess: (sourceUrl?: string) => mocks.getPhotosAccess(sourceUrl),
}));

const fs = await import('@/core/__tests__/fake-file-system');
const realDownloader = await vi.importActual<typeof import('@/core/downloader')>('@/core/downloader');
const downloads = await import('@/core/downloads');
const { useDownloads, batchJobs, batchState } = downloads;
const { useLibrary } = await import('@/core/library');
const { useSettings } = await import('@/core/settings');
const { timings } = await import('@/core/timings');

// --- Helpers ----------------------------------------------------------------------------------

const client = createMockClient({ latencyMs: 0 });
let video: Post;
let photos: Post;
let mixed: Post;
let four: Post;

const MB = 1_000_000;
const DAY = 24 * 60 * 60 * 1000;

const finished = (uri: string, bytes: number): DownloadOutcome => ({ status: 'done', uri, bytes, acknowledge: async () => undefined });

/** A scripted download that writes `bytes` bytes to its destination. */
function succeedingDownload(bytes = 1000) {
  return async ({ destination, onProgress }: DownloadRequest): Promise<DownloadOutcome> => {
    onProgress({ bytesWritten: bytes / 2, totalBytes: bytes });
    onProgress({ bytesWritten: bytes, totalBytes: bytes });
    fs.writeFile(destination, 'x'.repeat(bytes));
    return finished(destination, bytes);
  };
}

/** A scripted download that runs until it is paused (nothing kept) or cancelled. */
function endlessDownload() {
  return ({ signal, pause }: DownloadRequest) =>
    new Promise<DownloadOutcome>((resolve, reject) => {
      pause?.addEventListener('abort', () => resolve({ status: 'paused', kept: 0 }));
      signal.addEventListener('abort', () => reject(new EngineError('cancelled', 'Cancelled')));
    });
}

const failedOutcome = (error: EngineError, kept = 0): DownloadOutcome => ({
  status: 'failed',
  error,
  kept,
  resumeData: kept > 0 ? String(kept) : undefined,
});

const libraryFolder = () => new fs.Directory(fs.Paths.document, 'library');
const downloadsFolder = () => new fs.Directory(fs.Paths.cache, 'downloads');
const isIn = (folder: { uri: string }, uri: string | undefined) => !!uri && uri.startsWith(folder.uri.replace(/\/?$/, '/'));
const exists = (uri: string | undefined) => !!uri && fs.readFile(uri) !== undefined;
const recordsFile = () => new fs.File(fs.Paths.document, 'transfers.json').uri;

interface Records {
  version: number;
  batches: { id: string; jobIds: string[] }[];
  jobs: (Record<string, unknown> & { id: string; status: string })[];
}

function readRecords(): Records {
  return JSON.parse(fs.readFile(recordsFile()) ?? '{"version":1,"batches":[],"jobs":[]}') as Records;
}

/** The native download task of a job's `nth` operation (1 = the first), once it has started. */
async function taskFor(job: Pick<DownloadJob, 'url'>, nth = 1) {
  const url = offMockFailHost(job.url).replace(/#xvideo-mock-.*$/, '');
  const tasks = () => fs.disk().downloads.filter((task) => task.url === url);
  await vi.waitFor(() => expect(tasks().length).toBeGreaterThanOrEqual(nth), { timeout: 3000 });
  return tasks()[nth - 1] as InstanceType<typeof fs.DownloadTask>;
}

/** Lets every pending continuation run (real timers). */
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function settle(batchId: string | undefined) {
  if (!batchId) throw new Error('no batch');
  await vi.waitFor(
    () => {
      const jobs = batchJobs(batchId);
      expect(jobs.length).toBeGreaterThan(0);
      expect(batchState(jobs)).not.toBe('active');
    },
    { timeout: 3000 },
  );
  return batchJobs(batchId);
}

const jobOf = (jobId: string) => useDownloads.getState().jobs[jobId] as DownloadJob;

function save(post: Post, selections: Selection[] = [{ media: post.media[0] as Selection['media'] }]): string {
  const batchId = useDownloads.getState().start(post, selections, 'input');
  if (!batchId) throw new Error('nothing saved');
  return batchId;
}

const all = (post: Post) => post.media.map((media) => ({ media }));

function setAppState(state: 'active' | 'background' | 'inactive') {
  env.appState = state;
  for (const listener of [...env.appStateListeners]) listener(state);
}

let networkTouched = false;

function goOffline() {
  networkTouched = true;
  env.offline = true;
  for (const listener of [...env.networkListeners]) listener({ isConnected: false, isInternetReachable: false });
}

function goOnline() {
  env.offline = false;
  for (const listener of [...env.networkListeners]) listener({ isConnected: true, isInternetReachable: true });
}

function onIos() {
  env.platform = 'ios';
  fs.resetDisk('ios');
}

type App = {
  downloads: typeof import('@/core/downloads');
  library: typeof import('@/core/library');
  engine: typeof import('@/engine');
  downloader: typeof import('@/core/downloader');
};

const closers: (() => void)[] = [];

/**
 * Starts the app again over the same files (9.7), as after the system ended it: fresh modules, `initDownloads`, and
 * the reconcile after the first frame. The earlier "launch" is left as it was, untouched.
 */
async function launch(): Promise<App> {
  vi.resetModules();
  const before = { network: new Set(env.networkListeners), app: new Set(env.appStateListeners) };
  const app: App = {
    downloads: await import('@/core/downloads'),
    library: await import('@/core/library'),
    engine: await import('@/engine'),
    downloader: await vi.importActual<typeof import('@/core/downloader')>('@/core/downloader'),
  };
  app.downloads.initDownloads();
  await tick();
  closers.push(() => {
    const store = app.downloads.useDownloads;
    for (const jobId of Object.keys(store.getState().jobs)) store.getState().cancel(jobId);
    for (const listener of env.networkListeners) if (!before.network.has(listener)) env.networkListeners.delete(listener);
    for (const listener of env.appStateListeners) if (!before.app.has(listener)) env.appStateListeners.delete(listener);
  });
  return app;
}

beforeAll(async () => {
  video = await client.getPost('1001');
  photos = await client.getPost('1004');
  mixed = await client.getPost('1005');
  four = await client.getPost('1007');
  // This run's job records are written from the start, like the app's.
  mocks.checkOffline.mockImplementation(async () => env.offline);
  downloads.initDownloads();
  await tick();
});

beforeEach(() => {
  env.platform = 'android';
  env.mock = false;
  env.appState = 'active';
  env.offline = false;
  fs.resetDisk('android');
  mocks.checkOffline.mockReset().mockImplementation(async () => env.offline);
  mocks.offlineWithin.mockReset().mockImplementation(async () => env.offline);
  mocks.downloadFile.mockReset().mockImplementation(succeedingDownload());
  mocks.saveToPhotos.mockReset().mockResolvedValue(undefined);
  mocks.getPhotosAccess.mockReset().mockResolvedValue('granted');
  mocks.getPost.mockReset().mockImplementation((id: string, options?: { signal?: AbortSignal }) => client.getPost(id, options));
  downloads.setPendingRelease(undefined);
  useSettings.setState({ saveToPhotos: true, keepInLibrary: true });
  useLibrary.setState({ items: [] });
  useDownloads.setState({ jobs: {}, batches: {}, order: [], screenBatchId: undefined });
});

afterEach(async () => {
  vi.useRealTimers();
  for (const close of closers.splice(0)) close();
  // Jobs left running by a failed test would hold the download slots in the next ones.
  for (const jobId of Object.keys(useDownloads.getState().jobs)) useDownloads.getState().cancel(jobId);
  if (networkTouched) {
    // Back online for the next test, whatever state this one left the connection in.
    networkTouched = false;
    goOffline();
    goOnline();
    networkTouched = false;
    await wait(timings.reconnectDelay + 100);
  }
});

// --- Tests ------------------------------------------------------------------------------------

describe('download manager', () => {
  it('downloads into a folder of its own, moves the file into the library, saves to Photos and records the item', async () => {
    const media = video.media[0] as VideoMedia;
    const [job] = await settle(save(video));

    expect(job).toMatchObject({ status: 'done', stage: 'save', savedToPhotos: true, attempts: 1 });
    expect(isIn(libraryFolder(), job.fileUri)).toBe(true);
    // Caches/downloads/<job>-<attempt>/ first, then moved.
    const { destination } = mocks.downloadFile.mock.calls[0][0] as DownloadRequest;
    expect(destination).toBe(new fs.File(fs.Paths.cache, 'downloads', `${job.id}-1`, job.fileName).uri);
    expect(exists(destination)).toBe(false);
    expect(fs.disk().dirs.has(new fs.Directory(fs.Paths.cache, 'downloads', `${job.id}-1`).uri.replace(/\/$/, ''))).toBe(false);
    expect(mocks.saveToPhotos).toHaveBeenCalledWith(job.fileUri, { sourceUrl: job.url });

    const [item] = useLibrary.getState().items;
    expect(item.fileUri).toBe(job.fileUri);
    expect(item.savedToPhotos).toBe(true);
    expect(item.bytes).toBe(1000);
    expect(item.author.handle).toBe(video.author.handle);
    expect(item.quality).toBe(media.variants[0].label);
  });

  it('uses the chosen quality', async () => {
    const media = video.media[0] as VideoMedia;
    const smallest = media.variants[media.variants.length - 1];
    const [job] = await settle(save(video, [{ media, variant: smallest }]));
    expect((mocks.downloadFile.mock.calls[0][0] as DownloadRequest).url).toBe(smallest.url);
    expect(job.variant?.label).toBe(smallest.label);
  });

  it('without a kept copy, saves from a temporary file, deletes it and keeps history', async () => {
    useSettings.setState({ keepInLibrary: false });
    const [job] = await settle(save(video));

    expect(job.status).toBe('done');
    const saved = mocks.saveToPhotos.mock.calls[0][0] as string;
    expect(isIn(downloadsFolder(), saved)).toBe(true);
    expect(exists(saved)).toBe(false);
    expect(fs.filesIn(downloadsFolder())).toEqual([]);
    const [item] = useLibrary.getState().items;
    expect(item.fileUri).toBeUndefined();
    expect(item.savedToPhotos).toBe(true);
  });

  it('keeps a copy when Photos saving is off, even if keeping copies is off too', async () => {
    useSettings.setState({ keepInLibrary: false, saveToPhotos: false });
    const [job] = await settle(save(video));
    expect(job.status).toBe('done');
    expect(mocks.saveToPhotos).not.toHaveBeenCalled();
    expect(useLibrary.getState().items[0].fileUri).toBe(job.fileUri);
    expect(exists(job.fileUri)).toBe(true);
  });

  it('runs at most two downloads at a time', async () => {
    let active = 0;
    let peak = 0;
    mocks.downloadFile.mockImplementation(async (request: DownloadRequest) => {
      active += 1;
      peak = Math.max(peak, active);
      await wait(5);
      active -= 1;
      return succeedingDownload(10)(request);
    });
    const jobs = await settle(save(four, all(four)));
    expect(jobs.every((job) => job.status === 'done')).toBe(true);
    expect(peak).toBe(2);
  });

  it("doesn't queue the same media twice while it's in progress", async () => {
    mocks.downloadFile.mockImplementation(endlessDownload());
    const first = save(photos);
    const second = useDownloads.getState().start(photos, [{ media: photos.media[0] }], 'clipboard');
    expect(second).toBe(first);
    expect(Object.keys(useDownloads.getState().jobs)).toHaveLength(1);
  });

  it('saves photos without a quality', async () => {
    const jobs = await settle(save(photos, all(photos)));
    expect(jobs.map((job) => job.status)).toEqual(['done', 'done']);
    expect(jobs[0].variant).toBeUndefined();
    expect(useLibrary.getState().items.map((item) => item.type)).toEqual(['photo', 'photo']);
  });
});

describe('cancel and Undo (9.6)', () => {
  it('cancels a running download', async () => {
    mocks.downloadFile.mockImplementation(endlessDownload());
    const batchId = save(video);
    await vi.waitFor(() => expect(batchJobs(batchId)[0].status).toBe('downloading'));
    useDownloads.getState().cancelBatch(batchId);
    const [job] = await settle(batchId);
    expect(job.status).toBe('cancelled');
    expect(batchState([job])).toBe('cancelled');
    expect(useLibrary.getState().items).toHaveLength(0);
  });

  it('finishes a save to Photos that has started, even when cancelled or paused', async () => {
    let saved: (() => void) | undefined;
    mocks.saveToPhotos.mockImplementationOnce(() => new Promise<void>((resolve) => (saved = resolve)));
    const batchId = save(video);
    await vi.waitFor(() => expect(batchJobs(batchId)[0].status).toBe('saving'));
    const [saving] = batchJobs(batchId);

    expect(useDownloads.getState().pauseBatch(batchId)).toEqual({ canceled: 0, saved: 0 });
    expect(useDownloads.getState().pause(saving.id)).toBe(false);
    useDownloads.getState().cancelBatch(batchId);
    useDownloads.getState().cancel(saving.id);
    expect(jobOf(saving.id).status).toBe('saving');
    saved?.();
    const [job] = await settle(batchId);
    expect(job).toMatchObject({ status: 'done', savedToPhotos: true });
    expect(useLibrary.getState().items[0].savedToPhotos).toBe(true);
  });

  it('drops a download that completes after it was cancelled', async () => {
    let complete: (() => void) | undefined;
    const acknowledge = vi.fn(async () => undefined);
    mocks.downloadFile.mockImplementationOnce(
      (request: DownloadRequest) =>
        new Promise<DownloadOutcome>((resolve) => {
          // A transfer that finishes anyway.
          complete = () => {
            fs.writeFile(request.destination, 'x'.repeat(10));
            resolve({ status: 'done', uri: request.destination, bytes: 10, acknowledge });
          };
        }),
    );
    const batchId = save(video);
    await vi.waitFor(() => expect(complete).toBeDefined());

    useDownloads.getState().cancel(batchJobs(batchId)[0].id);
    complete?.();
    await tick();
    expect(batchJobs(batchId)[0].status).toBe('cancelled');
    expect(acknowledge).toHaveBeenCalled();
    expect(useLibrary.getState().items).toEqual([]);
    expect(mocks.saveToPhotos).not.toHaveBeenCalled();
    expect(fs.filesIn(libraryFolder())).toEqual([]);
    expect(fs.filesIn(downloadsFolder())).toEqual([]);
  });

  it('never lets a cancelled run change the job or the connection state, even after its retry has finished', async () => {
    let answer: ((offline: boolean) => void) | undefined;
    mocks.offlineWithin.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    mocks.downloadFile.mockResolvedValueOnce(failedOutcome(new EngineError('download_failed', 'The download stopped')));
    const batchId = save(video);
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
    // Still online: a new download runs at once.
    const next = save(photos);
    expect((await settle(next))[0].status).toBe('done');
  });

  it('cancels queued jobs without starting them; saved and cancelled items read done', async () => {
    const pending: (() => void)[] = [];
    mocks.downloadFile.mockImplementation(
      (request: DownloadRequest) =>
        new Promise<DownloadOutcome>((resolve) => {
          pending.push(() => {
            fs.writeFile(request.destination, 'x'.repeat(10));
            resolve(finished(request.destination, 10));
          });
        }),
    );
    const batchId = save(mixed, all(mixed));
    await vi.waitFor(() => expect(mocks.downloadFile).toHaveBeenCalledTimes(2));

    const queued = batchJobs(batchId).find((job) => job.status === 'queued') as DownloadJob;
    useDownloads.getState().cancel(queued.id);
    for (const finish of pending) finish();

    const jobs = await settle(batchId);
    expect(mocks.downloadFile).toHaveBeenCalledTimes(2);
    expect(jobs.filter((job) => job.status === 'done')).toHaveLength(2);
    expect(batchState(jobs)).toBe('done');
    expect(downloads.batchOutcome(jobs)).toEqual({ saved: 2, failed: 0, total: 2, failedWhile: undefined });
  });

  it('holds a download for the Undo window with its bytes, frees its slot at once, and Undo continues the same file', async () => {
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(mixed, all(mixed));
    const [first, second, third] = batchJobs(batchId);
    const firstTask = await taskFor(first);
    const secondTask = await taskFor(second);
    firstTask.progress(400, 1000);

    expect(useDownloads.getState().pause(first.id)).toBe(true);
    expect(jobOf(first.id)).toMatchObject({ status: 'paused', pauseReason: 'cancel', beforeHold: { status: 'downloading' } });
    expect(downloads.isHeld(jobOf(first.id))).toBe(true);
    // The slot is free right away: the third item starts.
    const thirdTask = await taskFor(third);
    await vi.waitFor(() => expect(jobOf(first.id).keptBytes).toBe(400));
    expect(firstTask.state).toBe('paused');
    expect(exists(firstTask.target.uri)).toBe(true);
    // Held jobs stay out of the counts and the TransferPill.
    expect(downloads.transferCounts(useDownloads.getState()).active).toBe(2);
    expect(downloads.pillSummary(useDownloads.getState())).toMatchObject({ kind: 'active', count: 2 });

    // Undo: first in line, and it continues from the kept bytes once a slot frees up.
    useDownloads.getState().resume(first.id);
    expect(jobOf(first.id).status).toBe('queued');
    secondTask.finish(1000);
    const resumed = await taskFor(first, 2);
    expect(resumed.operations).toEqual([{ kind: 'resume', offset: 400 }]);
    expect(resumed.target.uri).toBe(firstTask.target.uri);
    resumed.finish(1000);
    thirdTask.finish(1000);
    const jobs = await settle(batchId);
    expect(jobs.map((job) => job.status)).toEqual(['done', 'done', 'done']);
    expect(fs.readFile(jobs[0].fileUri as string)).toHaveLength(1000);
  });

  it('counts what a batch cancel holds, and commits it with cancelBatch', async () => {
    const pending: (() => void)[] = [];
    mocks.downloadFile.mockImplementation((request: DownloadRequest) => {
      if (request.url === (four.media[0] as VideoMedia).variants[0].url) return succeedingDownload(10)(request);
      return endlessDownload()(request);
    });
    const batchId = save(four, all(four));
    await vi.waitFor(() => expect(batchJobs(batchId).map((job) => job.status)).toEqual(['done', 'downloading', 'downloading', 'queued']));
    expect(pending).toEqual([]);

    expect(useDownloads.getState().pauseBatch(batchId)).toEqual({ canceled: 3, saved: 1 });
    expect(batchState(batchJobs(batchId))).toBe('paused');
    useDownloads.getState().cancelBatch(batchId);
    const jobs = batchJobs(batchId);
    expect(jobs.map((job) => job.status)).toEqual(['done', 'cancelled', 'cancelled', 'cancelled']);
    expect(batchState(jobs)).toBe('done');
    expect(downloads.finishedBatchIds(useDownloads.getState())).toEqual([batchId]);
  });

  it('the same selection during the Undo window acts as Undo; any other save commits the cancel', async () => {
    mocks.downloadFile.mockImplementation(endlessDownload());
    const batchId = save(video);
    await vi.waitFor(() => expect(batchJobs(batchId)[0].status).toBe('downloading'));

    useDownloads.getState().pauseBatch(batchId);
    expect(save(video)).toBe(batchId);
    await vi.waitFor(() => expect(batchJobs(batchId)[0].status).toBe('downloading'));
    expect(Object.keys(useDownloads.getState().jobs)).toHaveLength(1);

    useDownloads.getState().pauseBatch(batchId);
    const other = save(photos);
    expect(other).not.toBe(batchId);
    expect(batchJobs(batchId)[0].status).toBe('cancelled');
    expect(downloads.finishedBatchIds(useDownloads.getState())).toEqual([]);
  });

  it('commits a cancel in its Undo window when the app goes to the background', async () => {
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    const task = await taskFor(job);
    task.progress(400, 1000);
    useDownloads.getState().pause(job.id);
    await vi.waitFor(() => expect(jobOf(job.id).keptBytes).toBe(400));
    setAppState('background');
    expect(jobOf(job.id).status).toBe('cancelled');
    expect(exists(task.target.uri)).toBe(false);
    setAppState('active');
  });

  it('a transfer that fails as it is held stays held: Undo continues it from its bytes, the cancel commits it', async () => {
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(mixed, all(mixed));
    const [undone, cancelled] = batchJobs(batchId);
    const undoneTask = await taskFor(undone);
    const cancelledTask = await taskFor(cancelled);
    undoneTask.progress(400, 1000);
    cancelledTask.progress(300, 1000);
    await tick();

    // The server's error and the cancel × land together.
    undoneTask.fail('Unable to download a file: HTTP 500');
    cancelledTask.fail('Unable to download a file: HTTP 500');
    useDownloads.getState().pause(undone.id);
    useDownloads.getState().pause(cancelled.id);
    await tick();
    await tick();
    for (const job of [undone, cancelled]) {
      expect(jobOf(job.id)).toMatchObject({ status: 'paused', pauseReason: 'cancel' });
      expect(jobOf(job.id).error).toBeUndefined();
      expect(downloads.isHeld(jobOf(job.id))).toBe(true);
    }
    expect(jobOf(undone.id).keptBytes).toBe(400);
    // Nothing failed as far as the user can see: the TransferPill ignores held jobs.
    expect(downloads.pillSummary(useDownloads.getState())?.kind).not.toBe('failed');

    useDownloads.getState().cancel(cancelled.id);
    expect(jobOf(cancelled.id)).toMatchObject({ status: 'cancelled', keptBytes: 0, partialUri: undefined });
    expect(exists(cancelledTask.target.uri)).toBe(false);

    useDownloads.getState().resume(undone.id);
    const resumed = await taskFor(undone, 2);
    expect(resumed.operations).toEqual([{ kind: 'resume', offset: 400 }]);
    resumed.finish(1000);
    const third = await taskFor(batchJobs(batchId)[2]);
    third.finish(1000);
    const jobs = await settle(batchId);
    expect(jobs.map((job) => job.status)).toEqual(['done', 'cancelled', 'done']);
  });

  it("doesn't start a batch's queued jobs while cancelling it", async () => {
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(mixed, all(mixed));
    const [first, second, queued] = batchJobs(batchId);
    await Promise.all([taskFor(first), taskFor(second)]);

    useDownloads.getState().cancelBatch(batchId);
    expect(batchJobs(batchId).map((job) => job.status)).toEqual(['cancelled', 'cancelled', 'cancelled']);
    expect(batchJobs(batchId)[2].startedAt).toBeUndefined();
    await settle(batchId);
    expect(fs.disk().downloads.filter((task) => task.url === queued.url)).toEqual([]);
  });

  it('frees the slot as soon as a download is cancelled, even when Android never settles it', async () => {
    fs.disk().cancelMode = 'hang';
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(mixed, all(mixed));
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
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    const cancelled = await taskFor(job);
    cancelled.progress(400, 1000);

    useDownloads.getState().cancel(job.id);
    useDownloads.getState().retry(job.id);
    const retried = await taskFor(job, 2);
    expect(retried.operations).toEqual([{ kind: 'download', offset: 0 }]);
    expect(retried.target.uri).toBe(new fs.File(fs.Paths.cache, 'downloads', `${job.id}-2`, job.fileName).uri);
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
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const media = video.media[0] as VideoMedia;
    const [high, low] = [media.variants[0], media.variants[media.variants.length - 1]];
    const best = save(video, [{ media, variant: high }]);
    const small = save(video, [{ media, variant: low }]);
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
});

describe('offline (9.6)', () => {
  it('pauses running downloads with their bytes, keeps queued ones waiting, and continues them 500 ms after the connection is back', async () => {
    vi.useFakeTimers();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(mixed, all(mixed));
    const [first, second, third] = batchJobs(batchId);
    const firstTask = await taskFor(first);
    await taskFor(second);
    firstTask.progress(400, 1000);

    goOffline();
    await vi.advanceTimersByTimeAsync(0);
    expect(batchJobs(batchId).map((job) => [job.status, job.pauseReason])).toEqual([
      ['paused', 'offline'],
      ['paused', 'offline'],
      ['queued', undefined],
    ]);
    expect(jobOf(first.id).keptBytes).toBe(400);
    expect(downloads.transferCounts(useDownloads.getState())).toMatchObject({ active: 1, offline: 2 });
    expect(downloads.pillSummary(useDownloads.getState())).toMatchObject({ kind: 'active', count: 3, offline: true });
    expect(downloads.rowState(jobOf(first.id))).toBe('paused');

    goOnline();
    await vi.advanceTimersByTimeAsync(timings.reconnectDelay - 1);
    expect(fs.disk().downloads).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    const resumed = await taskFor(first, 2);
    expect(resumed.operations).toEqual([{ kind: 'resume', offset: 400 }]);
    expect(resumed.target.uri).toBe(firstTask.target.uri);
    const restarted = await taskFor(second, 2);
    expect(restarted.operations).toEqual([{ kind: 'download', offset: 0 }]);
    resumed.finish(1000);
    restarted.finish(1000);
    (await taskFor(third)).finish(1000);
    expect((await settle(batchId)).map((job) => job.status)).toEqual(['done', 'done', 'done']);
  });

  it('treats a connection error as an offline pause when the phone reports no connection, never a failure', async () => {
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    const dropped = await taskFor(job);
    dropped.progress(400, 1000);
    env.offline = true;
    networkTouched = true;
    dropped.fail('Unable to download a file: Software caused connection abort');
    await vi.waitFor(() => expect(jobOf(job.id)).toMatchObject({ status: 'paused', pauseReason: 'offline', keptBytes: 400 }));
    expect(jobOf(job.id).error).toBeUndefined();

    goOnline();
    const resumed = await taskFor(job, 2);
    expect(resumed.operations).toEqual([{ kind: 'resume', offset: 400 }]);
    resumed.finish(1000);
    expect((await settle(batchId))[0].status).toBe('done');
  });
});

describe('stalls (9.5, 8.7)', () => {
  it('reads stalled after 2 s without bytes, resumes once by itself after 20 s, and finishes', async () => {
    vi.useFakeTimers();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    const first = await taskFor(job);
    first.progress(400, 1000);
    await vi.advanceTimersByTimeAsync(0);
    expect(downloads.rowState(jobOf(job.id))).toBe('downloading');

    await vi.advanceTimersByTimeAsync(timings.stall);
    expect(downloads.isStalled(jobOf(job.id))).toBe(true);
    expect(downloads.rowState(jobOf(job.id))).toBe('stalled');
    expect(downloads.jobEta({ ...jobOf(job.id), speed: 1000 })).toBeUndefined();

    await vi.advanceTimersByTimeAsync(timings.stallResume - timings.stall);
    const second = await taskFor(job, 2);
    expect(second.operations).toEqual([{ kind: 'resume', offset: 400 }]);
    expect(jobOf(job.id).status).toBe('downloading');
    second.progress(800, 1000);
    second.finish(1000);
    expect((await settle(batchId))[0].status).toBe('done');
  });

  it('fails after 40 s without bytes; Android keeps them for Retry, which continues them', async () => {
    vi.useFakeTimers();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    (await taskFor(job)).progress(400, 1000);
    await vi.advanceTimersByTimeAsync(timings.stallFail + 1000);
    expect(fs.disk().downloads).toHaveLength(2);
    expect(jobOf(job.id)).toMatchObject({
      status: 'failed',
      stage: 'download',
      keptBytes: 400,
      error: { code: 'download_failed', detail: 'stalled' },
    });
    expect(downloads.keptShare(jobOf(job.id))).toBe(0.4);
    expect(downloads.rowState(jobOf(job.id))).toBe('failed');

    useDownloads.getState().retry(job.id);
    const retried = await taskFor(job, 3);
    expect(retried.operations).toEqual([{ kind: 'resume', offset: 400 }]);
    retried.finish(1000);
    expect((await settle(batchId))[0].status).toBe('done');
  });

  it('keeps nothing after a stall on iOS', async () => {
    onIos();
    vi.useFakeTimers();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    (await taskFor(job)).progress(400, 1000);
    await vi.advanceTimersByTimeAsync(timings.stallFail + 1000);
    expect(jobOf(job.id)).toMatchObject({ status: 'failed', keptBytes: 0, partialUri: undefined, error: { detail: 'stalled' } });
    expect(downloads.keptShare(jobOf(job.id))).toBeUndefined();
  });
});

describe('a resume answered with 200 (9.6)', () => {
  it('starts again from 0, and its bytes count as arriving: no stall, no silent resume, no failure', async () => {
    vi.useFakeTimers();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    (await taskFor(job)).progress(600, 1000);
    await vi.advanceTimersByTimeAsync(timings.stallFail + 1000);
    expect(jobOf(job.id)).toMatchObject({ status: 'failed', keptBytes: 600 });

    // Retry sends a Range request for the kept bytes, which X answers with the whole file.
    useDownloads.getState().retry(job.id);
    const resumed = await taskFor(job, 3);
    expect(resumed.operations).toEqual([{ kind: 'resume', offset: 600 }]);
    resumed.ignoreRange();
    for (let bytes = 100; bytes <= 500; bytes += 100) {
      await vi.advanceTimersByTimeAsync(timings.stallResume / 2);
      resumed.progress(bytes, 1000);
      await vi.advanceTimersByTimeAsync(0);
      // The fill moves backward and counts up again (9.6), and reads as downloading, not "Waiting for X…".
      expect(jobOf(job.id)).toMatchObject({ status: 'downloading', bytesWritten: bytes, retrying: false });
      expect(downloads.rowState(jobOf(job.id))).toBe('downloading');
    }
    // Over 40 s since the Retry, all of them with bytes: no stall resume came in between.
    expect(fs.disk().downloads).toHaveLength(3);
    resumed.finish(1000);
    expect((await settle(batchId))[0]).toMatchObject({ status: 'done', bytesWritten: 1000 });
  });
});

describe('stale media URLs (8.7)', () => {
  it('fetches the post again once after a 403 before the first byte, and starts over with the fresh URL', async () => {
    const media = video.media[0] as VideoMedia;
    const freshUrl = `${media.variants[0].url}&fresh=1`;
    const refreshed: Post = {
      ...video,
      media: [{ ...media, variants: media.variants.map((variant, index) => (index === 0 ? { ...variant, url: freshUrl } : variant)) }],
    };
    mocks.getPost.mockResolvedValueOnce(refreshed);
    mocks.downloadFile.mockImplementationOnce(async () =>
      failedOutcome(new EngineError('download_failed', 'The download stopped', { detail: 'HTTP 403', status: 403 })),
    );
    const batchId = save(video);
    const [job] = await settle(batchId);

    expect(job).toMatchObject({ status: 'done', url: freshUrl });
    expect(mocks.getPost).toHaveBeenCalledTimes(1);
    expect(mocks.getPost.mock.calls[0][0]).toBe(video.id);
    expect(mocks.downloadFile.mock.calls.map(([request]) => (request as DownloadRequest).url)).toEqual([media.variants[0].url, freshUrl]);
  });

  it('5015: refused every time, the item fails with the status after one fresh fetch', async () => {
    env.mock = true;
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const refused = await client.getPost('5015');
    const [job] = await settle(save(refused));
    expect(job).toMatchObject({ status: 'failed', stage: 'download', error: { code: 'download_failed', status: 403 } });
    expect(job.url).toContain('#xvideo-mock-refused');
    expect(mocks.getPost).toHaveBeenCalledTimes(1);
    expect(mocks.downloadFile).toHaveBeenCalledTimes(2);
    expect(fs.disk().downloads).toEqual([]);
  });

  it('after bytes arrived, a refused request fails with the bytes kept; Retry fetches the post again and starts over', async () => {
    const refusedAfterBytes = async ({ destination, onProgress, pause }: DownloadRequest): Promise<DownloadOutcome> => {
      onProgress({ bytesWritten: 400, totalBytes: 1000 });
      fs.writeFile(destination, 'x'.repeat(400));
      return new Promise((resolve) => pause?.addEventListener('abort', () => resolve({ status: 'paused', kept: 400, resumeData: '400' })));
    };
    const refusedResume = async (): Promise<DownloadOutcome> =>
      failedOutcome(new EngineError('download_failed', 'The download stopped', { detail: 'HTTP 403', status: 403 }), 400);
    mocks.downloadFile
      .mockImplementationOnce(refusedAfterBytes)
      .mockImplementationOnce(refusedResume)
      .mockImplementationOnce(refusedResume);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    await vi.waitFor(() => expect(mocks.downloadFile).toHaveBeenCalledTimes(1));
    // The connection drops after 400 bytes, and comes back.
    goOffline();
    await vi.waitFor(() => expect(jobOf(job.id)).toMatchObject({ status: 'paused', keptBytes: 400 }));
    goOnline();
    await vi.waitFor(() => expect(jobOf(job.id).status).toBe('failed'), { timeout: 3000 });
    expect(jobOf(job.id)).toMatchObject({ keptBytes: 400, bytesWritten: 400, error: { status: 403 } });
    expect(mocks.getPost).not.toHaveBeenCalled();

    useDownloads.getState().retry(job.id);
    await vi.waitFor(() => expect(jobOf(job.id).status).toBe('done'));
    expect(mocks.getPost).toHaveBeenCalledTimes(1);
    expect(mocks.downloadFile.mock.calls.map(([request]) => (request as DownloadRequest).resumeData)).toEqual([
      undefined,
      '400',
      '400',
      undefined,
    ]);
  });

  it('keeps the failure when the post is gone', async () => {
    mocks.getPost.mockRejectedValueOnce(new EngineError('not_found', 'This post was deleted', { status: 404 }));
    mocks.downloadFile.mockImplementationOnce(async () =>
      failedOutcome(new EngineError('download_failed', 'The download stopped', { detail: 'HTTP 410', status: 410 })),
    );
    const [job] = await settle(save(video));
    expect(job).toMatchObject({ status: 'failed', stage: 'download', error: { status: 410 } });
    expect(mocks.downloadFile).toHaveBeenCalledTimes(1);
  });
});

describe('silent retries (8.11)', () => {
  it('Android: a dropped connection part-way resumes once by itself, showing the stall state meanwhile', async () => {
    vi.useFakeTimers();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    const first = await taskFor(job);
    first.progress(400, 1000);
    first.fail('Unable to download a file: Software caused connection abort');
    await vi.advanceTimersByTimeAsync(0);
    expect(jobOf(job.id)).toMatchObject({ status: 'downloading', retrying: true, keptBytes: 400 });
    expect(downloads.rowState(jobOf(job.id))).toBe('stalled');

    await vi.advanceTimersByTimeAsync(timings.silentRetry - 1);
    expect(fs.disk().downloads).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    const second = await taskFor(job, 2);
    expect(second.operations).toEqual([{ kind: 'resume', offset: 400 }]);
    second.progress(600, 1000);
    expect(jobOf(job.id).retrying).toBe(false);

    // A second drop is a failure, bytes kept for Retry (the 8.7 mini bar).
    second.fail('Unable to download a file: Software caused connection abort');
    await vi.advanceTimersByTimeAsync(0);
    expect(jobOf(job.id)).toMatchObject({ status: 'failed', keptBytes: 600, error: { code: 'download_failed' } });
    expect(downloads.keptShare(jobOf(job.id))).toBe(0.6);
    expect(fs.disk().downloads).toHaveLength(2);
  });

  it('starts again once when the connection drops before the first byte', async () => {
    vi.useFakeTimers();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    (await taskFor(job)).fail('Unable to download a file: Connection reset');
    await vi.advanceTimersByTimeAsync(timings.silentRetry);
    const second = await taskFor(job, 2);
    expect(second.operations).toEqual([{ kind: 'download', offset: 0 }]);
    second.finish(1000);
    expect((await settle(batchId))[0].status).toBe('done');
  });

  it('iOS: a drop part-way fails at once and keeps nothing; Retry starts over', async () => {
    onIos();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    const first = await taskFor(job);
    first.progress(400, 1000);
    first.fail('The network connection was lost.');
    const [failed] = await settle(batchId);
    expect(failed).toMatchObject({ status: 'failed', keptBytes: 0, error: { code: 'download_failed' } });
    expect(downloads.keptShare(failed)).toBeUndefined();
    expect(fs.disk().downloads).toHaveLength(1);

    useDownloads.getState().retry(job.id);
    const again = await taskFor(job, 2);
    expect(again.operations).toEqual([{ kind: 'download', offset: 0 }]);
    again.finish(1000);
    expect((await settle(batchId))[0].status).toBe('done');
  });
});

describe('storage (8.7)', () => {
  const best = () => (video.media[0] as VideoMedia).variants[0];

  it('refuses a download that would not fit, naming the shortfall and the largest smaller quality that fits', async () => {
    fs.disk().freeSpace = 100 * MB;
    const [job] = await settle(save(video));
    const need = downloads.spaceNeeded(best().estimatedBytes as number);
    expect(job).toMatchObject({ status: 'failed', stage: 'download', error: { code: 'storage_full' } });
    expect(job.error?.space).toMatchObject({ free: 100 * MB, need, fits: false, shortfall: Math.ceil(need - 100 * MB) });
    expect(job.error?.space?.smaller?.label).toBe('720p');
    expect(mocks.downloadFile).not.toHaveBeenCalled();
    expect(downloads.spaceNeeded(0)).toBe(downloads.SPACE_MARGIN_BYTES);
  });

  it('counts the bytes of a deletion in its Undo window as free, without ending the window', async () => {
    fs.disk().freeSpace = 180 * MB;
    const commit = vi.fn();
    downloads.setPendingRelease({ bytes: 50 * MB, commit });
    const [job] = await settle(save(video));
    expect(job.status).toBe('done');
    expect(commit).not.toHaveBeenCalled();
  });

  it('Retry after a storage failure ends the Undo window first, so the space is free for real', async () => {
    fs.disk().freeSpace = 100 * MB;
    const commit = vi.fn(() => {
      fs.disk().freeSpace += 150 * MB;
    });
    downloads.setPendingRelease({ bytes: 50 * MB, commit });
    const batchId = save(video);
    const [failed] = await settle(batchId);
    expect(failed.error?.space).toMatchObject({ free: 150 * MB, fits: false });

    useDownloads.getState().retry(failed.id);
    expect(commit).toHaveBeenCalledTimes(1);
    expect((await settle(batchId))[0].status).toBe('done');
  });

  it('5005: about 145 MB short, Save in 360p starts the smaller file and drops the bigger one', async () => {
    env.mock = true;
    const scenario = await client.getPost('5005');
    const commit = vi.fn();
    downloads.setPendingRelease({ bytes: 0, commit });
    const [failed] = await settle(save(scenario));
    const need = downloads.spaceNeeded(best().estimatedBytes as number);
    expect(failed.error?.space).toMatchObject({ free: 70 * MB, fits: false, shortfall: Math.ceil(need - 70 * MB) });
    expect(Math.round((failed.error?.space?.shortfall ?? 0) / MB)).toBe(145);
    expect(failed.error?.space?.smaller?.label).toBe('360p');

    const smaller = useDownloads.getState().saveSmaller(failed.id) as string;
    expect(commit).toHaveBeenCalledTimes(1);
    expect(jobOf(failed.id).status).toBe('cancelled');
    const [job] = await settle(smaller);
    expect(job).toMatchObject({ status: 'done', variant: { label: '360p' } });
    expect(useDownloads.getState().saveSmaller(failed.id)).toBeUndefined();
  });

  it('5006: nothing fits, so there is no smaller quality to offer', async () => {
    env.mock = true;
    const [failed] = await settle(save(await client.getPost('5006')));
    expect(failed.error?.space).toMatchObject({ free: 5 * MB, fits: false, smaller: undefined });
    expect(useDownloads.getState().saveSmaller(failed.id)).toBeUndefined();
  });

  it('stops the rest of the batch (8.8), and the notice counts what is left', async () => {
    const firstUrl = (four.media[0] as VideoMedia).variants[0].url;
    mocks.downloadFile.mockImplementation((request: DownloadRequest) =>
      request.url === firstUrl
        ? Promise.resolve(failedOutcome(new EngineError('storage_full', 'Not enough storage', { detail: 'ENOSPC' })))
        : endlessDownload()(request),
    );
    const batchId = save(four, all(four));
    const jobs = await settle(batchId);
    expect(jobs.map((job) => [job.status, job.error?.code])).toEqual([
      ['failed', 'storage_full'],
      ['failed', 'storage_full'],
      ['failed', 'storage_full'],
      ['failed', 'storage_full'],
    ]);
    expect(mocks.downloadFile).toHaveBeenCalledTimes(2);
    // Measured space that fits is still reported short by at least 1 MB.
    expect(jobs[0].error?.space).toMatchObject({ fits: false, shortfall: MB });
    expect(batchState(jobs)).toBe('failed');
    const sizes = four.media.map((media) => (media as VideoMedia).variants[0].estimatedBytes as number);
    expect(downloads.batchSpace(jobs)?.need).toBeCloseTo(downloads.spaceNeeded(sizes.reduce((sum, size) => sum + size, 0)));
  });

  it('measures the space again when the app comes back to the foreground', async () => {
    fs.disk().freeSpace = 100 * MB;
    const [failed] = await settle(save(video));
    expect(failed.error?.space?.fits).toBe(false);
    fs.disk().freeSpace = 1000 * MB;
    setAppState('active');
    await vi.waitFor(() => expect(jobOf(failed.id).error?.space).toMatchObject({ fits: true, shortfall: 0, free: 1000 * MB }));
    expect(downloads.batchSpace([jobOf(failed.id)])?.fits).toBe(true);
  });
});

describe('Photos (8.7, 8.11)', () => {
  it('tries again once, silently, when Photos refuses the file', async () => {
    vi.useFakeTimers();
    mocks.saveToPhotos.mockRejectedValueOnce(new EngineError('save_failed', "Couldn't save to Photos"));
    const batchId = save(video);
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.saveToPhotos).toHaveBeenCalledTimes(1);
    expect(batchJobs(batchId)[0].status).toBe('saving');
    expect(batchJobs(batchId)[0].error).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1000);
    expect(mocks.saveToPhotos).toHaveBeenCalledTimes(2);
    expect(batchJobs(batchId)[0].status).toBe('done');
  });

  it('keeps the file in the Library when the save fails, even with copies off, and Retry reuses it', async () => {
    vi.useFakeTimers();
    useSettings.setState({ keepInLibrary: false });
    mocks.saveToPhotos.mockRejectedValue(new EngineError('save_failed', "Couldn't save to Photos"));
    const batchId = save(video);
    await vi.advanceTimersByTimeAsync(1000);
    const [failed] = batchJobs(batchId);
    expect(failed).toMatchObject({ status: 'failed', stage: 'save', error: { code: 'save_failed' } });
    expect(mocks.saveToPhotos).toHaveBeenCalledTimes(2);
    expect(isIn(libraryFolder(), failed.fileUri)).toBe(true);
    expect(useLibrary.getState().items).toMatchObject([{ fileUri: failed.fileUri, savedToPhotos: false }]);
    expect(downloads.keptShare(failed)).toBe(1);
    expect(downloads.batchOutcome([failed]).failedWhile).toBe('save');

    mocks.saveToPhotos.mockReset().mockResolvedValue(undefined);
    useDownloads.getState().retry(failed.id);
    await vi.advanceTimersByTimeAsync(0);
    expect(batchJobs(batchId)[0]).toMatchObject({ status: 'done', savedToPhotos: true });
    expect(mocks.downloadFile).toHaveBeenCalledTimes(1);
    expect(useLibrary.getState().items).toMatchObject([{ savedToPhotos: true }]);
  });

  it('stops the rest of the batch without Photos access (8.8), and saves by itself once access is on', async () => {
    const firstUrl = (mixed.media[0] as VideoMedia).variants[0].url;
    mocks.downloadFile.mockImplementation((request: DownloadRequest) =>
      request.url === firstUrl ? succeedingDownload()(request) : endlessDownload()(request),
    );
    mocks.saveToPhotos.mockRejectedValueOnce(new EngineError('permission_denied', 'Photos access is off', { detail: 'blocked' }));
    mocks.getPhotosAccess.mockResolvedValue('blocked');
    const batchId = save(mixed, all(mixed));
    const jobs = await settle(batchId);
    expect(jobs.map((job) => [job.status, job.stage, job.error?.code])).toEqual([
      ['failed', 'save', 'permission_denied'],
      ['failed', 'download', 'permission_denied'],
      ['failed', 'download', 'permission_denied'],
    ]);
    expect(mocks.downloadFile).toHaveBeenCalledTimes(2);
    expect(batchState(jobs)).toBe('failed');

    // Back from Settings, still off: nothing happens.
    setAppState('active');
    await tick();
    expect(batchJobs(batchId).every((job) => job.status === 'failed')).toBe(true);

    mocks.downloadFile.mockImplementation(succeedingDownload());
    mocks.getPhotosAccess.mockResolvedValue('granted');
    setAppState('background');
    setAppState('active');
    await vi.waitFor(() => expect(batchJobs(batchId).map((job) => job.status)).toEqual(['done', 'done', 'done']));
    // The first item's file was kept: only the other two download again.
    expect(mocks.downloadFile).toHaveBeenCalledTimes(4);
  });

  it('5007 and 5008 in mock builds: access off, and a file Photos refuses', async () => {
    const [accessOff, fileRefused] = [await client.getPost('5007'), await client.getPost('5008')];
    vi.useFakeTimers();
    env.mock = true;
    mocks.saveToPhotos.mockImplementation(async (_uri: string, options?: { sourceUrl?: string }) => {
      const failure = mockSaveFailure(options?.sourceUrl);
      if (failure) throw failure;
    });
    mocks.getPhotosAccess.mockImplementation(async (url?: string) =>
      mockSaveFailure(url)?.code === 'permission_denied' ? 'blocked' : 'granted',
    );
    const denied = save(accessOff);
    await vi.advanceTimersByTimeAsync(0);
    expect(batchJobs(denied)[0]).toMatchObject({
      status: 'failed',
      stage: 'save',
      error: { code: 'permission_denied', detail: 'blocked' },
    });
    setAppState('active');
    await vi.advanceTimersByTimeAsync(0);
    expect(batchJobs(denied)[0].status).toBe('failed');

    const refused = save(fileRefused);
    await vi.advanceTimersByTimeAsync(1000);
    expect(batchJobs(refused)[0]).toMatchObject({ status: 'failed', stage: 'save', error: { code: 'save_failed' } });
    expect(mocks.saveToPhotos).toHaveBeenCalledTimes(3);
  });
});

describe('unexpected errors and partial batches (8.8, 8.10)', () => {
  it('5016: stops once after the last byte; Retry reuses the downloaded file', async () => {
    env.mock = true;
    const batchId = save(await client.getPost('5016'));
    const [failed] = await settle(batchId);
    expect(failed).toMatchObject({ status: 'failed', stage: 'save', error: { code: 'unknown' } });
    expect(isIn(downloadsFolder(), failed.fileUri)).toBe(true);
    expect(exists(failed.fileUri)).toBe(true);
    expect(downloads.jobProgress(failed)).toBe(1);

    useDownloads.getState().retry(failed.id);
    const [job] = await settle(batchId);
    expect(job).toMatchObject({ status: 'done', savedToPhotos: true });
    expect(mocks.downloadFile).toHaveBeenCalledTimes(1);
    expect(isIn(libraryFolder(), job.fileUri)).toBe(true);
  });

  it('a batch with one failure reads partial, with counts for the notice, and Retry runs only the failed item', async () => {
    const failingUrl = (four.media[2] as VideoMedia).variants[0].url;
    mocks.downloadFile.mockImplementation((request: DownloadRequest) =>
      request.url === failingUrl
        ? Promise.resolve(failedOutcome(new EngineError('download_failed', 'The download stopped', { detail: 'HTTP 500', status: 500 })))
        : succeedingDownload()(request),
    );
    const batchId = save(four, all(four));
    const jobs = await settle(batchId);
    expect(jobs.map((job) => job.status)).toEqual(['done', 'done', 'failed', 'done']);
    expect(batchState(jobs)).toBe('partial');
    expect(downloads.batchOutcome(jobs)).toEqual({ saved: 3, failed: 1, total: 4, failedWhile: 'download' });

    mocks.downloadFile.mockImplementation(succeedingDownload());
    useDownloads.getState().retryBatch(batchId);
    const retried = await settle(batchId);
    expect(retried.map((job) => job.status)).toEqual(['done', 'done', 'done', 'done']);
    expect(mocks.downloadFile).toHaveBeenCalledTimes(5);
  });

  it("a failed item's tap retries that item alone, and only a failed item (6.12, 8.8)", async () => {
    const failing = new Set([(four.media[1] as VideoMedia).variants[0].url, (four.media[2] as VideoMedia).variants[0].url]);
    mocks.downloadFile.mockImplementation((request: DownloadRequest) =>
      failing.has(request.url)
        ? Promise.resolve(failedOutcome(new EngineError('download_failed', 'The download stopped', { detail: 'HTTP 500', status: 500 })))
        : succeedingDownload()(request),
    );
    const batchId = save(four, all(four));
    const jobs = await settle(batchId);
    expect(jobs.map((job) => job.status)).toEqual(['done', 'failed', 'failed', 'done']);
    expect(downloads.retryableItem(useDownloads.getState(), batchId, four.media[0].key)).toBeUndefined();
    expect(downloads.retryableItem(useDownloads.getState(), batchId, four.media[2].key)?.id).toBe(jobs[2]?.id);

    mocks.downloadFile.mockImplementation(succeedingDownload());
    expect(useDownloads.getState().retryItem(batchId, four.media[0].key)).toBe(false);
    expect(useDownloads.getState().retryItem(batchId, four.media[2].key)).toBe(true);
    const retried = await settle(batchId);
    expect(retried.map((job) => job.status)).toEqual(['done', 'failed', 'done', 'done']);
    expect(mocks.downloadFile).toHaveBeenCalledTimes(5);
  });

  it('5009: the item on the failing host stops at 42% (twice), the rest are saved', async () => {
    const scenario = await client.getPost('5009');
    vi.useFakeTimers();
    env.mock = true;
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(scenario, all(scenario));
    const [a, b, c, d] = batchJobs(batchId);
    (await taskFor(a)).finish(1000);
    (await taskFor(b)).finish(1000);
    const failing = await taskFor(c);
    failing.progress(450, 1000);
    await vi.advanceTimersByTimeAsync(timings.silentRetry);
    const again = await taskFor(c, 2);
    expect(again.operations).toEqual([{ kind: 'resume', offset: 450 }]);
    again.progress(500, 1000);
    (await taskFor(d)).finish(1000);
    const jobs = await settle(batchId);
    expect(jobs.map((job) => job.status)).toEqual(['done', 'done', 'failed', 'done']);
    expect(jobs[2]).toMatchObject({ keptBytes: 500, error: { code: 'download_failed' } });
    expect(batchState(jobs)).toBe('partial');
  });
});

describe('dismiss, the Save screen and Clear finished', () => {
  /** A failed download that kept `kept` bytes on disk (Android). */
  function keptFailure(kept = 400) {
    mocks.downloadFile.mockImplementationOnce(async ({ destination }: DownloadRequest) => {
      fs.writeFile(destination, 'x'.repeat(kept));
      return failedOutcome(new EngineError('download_failed', 'The download stopped', { detail: 'HTTP 500', status: 500 }), kept);
    });
  }

  it('keeps the bytes for Retry while the post is on the Save screen, and drops them when it leaves', async () => {
    keptFailure();
    const batchId = save(video);
    const [failed] = await settle(batchId);
    expect(failed).toMatchObject({ status: 'failed', keptBytes: 400 });
    expect(exists(failed.partialUri)).toBe(true);
    expect(downloads.pillSummary(useDownloads.getState())).toEqual({ kind: 'failed', count: 1 });

    useDownloads.getState().setScreenBatch(batchId);
    useDownloads.getState().dismiss(batchId);
    expect(useDownloads.getState().batches[batchId]).toMatchObject({ dismissed: true });
    expect(jobOf(failed.id)).toMatchObject({ reviewed: true, keptBytes: 400 });
    expect(exists(failed.partialUri)).toBe(true);
    expect(downloads.pillSummary(useDownloads.getState())).toBeUndefined();

    useDownloads.getState().setScreenBatch(undefined);
    expect(exists(failed.partialUri)).toBe(false);
    expect(jobOf(failed.id)).toMatchObject({ keptBytes: 0, partialUri: undefined, status: 'failed' });
    expect(useDownloads.getState().batches[batchId]?.dismissed).toBeUndefined();
  });

  it('drops kept bytes at once when the post is not on screen, or when the app goes to the background', async () => {
    keptFailure();
    const offScreen = save(video);
    const [first] = await settle(offScreen);
    useDownloads.getState().dismiss(offScreen);
    expect(exists(first.partialUri)).toBe(false);

    keptFailure();
    const onScreen = save(photos);
    const [second] = await settle(onScreen);
    useDownloads.getState().setScreenBatch(onScreen);
    useDownloads.getState().dismiss(onScreen);
    expect(exists(second.partialUri)).toBe(true);
    setAppState('background');
    expect(exists(second.partialUri)).toBe(false);
    setAppState('active');
  });

  it('the same selection after a dismiss continues the failed batch from its kept bytes', async () => {
    keptFailure();
    const batchId = save(video);
    await settle(batchId);
    useDownloads.getState().setScreenBatch(batchId);
    useDownloads.getState().dismiss(batchId);
    expect(save(video)).toBe(batchId);
    const [job] = await settle(batchId);
    expect(job.status).toBe('done');
    expect((mocks.downloadFile.mock.calls[1][0] as DownloadRequest).resumeData).toBe('400');
  });

  it('Clear finished removes finished batches and their leftover files, but not the one on screen or ones in progress', async () => {
    const done = save(photos, [{ media: photos.media[0] }]);
    await settle(done);
    keptFailure();
    const failed = save(video);
    const [failedJob] = await settle(failed);
    mocks.downloadFile.mockImplementation(endlessDownload());
    const live = save(mixed, [{ media: mixed.media[1] }]);
    await vi.waitFor(() => expect(batchJobs(live)[0].status).toBe('downloading'));
    useDownloads.getState().setScreenBatch(done);

    const first = useDownloads.getState().clearFinished();
    expect(useDownloads.getState().order).toEqual([live, done]);
    // The files wait for the Undo window (0.2).
    expect(exists(failedJob.partialUri)).toBe(true);
    if (!first) throw new Error('expected a cleared batch');
    useDownloads.getState().commitClear(first);
    expect(exists(failedJob.partialUri)).toBe(false);

    useDownloads.getState().setScreenBatch(undefined);
    const second = useDownloads.getState().clearFinished();
    expect(useDownloads.getState().order).toEqual([live]);
    if (!second) throw new Error('expected a cleared batch');
    useDownloads.getState().commitClear(second);
    expect(useLibrary.getState().items).toHaveLength(1);
    expect(exists(useLibrary.getState().items[0].fileUri)).toBe(true);
    expect(useDownloads.getState().clearFinished()).toBeUndefined();
  });

  it("Clear finished's Undo puts every batch back as it was, files and relaunch rows included (0.2, 9.7)", async () => {
    const done = save(photos, [{ media: photos.media[0] }]);
    await settle(done);
    keptFailure();
    const failed = save(video);
    const [failedJob] = await settle(failed);
    const before = useDownloads.getState();

    const cleared = useDownloads.getState().clearFinished();
    expect(useDownloads.getState().order).toEqual([]);
    expect(downloads.finishedBatchIds(useDownloads.getState())).toEqual([]);
    if (!cleared) throw new Error('expected cleared batches');

    const later = save(mixed, [{ media: mixed.media[1] }]);
    useDownloads.getState().undoClear(cleared);
    expect(useDownloads.getState().order).toEqual([later, failed, done]);
    expect(useDownloads.getState().batches[failed]).toBe(before.batches[failed]);
    expect(jobOf(failedJob.id)).toBe(before.jobs[failedJob.id]);
    expect(exists(failedJob.partialUri)).toBe(true);
    // A commit after Undo leaves the restored files alone.
    useDownloads.getState().commitClear(cleared);
    expect(exists(failedJob.partialUri)).toBe(true);
    await settle(later);
  });

  it('the TransferPill stops showing failures once they are seen', async () => {
    mocks.downloadFile.mockResolvedValueOnce(
      failedOutcome(new EngineError('download_failed', 'The download stopped', { detail: 'HTTP 500', status: 500 })),
    );
    await settle(save(video));
    expect(downloads.pillSummary(useDownloads.getState())).toEqual({ kind: 'failed', count: 1 });
    useDownloads.getState().markReviewed();
    expect(downloads.pillSummary(useDownloads.getState())).toBeUndefined();

    const batchId = save(photos);
    const [job] = await settle(batchId);
    const now = job.finishedAt as number;
    expect(downloads.pillSummary(useDownloads.getState(), { now, doneWithin: 2500 })).toEqual({
      kind: 'done',
      count: 1,
      media: 'photo',
      batchId,
      finishedAt: now,
    });
    expect(downloads.pillSummary(useDownloads.getState(), { now: now + 2500, doneWithin: 2500 })).toBeUndefined();
  });
});

describe('iOS background downloads (9.7)', () => {
  it('a download that finishes in the background is acknowledged, waits as Ready to save, and saves on return with access', async () => {
    onIos();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    const task = await taskFor(job);
    env.appState = 'background';
    task.finish(1000);
    await vi.waitFor(() => expect(jobOf(job.id).status).toBe('ready'));
    expect(task.acknowledged).toBe(true);
    expect(isIn(libraryFolder(), jobOf(job.id).fileUri)).toBe(true);
    expect(mocks.saveToPhotos).not.toHaveBeenCalled();
    expect(downloads.rowState(jobOf(job.id))).toBe('readyToSave');

    setAppState('active');
    await vi.waitFor(() => expect(jobOf(job.id)).toMatchObject({ status: 'done', savedToPhotos: true }));
    expect(mocks.saveToPhotos).toHaveBeenCalledTimes(1);
  });

  it('waits for a tap when a Photos prompt could appear and the post is not on screen', async () => {
    onIos();
    mocks.getPhotosAccess.mockResolvedValue('undetermined');
    env.appState = 'background';
    const batchId = save(video);
    await vi.waitFor(() => expect(batchJobs(batchId)[0].status).toBe('ready'));
    setAppState('active');
    await tick();
    expect(batchJobs(batchId)[0].status).toBe('ready');
    expect(downloads.pillSummary(useDownloads.getState())).toEqual({ kind: 'ready', count: 1 });
    expect(downloads.transferCounts(useDownloads.getState()).ready).toBe(1);

    useDownloads.getState().saveAllReady();
    expect((await settle(batchId))[0].status).toBe('done');
    expect(mocks.downloadFile).toHaveBeenCalledTimes(1);
  });
});

describe('one job per file', () => {
  it('a new save of media that is Ready to save saves that file instead of downloading it again', async () => {
    onIos();
    mocks.getPhotosAccess.mockResolvedValue('undetermined');
    env.appState = 'background';
    const first = save(mixed, all(mixed));
    await vi.waitFor(() => expect(batchJobs(first).map((job) => job.status)).toEqual(['ready', 'ready', 'ready']));
    setAppState('active');
    await tick();

    // Back on the post, only its first item.
    expect(save(mixed)).toBe(first);
    await vi.waitFor(() => expect(batchJobs(first)[0].status).toBe('done'));
    expect(mocks.downloadFile).toHaveBeenCalledTimes(3);
    useDownloads.getState().saveAllReady();
    await settle(first);
    expect(mocks.saveToPhotos).toHaveBeenCalledTimes(3);
    expect(new Set(mocks.saveToPhotos.mock.calls.map(([uri]) => uri)).size).toBe(3);
  });

  it('a failed job gives way to a new save of its file, so the retry once Photos access is back saves it once', async () => {
    const blocked = new EngineError('permission_denied', 'Photos access is off', { detail: 'blocked' });
    mocks.saveToPhotos.mockRejectedValue(blocked);
    const first = save(mixed, all(mixed));
    await settle(first);
    expect(batchJobs(first).map((job) => job.status)).toEqual(['failed', 'failed', 'failed']);

    // Only the first item, again: still blocked.
    const second = save(mixed);
    expect(second).not.toBe(first);
    await settle(second);
    expect(batchJobs(first)[0].status).toBe('cancelled');
    expect(batchJobs(second)[0].error?.code).toBe('permission_denied');

    // Access granted in Settings: each file saves once.
    mocks.saveToPhotos.mockReset().mockResolvedValue(undefined);
    setAppState('background');
    setAppState('active');
    await vi.waitFor(() => expect(mocks.saveToPhotos).toHaveBeenCalledTimes(3));
    await settle(first);
    await settle(second);
    expect(new Set(mocks.saveToPhotos.mock.calls.map(([, options]) => (options as { sourceUrl: string }).sourceUrl)).size).toBe(3);
    expect(useLibrary.getState().items).toHaveLength(3);
  });
});

describe('job records and relaunch (9.7)', () => {
  it('records unfinished jobs as they change, through a temporary file; held and finished jobs are left out', async () => {
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    await taskFor(job);
    await vi.waitFor(() => expect(readRecords().jobs).toHaveLength(1));
    expect(readRecords().batches).toMatchObject([{ id: batchId, jobIds: [job.id] }]);
    expect(readRecords().jobs[0]).toMatchObject({ id: job.id, status: 'downloading', partialFolder: `${job.id}-1`, attempts: 1 });
    const log = fs.disk().log.filter((entry) => entry.includes('transfers.json'));
    expect(log.slice(0, 2)).toEqual(['write transfers.json.tmp', 'move transfers.json.tmp -> transfers.json']);

    useDownloads.getState().pause(job.id);
    await vi.waitFor(() => expect(readRecords().jobs).toHaveLength(0));
    useDownloads.getState().resume(job.id);
    await vi.waitFor(() => expect(readRecords().jobs).toHaveLength(1));
    useDownloads.getState().cancel(job.id);
    await vi.waitFor(() => expect(readRecords().jobs).toHaveLength(0));
  });

  it('Android: a download cut short is Paused with its bytes, never continues by itself, and Resume continues it', async () => {
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    const task = await taskFor(job);
    task.progress(400, 1000);
    await vi.waitFor(() => expect(readRecords().jobs[0]).toMatchObject({ status: 'downloading', partialFolder: `${job.id}-1` }));
    // A folder from an older run that no record names.
    const stray = new fs.File(fs.Paths.cache, 'downloads', 'job-stray-1', 'old.mp4').uri;
    fs.writeFile(stray, 'x');

    const app = await launch();
    const store = app.downloads.useDownloads;
    const [restored] = app.downloads.batchJobs(batchId);
    expect(restored).toMatchObject({ status: 'paused', pauseReason: 'relaunch', keptBytes: 400, bytesWritten: 400, attempts: 1 });
    expect(store.getState().batches[batchId]).toMatchObject({ restored: true });
    expect(app.downloads.rowState(restored)).toBe('paused');
    expect(app.downloads.transferCounts(store.getState())).toMatchObject({ paused: 1, active: 0 });
    expect(app.downloads.pillSummary(store.getState())).toEqual({ kind: 'paused', count: 1 });
    expect(app.downloads.relaunchBatchIds(store.getState())).toEqual([batchId]);
    expect(exists(stray)).toBe(false);
    expect(exists(task.target.uri)).toBe(true);
    await tick();
    expect(fs.disk().downloads).toHaveLength(1);

    mocks.downloadFile.mockImplementation(app.downloader.downloadFile);
    store.getState().resumePaused();
    const resumed = await taskFor(job, 2);
    expect(resumed.operations).toEqual([{ kind: 'resume', offset: 400 }]);
    resumed.finish(1000);
    await vi.waitFor(() => expect(app.downloads.batchJobs(batchId)[0].status).toBe('done'));
    expect(app.library.useLibrary.getState().items).toHaveLength(1);
  });

  it('iOS: an unfinished download is Interrupted, its files go, and Download again fetches the post again', async () => {
    onIos();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    (await taskFor(job)).progress(400, 1000);
    await vi.waitFor(() => expect(readRecords().jobs).toHaveLength(1));

    const app = await launch();
    const store = app.downloads.useDownloads;
    const [restored] = app.downloads.batchJobs(batchId);
    expect(restored).toMatchObject({ status: 'interrupted', keptBytes: 0 });
    expect(restored.partialUri).toBeUndefined();
    expect(app.downloads.pillSummary(store.getState())).toEqual({ kind: 'interrupted', count: 1 });
    expect(fs.disk().dirs.has(new fs.Directory(fs.Paths.cache, 'downloads', `${job.id}-1`).uri.replace(/\/$/, ''))).toBe(false);

    mocks.downloadFile.mockImplementation(app.downloader.downloadFile);
    store.getState().downloadAgain(job.id);
    const again = await taskFor(job, 2);
    expect(mocks.getPost).toHaveBeenCalledWith(video.id, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(again.target.uri).toBe(new fs.File(fs.Paths.cache, 'downloads', `${job.id}-2`, job.fileName).uri);
    again.finish(1000);
    await vi.waitFor(() => expect(app.downloads.batchJobs(batchId)[0].status).toBe('done'));
  });

  it('a finished download not saved yet is Ready to save, found again after iOS moved the app container', async () => {
    onIos();
    let release: (() => void) | undefined;
    mocks.saveToPhotos.mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)));
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    await vi.waitFor(() => expect(readRecords().jobs[0]).toMatchObject({ status: 'saving', libraryFile: job.fileName }));
    fs.moveContainer('file:///var/mobile/Containers/Data/Application/9F8E7D6C-NEW');

    const app = await launch();
    const store = app.downloads.useDownloads;
    const [restored] = app.downloads.batchJobs(batchId);
    expect(restored).toMatchObject({ status: 'ready', stage: 'save' });
    expect(restored.fileUri).toBe(new fs.File(fs.Paths.document, 'library', job.fileName).uri);
    expect(app.downloads.transferCounts(store.getState()).ready).toBe(1);

    store.getState().saveReady(job.id);
    await vi.waitFor(() => expect(app.downloads.batchJobs(batchId)[0].status).toBe('done'));
    expect(mocks.saveToPhotos).toHaveBeenLastCalledWith(restored.fileUri, { sourceUrl: job.url });
    expect(mocks.downloadFile).toHaveBeenCalledTimes(1);
    release?.();
  });

  it('a save that finished as the process stopped, which only the Library heard of, is not saved again', async () => {
    onIos();
    let release: (() => void) | undefined;
    mocks.saveToPhotos.mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)));
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    await vi.waitFor(() => expect(readRecords().jobs[0]).toMatchObject({ status: 'saving', libraryFile: job.fileName }));
    // Photos finished, and the Library index said so, before the job's record could.
    const itemId = jobOf(job.id).libraryItemId as string;
    useLibrary.getState().update(itemId, { savedToPhotos: true });
    await vi.waitFor(() => expect([...env.libraryIndex.values()].join()).toContain('"savedToPhotos":true'));
    const saves = mocks.saveToPhotos.mock.calls.length;

    const app = await launch();
    await vi.waitFor(() => expect(app.library.useLibrary.getState().hydrated).toBe(true));
    const store = app.downloads.useDownloads;
    expect(app.downloads.batchJobs(batchId)[0]).toMatchObject({ status: 'ready', stage: 'save' });

    store.getState().saveReady(job.id);
    await vi.waitFor(() => expect(app.downloads.batchJobs(batchId)[0]).toMatchObject({ status: 'done', savedToPhotos: true }));
    expect(mocks.saveToPhotos).toHaveBeenCalledTimes(saves);
    expect(app.library.useLibrary.getState().items).toMatchObject([{ id: itemId, savedToPhotos: true }]);
    release?.();
  });

  it("the Library's word counts only for an entry made or updated after the job began", () => {
    const media = video.media[0] as VideoMedia;
    const job = { media, variant: media.variants[0], libraryItemId: undefined, createdAt: 1000 };
    const id = `${media.key}:${media.variants[0].label}`;
    expect(downloads.savedBeforeRelaunch(job, [{ id, savedToPhotos: true, savedAt: 1000 }])).toBe(true);
    // An earlier save of the same file, a save that didn't finish, another quality.
    expect(downloads.savedBeforeRelaunch(job, [{ id, savedToPhotos: true, savedAt: 999 }])).toBe(false);
    expect(downloads.savedBeforeRelaunch(job, [{ id, savedToPhotos: false, savedAt: 2000 }])).toBe(false);
    expect(downloads.savedBeforeRelaunch(job, [{ id: `${media.key}:other`, savedToPhotos: true, savedAt: 2000 }])).toBe(false);
    // The job's own entry wins over the one its file would get.
    expect(downloads.savedBeforeRelaunch({ ...job, libraryItemId: 'kept' }, [{ id: 'kept', savedToPhotos: true, savedAt: 2000 }])).toBe(
      true,
    );
  });

  it('keeps rows 7 days at most, drops those already in Photos, and ignores records it cannot read', async () => {
    const media = video.media[0] as VideoMedia;
    const record = (id: string, extra: Record<string, unknown>) => ({
      id,
      batchId: `batch-${id}`,
      postId: video.id,
      handle: video.author.handle,
      media,
      variant: media.variants[0],
      url: media.variants[0].url,
      fileName: `${id}.mp4`,
      status: 'downloading',
      stage: 'download',
      bytesWritten: 300,
      partialFolder: `${id}-1`,
      savedToPhotos: false,
      attempts: 1,
      createdAt: Date.now() - DAY,
      ...extra,
    });
    const jobs = [record('fresh', {}), record('old', { createdAt: Date.now() - 8 * DAY }), record('saved', { savedToPhotos: true })];
    for (const job of jobs) fs.writeFile(new fs.File(fs.Paths.cache, 'downloads', `${job.id}-1`, job.fileName).uri, 'x'.repeat(300));
    const batches = jobs.map((job) => ({ id: job.batchId, post: video, origin: 'share', createdAt: job.createdAt, jobIds: [job.id] }));
    fs.writeFile(recordsFile(), JSON.stringify({ version: 1, batches, jobs }));

    const app = await launch();
    const state = app.downloads.useDownloads.getState();
    expect(state.order).toEqual(['batch-fresh']);
    expect(state.jobs.fresh).toMatchObject({ status: 'paused', pauseReason: 'relaunch', keptBytes: 300 });
    expect(fs.filesIn(downloadsFolder())).toEqual([new fs.File(fs.Paths.cache, 'downloads', 'fresh-1', 'fresh.mp4').uri]);

    fs.writeFile(recordsFile(), '{"version":1,"batches":[{"id":');
    const broken = await launch();
    expect(broken.downloads.useDownloads.getState().order).toEqual([]);
    expect(fs.filesIn(downloadsFolder())).toEqual([]);
  });

  it('a cancel in its Undo window counts as committed at relaunch', async () => {
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    (await taskFor(job)).progress(400, 1000);
    useDownloads.getState().pause(job.id);
    await vi.waitFor(() => expect(jobOf(job.id).keptBytes).toBe(400));
    await vi.waitFor(() => expect(readRecords().jobs).toHaveLength(0));

    const app = await launch();
    expect(app.downloads.useDownloads.getState().order).toEqual([]);
    expect(fs.filesIn(downloadsFolder())).toEqual([]);
  });
});

describe('Download again (9.7)', () => {
  function interrupted(post: Post, variantIndex = 0): string {
    const media = post.media[0] as VideoMedia;
    const variant = media.variants[variantIndex];
    const batch: Batch = { id: 'batch-r', post, jobIds: ['job-r'], origin: 'share', createdAt: 0, restored: true };
    const job: DownloadJob = {
      id: 'job-r',
      batchId: batch.id,
      postId: post.id,
      media,
      variant,
      url: variant.url,
      fileName: 'r.mp4',
      status: 'interrupted',
      stage: 'download',
      bytesWritten: 0,
      keptBytes: 0,
      savedToPhotos: false,
      attempts: 1,
      createdAt: 0,
    };
    useDownloads.setState({ jobs: { [job.id]: job }, batches: { [batch.id]: batch }, order: [batch.id] });
    return job.id;
  }

  it('takes the same quality, or the closest lower one when it is gone', async () => {
    const media = video.media[0] as VideoMedia;
    mocks.getPost.mockResolvedValueOnce({ ...video, media: [{ ...media, variants: media.variants.slice(1) }] });
    const jobId = interrupted(video);
    useDownloads.getState().downloadAgain(jobId);
    const [job] = await settle('batch-r');
    expect(job).toMatchObject({ status: 'done', variant: { label: '720p' }, url: media.variants[1].url, refetch: undefined, attempts: 2 });
  });

  it('reads Unavailable when the post is gone', async () => {
    mocks.getPost.mockRejectedValueOnce(new EngineError('not_found', 'This post was deleted'));
    const jobId = interrupted(video);
    useDownloads.getState().downloadAgain(jobId);
    const [job] = await settle('batch-r');
    expect(job).toMatchObject({ status: 'failed', stage: 'resolve', error: { code: 'not_found' } });
    expect(downloads.rowState(job)).toBe('unavailable');
    expect(mocks.downloadFile).not.toHaveBeenCalled();
  });

  it('keeps the transfer marks of a mock scenario', async () => {
    env.mock = true;
    const scenario = await client.getPost('5015');
    interrupted(scenario);
    useDownloads.getState().downloadAgain('job-r');
    await settle('batch-r');
    expect((mocks.downloadFile.mock.calls[0][0] as DownloadRequest).url).toContain('#xvideo-mock-refused');
  });
});

describe('selectors', () => {
  const job = (overrides: Partial<DownloadJob> = {}): DownloadJob => ({
    id: 'j',
    batchId: 'b',
    postId: 'p',
    media: video.media[0],
    url: 'https://video.twimg.com/x.mp4',
    fileName: 'x.mp4',
    status: 'queued',
    stage: 'download',
    bytesWritten: 0,
    keptBytes: 0,
    savedToPhotos: false,
    attempts: 0,
    createdAt: 0,
    ...overrides,
  });

  function stateOf(batches: { id: string; jobs: Partial<DownloadJob>[]; dismissed?: boolean }[], screenBatchId?: string): DownloadsState {
    const state: DownloadsState = { jobs: {}, batches: {}, order: [], screenBatchId };
    for (const { id, jobs, dismissed } of batches) {
      const list = jobs.map((overrides, index) => job({ id: `${id}-${index}`, batchId: id, ...overrides }));
      for (const item of list) state.jobs[item.id] = item;
      state.batches[id] = { id, post: video, jobIds: list.map((item) => item.id), origin: 'input', createdAt: 0, dismissed };
      state.order.push(id);
    }
    return state;
  }

  it('progress uses the server size, then the estimate (capped below 100%)', () => {
    expect(downloads.jobProgress(job({ status: 'downloading', bytesWritten: 50, totalBytes: 100 }))).toBe(0.5);
    expect(downloads.jobProgress(job({ status: 'downloading', bytesWritten: 200, expectedBytes: 100 }))).toBe(0.95);
    expect(downloads.jobProgress(job({ status: 'downloading', bytesWritten: 10 }))).toBeUndefined();
    expect(downloads.jobProgress(job({ status: 'queued' }))).toBe(0);
    expect(downloads.jobProgress(job({ status: 'saving' }))).toBe(1);
    expect(downloads.jobProgress(job({ status: 'ready' }))).toBe(1);
    expect(downloads.jobProgress(job({ status: 'failed', stage: 'save' }))).toBe(1);
  });

  it('weights batches by size', () => {
    const big = job({ status: 'downloading', bytesWritten: 900, totalBytes: 1000 });
    const small = job({ status: 'downloading', bytesWritten: 0, totalBytes: 100 });
    expect(downloads.batchProgress([big, small])).toBeCloseTo(900 / 1100);
    expect(downloads.batchProgress([])).toBe(0);
  });

  it('estimates time left from speed, hidden while stalled', () => {
    const now = 100_000;
    const running = job({ status: 'downloading', bytesWritten: 500, totalBytes: 1500, speed: 250, lastProgressAt: now });
    expect(downloads.jobEta(running, now)).toBe(4);
    expect(downloads.jobEta({ ...running, speed: undefined }, now)).toBeUndefined();
    expect(downloads.jobEta({ ...running, status: 'saving' }, now)).toBeUndefined();
    expect(downloads.isStalled(running, now + timings.stall - 1)).toBe(false);
    expect(downloads.isStalled(running, now + timings.stall)).toBe(true);
    expect(downloads.jobEta(running, now + timings.stall)).toBeUndefined();
    expect(downloads.isStalled({ ...running, lastProgressAt: now + 10, retrying: true }, now + 10)).toBe(true);
    expect(downloads.isStalled({ ...running, stage: 'resolve' }, now + timings.stall)).toBe(false);
    expect(downloads.isStalled(job({ status: 'downloading' }), now)).toBe(false);
  });

  it('names the row state of every status', () => {
    const rows = [
      job({ status: 'queued' }),
      job({ status: 'downloading' }),
      job({ status: 'downloading', retrying: true }),
      job({ status: 'paused', pauseReason: 'offline' }),
      job({ status: 'saving' }),
      job({ status: 'done' }),
      job({ status: 'failed', error: { code: 'download_failed', message: 'x' } }),
      job({ status: 'failed', stage: 'resolve', error: { code: 'not_found', message: 'x' } }),
      job({ status: 'failed', stage: 'resolve', error: { code: 'network', message: 'x' } }),
      job({ status: 'cancelled' }),
      job({ status: 'ready' }),
      job({ status: 'interrupted' }),
    ];
    expect(rows.map((row) => downloads.rowState(row))).toEqual([
      'waiting',
      'downloading',
      'stalled',
      'paused',
      'saving',
      'saved',
      'failed',
      'unavailable',
      'failed',
      'canceled',
      'readyToSave',
      'interrupted',
    ]);
  });

  it('summarizes batch state and outcome', () => {
    const done = job({ status: 'done' });
    const failed = job({ status: 'failed', error: { code: 'download_failed', message: 'x' } });
    const noSpace = job({ status: 'failed', error: { code: 'storage_full', message: 'x' } });
    const cancelled = job({ status: 'cancelled' });
    expect(batchState([done, done])).toBe('done');
    expect(batchState([done, failed])).toBe('partial');
    expect(batchState([done, noSpace])).toBe('failed');
    expect(batchState([failed, cancelled])).toBe('failed');
    expect(batchState([done, cancelled])).toBe('done');
    expect(batchState([cancelled])).toBe('cancelled');
    expect(batchState([done, job({ status: 'queued' })])).toBe('active');
    expect(batchState([done, job({ status: 'paused', pauseReason: 'cancel' })])).toBe('paused');
    expect(batchState([done, job({ status: 'ready' })])).toBe('ready');
    expect(batchState([done, job({ status: 'interrupted' })])).toBe('interrupted');
    expect(downloads.batchOutcome([done, failed, cancelled, job({ status: 'failed', stage: 'save' })])).toEqual({
      saved: 1,
      failed: 2,
      total: 3,
      failedWhile: 'save',
    });
  });

  it('keptShare is the 8.7 mini bar', () => {
    expect(downloads.keptShare(job({ status: 'failed', keptBytes: 400, totalBytes: 1000 }))).toBe(0.4);
    expect(downloads.keptShare(job({ status: 'failed', keptBytes: 400, expectedBytes: 400 }))).toBe(0.95);
    expect(downloads.keptShare(job({ status: 'failed', stage: 'save' }))).toBe(1);
    expect(downloads.keptShare(job({ status: 'failed', totalBytes: 1000 }))).toBeUndefined();
  });

  it('batchSpace adds up what is left of every unsaved item', () => {
    const space = { free: 100 * MB, need: 0, fits: false, shortfall: 0 };
    const jobs = [
      job({ status: 'failed', totalBytes: 300 * MB, keptBytes: 100 * MB, error: { code: 'storage_full', message: 'x', space } }),
      job({ status: 'failed', expectedBytes: 50 * MB, error: { code: 'storage_full', message: 'x' } }),
      job({ status: 'done', totalBytes: 999 * MB }),
    ];
    const need = downloads.spaceNeeded(250 * MB);
    expect(downloads.batchSpace(jobs)).toEqual({ free: 100 * MB, need, fits: false, shortfall: Math.ceil(need - 100 * MB) });
    expect(downloads.batchSpace([job({ status: 'failed' })])).toBeUndefined();
  });

  it('lists batches for the Transfers sheet and counts jobs', () => {
    const state = stateOf([
      { id: 'live', jobs: [{ status: 'downloading' }, { status: 'paused', pauseReason: 'offline' }] },
      { id: 'relaunch', jobs: [{ status: 'paused', pauseReason: 'relaunch' }, { status: 'ready' }, { status: 'interrupted' }] },
      { id: 'held', jobs: [{ status: 'paused', pauseReason: 'cancel' }] },
      { id: 'saved', jobs: [{ status: 'done' }, { status: 'cancelled' }] },
      { id: 'failed', jobs: [{ status: 'failed' }] },
      { id: 'cancelled', jobs: [{ status: 'cancelled' }] },
    ]);
    expect(downloads.inProgressBatchIds(state)).toEqual(['live']);
    expect(downloads.relaunchBatchIds(state)).toEqual(['relaunch']);
    expect(downloads.finishedBatchIds(state)).toEqual(['saved', 'failed']);
    expect(downloads.finishedBatchIds(state, 1)).toEqual(['saved']);
    expect(downloads.transferCounts(state)).toEqual({ active: 1, offline: 1, paused: 1, ready: 1, interrupted: 1, failed: 1 });
  });

  it('the TransferPill shows the most pressing state, leaving out the Save screen and dismissed batches', () => {
    const failedRow = { status: 'failed' as const };
    expect(downloads.pillSummary(stateOf([{ id: 'a', jobs: [{ status: 'downloading', media: photos.media[0] }] }]))).toMatchObject({
      kind: 'active',
      count: 1,
      media: 'photo',
      offline: false,
    });
    expect(downloads.pillSummary(stateOf([{ id: 'a', jobs: [{ status: 'downloading' }] }], 'a'))).toBeUndefined();
    expect(downloads.pillSummary(stateOf([{ id: 'a', jobs: [failedRow], dismissed: true }]))).toBeUndefined();
    expect(downloads.pillSummary(stateOf([{ id: 'a', jobs: [failedRow, { status: 'ready' }] }]))).toEqual({ kind: 'failed', count: 1 });
    expect(downloads.pillSummary(stateOf([{ id: 'a', jobs: [{ status: 'interrupted' }, { status: 'ready' }] }]))).toEqual({
      kind: 'ready',
      count: 1,
    });
    expect(
      downloads.pillSummary(stateOf([{ id: 'a', jobs: [{ status: 'interrupted' }, { status: 'paused', pauseReason: 'relaunch' }] }])),
    ).toEqual({ kind: 'paused', count: 1 });
    expect(downloads.pillSummary(stateOf([{ id: 'a', jobs: [{ status: 'interrupted' }] }]))).toEqual({ kind: 'interrupted', count: 1 });
    expect(downloads.pillSummary(stateOf([{ id: 'a', jobs: [{ status: 'interrupted', reviewed: true }] }]))).toBeUndefined();
  });

  it('counts every item of a running batch, so a finished item never takes the pill backward (6.20, m1007)', () => {
    const size = { totalBytes: 50 * MB, bytesWritten: 49 * MB };
    const running = stateOf([
      {
        id: 'a',
        jobs: [{ status: 'downloading', ...size }, { status: 'downloading', ...size }, { status: 'queued' }, { status: 'queued' }],
      },
    ]);
    const before = downloads.pillSummary(running);
    const after = downloads.pillSummary(
      stateOf([
        {
          id: 'a',
          jobs: [
            { status: 'done', totalBytes: 50 * MB, bytesWritten: 50 * MB },
            { status: 'done', totalBytes: 50 * MB, bytesWritten: 50 * MB },
            { status: 'queued' },
            { status: 'queued' },
          ],
        },
      ]),
    );
    expect(before).toMatchObject({ kind: 'active', count: 4, batchIds: ['a'] });
    expect(after).toMatchObject({ kind: 'active', count: 4, batchIds: ['a'] });
    if (before?.kind !== 'active' || after?.kind !== 'active') throw new Error('expected active summaries');
    expect(after.progress).toBeGreaterThanOrEqual(before.progress);
    // A failed item stays in the count while the rest of its batch runs; a cancelled or held one doesn't count.
    expect(
      downloads.pillSummary(
        stateOf([
          {
            id: 'a',
            jobs: [{ status: 'failed' }, { status: 'downloading' }, { status: 'cancelled' }, { status: 'paused', pauseReason: 'cancel' }],
          },
        ]),
      ),
    ).toMatchObject({ kind: 'active', count: 2 });
    // Batches that aren't running leave their items out.
    expect(
      downloads.pillSummary(
        stateOf([
          { id: 'a', jobs: [{ status: 'downloading' }] },
          { id: 'b', jobs: [{ status: 'done' }] },
        ]),
      ),
    ).toMatchObject({
      count: 1,
      batchIds: ['a'],
    });
  });

  it('leaves out a batch whose done state the Save screen showed (6.20)', () => {
    const now = 10_000;
    const saved = { status: 'done' as const, finishedAt: now - 500 };
    expect(downloads.pillSummary(stateOf([{ id: 'a', jobs: [saved] }]), { now, doneWithin: 2500 })).toMatchObject({ kind: 'done' });
    const shown = stateOf([{ id: 'a', jobs: [saved] }]);
    const batch = shown.batches.a;
    if (!batch) throw new Error('expected batch a');
    batch.doneShown = true;
    expect(downloads.pillSummary(shown, { now, doneWithin: 2500 })).toBeUndefined();
  });
});
