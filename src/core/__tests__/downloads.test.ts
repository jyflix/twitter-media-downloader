import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DownloadOutcome, DownloadRequest } from '@/core/downloader';
import type { DownloadJob, DownloadsState, Selection } from '@/core/downloads';
import { EngineError, type Post, type VideoMedia } from '@/engine';
import { createMockClient } from '@/engine/mock';
import { mockSaveFailure, offMockFailHost } from '@/engine/mock-marks';

// --- Native module stand-ins -------------------------------------------------------------------

type NetworkListener = (state: { isConnected: boolean; isInternetReachable: boolean }) => void;

const env = vi.hoisted(() => ({
  platform: 'android' as 'android' | 'ios',
  mock: false,
  appState: 'active',
  offline: false,
  appStateListeners: new Set<(state: string) => void>(),
  networkListeners: new Set<(state: { isConnected: boolean; isInternetReachable: boolean }) => void>(),
  clearCookies: vi.fn(),
}));
const mocks = vi.hoisted(() => ({
  downloadFile: vi.fn(),
  saveToPhotos: vi.fn(),
  getPhotosAccess: vi.fn(),
  getPost: vi.fn(),
  withFileSizes: vi.fn(),
  checkOffline: vi.fn(),
  offlineWithin: vi.fn(),
}));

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
  Networking: { clearCookies: env.clearCookies },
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
  xClient: {
    getPost: (id: string, options?: unknown) => mocks.getPost(id, options),
    withFileSizes: (post: unknown, signal?: AbortSignal) => mocks.withFileSizes(post, signal),
  },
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
const { useDownloads, batchJobs } = downloads;
const { timings } = await import('@/core/timings');

// --- Helpers ----------------------------------------------------------------------------------

const client = createMockClient({ latencyMs: 0 });
let video: Post;
let photos: Post;
let mixed: Post;
let four: Post;

const MB = 1_000_000;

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

const downloadsFolder = () => new fs.Directory(fs.Paths.cache, 'downloads');
const isIn = (folder: { uri: string }, uri: string | undefined) => !!uri && uri.startsWith(folder.uri.replace(/\/?$/, '/'));
const exists = (uri: string | undefined) => !!uri && fs.readFile(uri) !== undefined;
/** Where earlier versions kept their job records. */
const recordsFile = () => new fs.File(fs.Paths.document, 'transfers.json').uri;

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

/** The batch's jobs, once none of them waits for its turn or runs. */
async function settle(batchId: string | undefined) {
  if (!batchId) throw new Error('no batch');
  await vi.waitFor(
    () => {
      const jobs = batchJobs(batchId);
      expect(jobs.length).toBeGreaterThan(0);
      expect(jobs.filter((job) => job.status === 'queued' || job.status === 'downloading' || job.status === 'saving')).toEqual([]);
    },
    { timeout: 3000 },
  );
  return batchJobs(batchId);
}

const jobOf = (jobId: string) => useDownloads.getState().jobs[jobId] as DownloadJob;

function save(post: Post, selections: Selection[] = [{ media: post.media[0] as Selection['media'] }]): string {
  const batchId = useDownloads.getState().start(post, selections);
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
};

const closers: (() => void)[] = [];

/**
 * Starts the app again over the same files (9.7), as after the app was killed: fresh modules, `initDownloads`, then
 * `beforeFirstFrame`, then the cleanup after the first frame. The earlier "launch" is left as it was, untouched.
 */
async function launch(beforeFirstFrame?: (app: App) => void): Promise<App> {
  vi.resetModules();
  const before = { network: new Set(env.networkListeners), app: new Set(env.appStateListeners) };
  const app: App = {
    downloads: await import('@/core/downloads'),
  };
  app.downloads.initDownloads();
  beforeFirstFrame?.(app);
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
  // Started like the app.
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
  mocks.withFileSizes.mockReset().mockImplementation(async (post: Post) => post);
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
  it('downloads into a folder of its own, saves to Photos and keeps the file there for Share', async () => {
    const [job] = await settle(save(video));

    expect(job).toMatchObject({ status: 'done', stage: 'save', savedToPhotos: true, attempts: 1, bytesWritten: 1000 });
    // Caches/downloads/<job>-<attempt>/, where it stays while the batch can be shared.
    const { destination } = mocks.downloadFile.mock.calls[0][0] as DownloadRequest;
    expect(destination).toBe(new fs.File(fs.Paths.cache, 'downloads', `${job.id}-1`, job.fileName).uri);
    expect(job.fileUri).toBe(destination);
    expect(exists(destination)).toBe(true);
    expect(mocks.saveToPhotos).toHaveBeenCalledWith(job.fileUri, { sourceUrl: job.url });
    expect(downloads.shareJob([job])).toBe(job);
    // Nothing lands in documents: no copies of its own.
    expect(fs.filesIn(new fs.Directory(fs.Paths.document, 'library'))).toEqual([]);
  });

  it('uses the chosen quality', async () => {
    const media = video.media[0] as VideoMedia;
    const smallest = media.variants[media.variants.length - 1];
    const [job] = await settle(save(video, [{ media, variant: smallest }]));
    expect((mocks.downloadFile.mock.calls[0][0] as DownloadRequest).url).toBe(smallest.url);
    expect(job.variant?.label).toBe(smallest.label);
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
    const second = useDownloads.getState().start(photos, [{ media: photos.media[0] }]);
    expect(second).toBe(first);
    expect(Object.keys(useDownloads.getState().jobs)).toHaveLength(1);
  });

  it('knows the same file when another source writes its address without the tag', async () => {
    mocks.downloadFile.mockImplementation(endlessDownload());
    const media = video.media[0] as VideoMedia;
    const from = (query: string) => {
      const variants = media.variants.map((variant) => ({ ...variant, url: `${variant.url.split('?')[0]}${query}` }));
      return { ...video, media: [{ ...media, variants }] };
    };
    expect(save(from(''))).toBe(save(from('?tag=14')));
    expect(Object.keys(useDownloads.getState().jobs)).toHaveLength(1);
  });

  it('saves photos without a quality', async () => {
    const jobs = await settle(save(photos, all(photos)));
    expect(jobs.map((job) => job.status)).toEqual(['done', 'done']);
    expect(jobs[0].variant).toBeUndefined();
    expect(mocks.saveToPhotos).toHaveBeenCalledTimes(2);
    expect(jobs.every((job) => isIn(downloadsFolder(), job.fileUri) && exists(job.fileUri))).toBe(true);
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
    expect(mocks.saveToPhotos).not.toHaveBeenCalled();
    expect(fs.filesIn(downloadsFolder())).toEqual([]);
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
    expect(mocks.saveToPhotos).toHaveBeenCalledTimes(1);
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
    expect(mocks.saveToPhotos).not.toHaveBeenCalled();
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
    expect(mocks.saveToPhotos).toHaveBeenCalledTimes(1);
    // Still online: a new download runs at once.
    const next = save(photos);
    expect((await settle(next))[0].status).toBe('done');
  });

  it('cancels queued jobs without starting them, and leaves them out of the outcome', async () => {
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
    expect(jobOf(first.id)).toMatchObject({ status: 'paused', pauseReason: 'cancel' });
    expect(downloads.isHeld(jobOf(first.id))).toBe(true);
    // The slot is free right away: the third item starts.
    const thirdTask = await taskFor(third);
    await vi.waitFor(() => expect(jobOf(first.id).keptBytes).toBe(400));
    expect(firstTask.state).toBe('paused');
    expect(exists(firstTask.target.uri)).toBe(true);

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
    mocks.downloadFile.mockImplementation((request: DownloadRequest) => {
      if (request.url === (four.media[0] as VideoMedia).variants[0].url) return succeedingDownload(10)(request);
      return endlessDownload()(request);
    });
    const batchId = save(four, all(four));
    await vi.waitFor(() => expect(batchJobs(batchId).map((job) => job.status)).toEqual(['done', 'downloading', 'downloading', 'queued']));

    expect(useDownloads.getState().pauseBatch(batchId)).toEqual({ canceled: 3, saved: 1 });
    expect(batchJobs(batchId).map((job) => job.status)).toEqual(['done', 'paused', 'paused', 'paused']);
    useDownloads.getState().cancelBatch(batchId);
    const jobs = batchJobs(batchId);
    expect(jobs.map((job) => job.status)).toEqual(['done', 'cancelled', 'cancelled', 'cancelled']);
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
    expect(mocks.saveToPhotos).toHaveBeenCalledTimes(2);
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
    expect(mocks.saveToPhotos).toHaveBeenCalledTimes(1);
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
    const [lowJob] = await settle(small);
    highTask.finish(3000);
    const [highJob] = await settle(best);

    expect(highJob.fileUri).not.toBe(lowJob.fileUri);
    expect(fs.readFile(highJob.fileUri as string)).toHaveLength(3000);
    expect(fs.readFile(lowJob.fileUri as string)).toHaveLength(1000);
    expect(mocks.saveToPhotos.mock.calls.map(([uri]) => uri)).toEqual([lowJob.fileUri, highJob.fileUri]);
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

  it('gives up on a download without bytes, though the other one gets some', async () => {
    vi.useFakeTimers();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(photos, all(photos));
    const [busy, quiet] = batchJobs(batchId);
    const task = await taskFor(busy);
    await taskFor(quiet);
    for (let seconds = 0; seconds <= timings.stallFail / 1000; seconds++) {
      task.progress(seconds, 1000);
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(jobOf(quiet.id)).toMatchObject({ status: 'failed', error: { detail: 'stalled' } });
    expect(jobOf(busy.id).status).toBe('downloading');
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
      // The fill moves backward and counts up again (9.6), and reads as downloading, not "Waiting for the file…".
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

  it('stays the item it was when the fresh post leaves out another one before it', async () => {
    const first = video.media[0] as VideoMedia;
    const second: VideoMedia = { ...first, key: `${video.id}:2`, index: 2, mediaId: 'second' };
    mocks.getPost.mockResolvedValueOnce({ ...video, media: [{ ...second, key: `${video.id}:1`, index: 1 }] });
    mocks.downloadFile.mockImplementationOnce(async () =>
      failedOutcome(new EngineError('download_failed', 'The download stopped', { detail: 'HTTP 403', status: 403 })),
    );
    const [job] = await settle(save({ ...video, media: [first, second] }, [{ media: second, variant: second.variants[0] }]));
    expect(job).toMatchObject({ status: 'done', media: { key: `${video.id}:2`, index: 2, mediaId: 'second' } });
  });

  it('takes the closest lower quality when the fresh post no longer has the chosen one', async () => {
    const media = video.media[0] as VideoMedia;
    mocks.getPost.mockResolvedValueOnce({ ...video, media: [{ ...media, variants: media.variants.slice(1) }] });
    mocks.downloadFile.mockImplementationOnce(async () =>
      failedOutcome(new EngineError('download_failed', 'The download stopped', { detail: 'HTTP 403', status: 403 })),
    );
    const [job] = await settle(save(video));
    expect(job).toMatchObject({ status: 'done', variant: { label: '720p' }, url: media.variants[1].url });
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
    const need = downloads.spaceNeeded(best().bytes as number);
    expect(job).toMatchObject({ status: 'failed', stage: 'download', error: { code: 'storage_full' } });
    expect(job.error?.space).toMatchObject({ free: 100 * MB, need, fits: false, shortfall: Math.ceil(need - 100 * MB) });
    expect(job.error?.space?.smaller?.label).toBe('720p');
    expect(mocks.downloadFile).not.toHaveBeenCalled();
    expect(downloads.spaceNeeded(0)).toBe(downloads.SPACE_MARGIN_BYTES);
  });

  it('says how much to free when only the download could tell how big the file is', async () => {
    fs.disk().freeSpace = 100 * MB;
    const media = video.media[0] as VideoMedia;
    const unknown = { ...video, media: [{ ...media, variants: [{ ...media.variants[0], bytes: undefined }] }] };
    mocks.downloadFile.mockImplementation(async ({ onProgress }: DownloadRequest) => {
      onProgress({ bytesWritten: 1, totalBytes: 187 * MB });
      return failedOutcome(new EngineError('storage_full', 'Not enough storage', { detail: 'ENOSPC' }));
    });
    const [job] = await settle(save(unknown));
    expect(job.error).toMatchObject({ code: 'storage_full', space: { fits: false, need: downloads.spaceNeeded(187 * MB) } });
  });

  it('checks again when a refused link is replaced by a bigger file', async () => {
    fs.disk().freeSpace = 100 * MB;
    const media = video.media[0] as VideoMedia;
    // The only source that answers has the best quality alone, which doesn't fit. Posts come without the sizes.
    const [best] = media.variants;
    mocks.getPost.mockResolvedValue({ ...video, media: [{ ...media, variants: [{ ...best, bytes: undefined }] }] });
    mocks.withFileSizes.mockImplementation(async (post: Post) => ({ ...post, media: [{ ...post.media[0], variants: [best] }] }));
    mocks.downloadFile.mockResolvedValue(
      failedOutcome(new EngineError('download_failed', 'The download stopped', { detail: 'HTTP 403', status: 403 })),
    );
    const [job] = await settle(save(video, [{ media, variant: media.variants.at(-1) }]));
    expect(job).toMatchObject({ status: 'failed', error: { code: 'storage_full', space: { fits: false } } });
    expect(mocks.downloadFile).toHaveBeenCalledTimes(1);
  });

  it('counts with sizes that come after Save: for the progress, and the check of what still waits', async () => {
    mocks.downloadFile.mockImplementation(endlessDownload());
    const media = (post: Post, bytes: boolean) =>
      post.media.map((item) => {
        if (item.type !== 'video') return item;
        return { ...item, variants: item.variants.map((variant) => (bytes ? variant : { ...variant, bytes: undefined })) };
      });
    const unsized = { ...four, media: media(four, false) };
    const batchId = save(unsized, all(unsized));
    await tick();
    const jobs = () => downloads.jobsOf(useDownloads.getState(), batchId);
    expect(jobs().map(downloads.jobSize)).toEqual([undefined, undefined, undefined, undefined]);
    const progress = jobs().map(({ status, bytesWritten }) => [status, bytesWritten]);

    useDownloads.getState().learnSizes(batchId, four);
    const sizes = four.media.map((item) => (item as VideoMedia).variants[0].bytes);
    expect(jobs().map(downloads.jobSize)).toEqual(sizes);
    // "Save smaller version" needs the other qualities' sizes too.
    expect((jobs()[3].media as VideoMedia).variants.every(({ bytes }) => bytes !== undefined)).toBe(true);
    expect(jobs().map(({ status, bytesWritten }) => [status, bytesWritten])).toEqual(progress);
  });

  it('offers a smaller version once its size is known, also after the notice is there', async () => {
    fs.disk().freeSpace = 100 * MB;
    const media = video.media[0] as VideoMedia;
    const [first, ...others] = media.variants;
    // Only the best quality's size has come when Save is tapped.
    const early = { ...video, media: [{ ...media, variants: [first, ...others.map((variant) => ({ ...variant, bytes: undefined }))] }] };
    const batchId = save(early);
    const [failed] = await settle(batchId);
    expect(failed.error).toMatchObject({ code: 'storage_full', space: { fits: false, smaller: undefined } });

    useDownloads.getState().learnSizes(batchId, video);
    await tick();
    expect(jobOf(failed.id).error?.space).toMatchObject({ fits: false, smaller: { label: '720p' } });
  });

  it('5005: about 145 MB short, Save in 360p starts the smaller file and drops the bigger one', async () => {
    env.mock = true;
    const scenario = await client.getPost('5005');
    const [failed] = await settle(save(scenario));
    const need = downloads.spaceNeeded(best().bytes as number);
    expect(failed.error?.space).toMatchObject({ free: 70 * MB, fits: false, shortfall: Math.ceil(need - 70 * MB) });
    expect(Math.round((failed.error?.space?.shortfall ?? 0) / MB)).toBe(145);
    expect(failed.error?.space?.smaller?.label).toBe('360p');

    const smaller = useDownloads.getState().saveSmaller(failed.id) as string;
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
    const sizes = four.media.map((media) => (media as VideoMedia).variants[0].bytes as number);
    expect(downloads.batchSpace(jobs)?.need).toBeCloseTo(downloads.spaceNeeded(sizes.reduce((sum, size) => sum + size, 0)));
  });

  it.each(['android', 'ios'] as const)('stops an item, too, that is still checking the space (%s)', async (os) => {
    if (os === 'ios') onIos();
    fs.disk().freeSpace = 200 * MB;
    const sized = (index: number, bytes: number) => {
      const media = four.media[index] as VideoMedia;
      const variant = { ...media.variants[0], bytes };
      return { media: { ...media, variants: [variant] }, variant };
    };
    // The first one doesn't fit, the second would.
    const batchId = save(four, [sized(0, 500 * MB), sized(1, 10 * MB)]);
    await settle(batchId);
    await tick();
    expect(batchJobs(batchId).map((job) => [job.status, job.error?.code])).toEqual([
      ['failed', 'storage_full'],
      ['failed', 'storage_full'],
    ]);
    expect(mocks.downloadFile).not.toHaveBeenCalled();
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

  it('keeps the file when the save fails, for Share, and Retry reuses it', async () => {
    vi.useFakeTimers();
    mocks.saveToPhotos.mockRejectedValue(new EngineError('save_failed', "Couldn't save to Photos"));
    const batchId = save(video);
    await vi.advanceTimersByTimeAsync(1000);
    const [failed] = batchJobs(batchId);
    expect(failed).toMatchObject({ status: 'failed', stage: 'save', savedToPhotos: false, error: { code: 'save_failed' } });
    expect(mocks.saveToPhotos).toHaveBeenCalledTimes(2);
    expect(isIn(downloadsFolder(), failed.fileUri)).toBe(true);
    expect(exists(failed.fileUri)).toBe(true);
    expect(downloads.shareJob([failed])).toBe(failed);
    expect(downloads.keptShare(failed)).toBe(1);
    expect(downloads.batchOutcome([failed]).failedWhile).toBe('save');

    mocks.saveToPhotos.mockReset().mockResolvedValue(undefined);
    useDownloads.getState().retry(failed.id);
    await vi.advanceTimersByTimeAsync(0);
    expect(batchJobs(batchId)[0]).toMatchObject({ status: 'done', savedToPhotos: true, fileUri: failed.fileUri });
    expect(mocks.downloadFile).toHaveBeenCalledTimes(1);
    expect(mocks.saveToPhotos).toHaveBeenCalledWith(failed.fileUri, { sourceUrl: failed.url });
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
    // The downloaded item can still be shared.
    expect(downloads.shareJob(jobs)?.id).toBe(jobs[0].id);
    expect(exists(jobs[0].fileUri)).toBe(true);

    // Back from the system settings, still off: nothing happens.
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
    expect(job).toMatchObject({ status: 'done', savedToPhotos: true, fileUri: failed.fileUri });
    expect(mocks.downloadFile).toHaveBeenCalledTimes(1);
  });

  it('a batch with one failure has counts for its notice, and Retry runs only the failed item', async () => {
    const failingUrl = (four.media[2] as VideoMedia).variants[0].url;
    mocks.downloadFile.mockImplementation((request: DownloadRequest) =>
      request.url === failingUrl
        ? Promise.resolve(failedOutcome(new EngineError('download_failed', 'The download stopped', { detail: 'HTTP 500', status: 500 })))
        : succeedingDownload()(request),
    );
    const batchId = save(four, all(four));
    const jobs = await settle(batchId);
    expect(jobs.map((job) => job.status)).toEqual(['done', 'done', 'failed', 'done']);
    expect(downloads.batchOutcome(jobs)).toEqual({ saved: 3, failed: 1, total: 4, failedWhile: 'download' });

    mocks.downloadFile.mockImplementation(succeedingDownload());
    useDownloads.getState().retryBatch(batchId);
    const retried = await settle(batchId);
    expect(retried.map((job) => job.status)).toEqual(['done', 'done', 'done', 'done']);
    expect(mocks.downloadFile).toHaveBeenCalledTimes(5);
  });

  it("a row's Retry runs that item alone, and does nothing for a saved one (8.8)", async () => {
    const failing = new Set([(four.media[1] as VideoMedia).variants[0].url, (four.media[2] as VideoMedia).variants[0].url]);
    mocks.downloadFile.mockImplementation((request: DownloadRequest) =>
      failing.has(request.url)
        ? Promise.resolve(failedOutcome(new EngineError('download_failed', 'The download stopped', { detail: 'HTTP 500', status: 500 })))
        : succeedingDownload()(request),
    );
    const batchId = save(four, all(four));
    const jobs = await settle(batchId);
    expect(jobs.map((job) => job.status)).toEqual(['done', 'failed', 'failed', 'done']);

    mocks.downloadFile.mockImplementation(succeedingDownload());
    useDownloads.getState().retry(jobs[0].id);
    useDownloads.getState().retry(jobs[2].id);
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
  });
});

describe('dismiss and the Save screen', () => {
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

    useDownloads.getState().setScreenBatch(batchId);
    useDownloads.getState().dismiss(batchId);
    expect(useDownloads.getState().batches[batchId]).toMatchObject({ dismissed: true });
    expect(jobOf(failed.id).keptBytes).toBe(400);
    expect(exists(failed.partialUri)).toBe(true);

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
});

describe('leaving the app during a download (9.5, 9.7)', () => {
  /**
   * The system suspends the app for `ms`: the clock goes on, but no timer runs and no progress arrives. On the way back
   * the overdue timers run before the app is `active` on iOS, and after that on Android.
   */
  async function suspendFor(ms: number) {
    const ios = env.platform === 'ios';
    if (ios) setAppState('inactive');
    setAppState('background');
    vi.setSystemTime(Date.now() + ms);
    if (!ios) setAppState('active');
    await vi.advanceTimersByTimeAsync(1000);
    if (ios) setAppState('active');
    await vi.advanceTimersByTimeAsync(0);
  }

  it.each([
    ['iOS', 25_000],
    ['iOS', 60_000],
    ['iOS', 600_000],
    ['Android', 25_000],
    ['Android', 60_000],
    ['Android', 600_000],
  ])('%s: goes on with a download after %i ms away', async (platform, ms) => {
    if (platform === 'iOS') onIos();
    vi.useFakeTimers();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    const task = await taskFor(job);
    task.progress(400, 1000);
    await suspendFor(ms);
    // Neither a failure, nor a pause and resume that nothing needed.
    expect(jobOf(job.id)).toMatchObject({ status: 'downloading', bytesWritten: 400 });
    expect(downloads.rowState(jobOf(job.id))).toBe('downloading');
    expect(fs.disk().downloads).toHaveLength(1);

    // iOS reports what came meanwhile.
    task.progress(900, 1000);
    task.finish(1000);
    expect((await settle(batchId))[0]).toMatchObject({ status: 'done', savedToPhotos: true });
  });

  it('iOS: tries a connection that keeps failing again only once while the app runs in the background', async () => {
    onIos();
    vi.useFakeTimers();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const [job] = batchJobs(save(video));
    setAppState('background');
    for (const nth of [1, 2]) {
      const task = await taskFor(job, nth);
      // Long enough for checkStall(), which runs once a second.
      await vi.advanceTimersByTimeAsync(1200);
      task.fail('Unable to download a file: The network connection was lost.');
      await vi.advanceTimersByTimeAsync(1000 + timings.silentRetry);
    }
    expect(jobOf(job.id)).toMatchObject({ status: 'failed', error: { code: 'download_failed' } });
    expect(fs.disk().downloads).toHaveLength(2);
  });

  it('Android: resumes after each return when leaving the app cut the connection', async () => {
    vi.useFakeTimers();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    let task = await taskFor(job);
    for (const [times, bytes] of [
      [1, 400],
      [2, 600],
    ] as const) {
      task.progress(bytes, 1000);
      setAppState('background');
      task.fail('Unable to download a file: Software caused connection abort');
      vi.setSystemTime(Date.now() + 60_000);
      setAppState('active');
      await vi.advanceTimersByTimeAsync(1000 + timings.silentRetry);
      task = await taskFor(job, times + 1);
      expect(task.operations).toEqual([{ kind: 'resume', offset: bytes }]);
    }
    task.finish(1000);
    expect((await settle(batchId))[0]).toMatchObject({ status: 'done', savedToPhotos: true });
  });

  it.each(['iOS', 'Android'])(
    '%s: starts the waits over on each return: a silent resume after 20 s, a failure after 40 s',
    async (platform) => {
      if (platform === 'iOS') onIos();
      vi.useFakeTimers();
      mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
      const batchId = save(video);
      const [job] = batchJobs(batchId);
      (await taskFor(job)).progress(400, 1000);
      for (const resumes of [1, 2]) {
        await suspendFor(60_000);
        expect(downloads.rowState(jobOf(job.id))).toBe('downloading');
        await vi.advanceTimersByTimeAsync(timings.stall);
        expect(downloads.rowState(jobOf(job.id))).toBe('stalled');
        // Checked once a second, so it can come a second late.
        await vi.advanceTimersByTimeAsync(timings.stallResume - timings.stall + 1000);
        expect(fs.disk().downloads).toHaveLength(1 + resumes);
      }
      await vi.advanceTimersByTimeAsync(timings.stallFail - timings.stallResume);
      expect(jobOf(job.id)).toMatchObject({ status: 'failed', error: { detail: 'stalled' } });
      expect(fs.disk().downloads).toHaveLength(3);
    },
  );

  it('still reads "Starting…" after a return when no byte has come yet', async () => {
    onIos();
    vi.useFakeTimers();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const [job] = batchJobs(save(video));
    await taskFor(job);
    await suspendFor(60_000);
    await vi.advanceTimersByTimeAsync(timings.stall + 1000);
    expect(downloads.rowState(jobOf(job.id))).toBe('downloading');
  });

  it("doesn't take a download for stalled that waits for iOS while others get bytes, but does when none gets any", async () => {
    onIos();
    vi.useFakeTimers();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(four, all(four));
    const [first] = await Promise.all(batchJobs(batchId).map((job) => taskFor(job)));
    for (let seconds = 1; seconds <= 60; seconds++) {
      first.progress(seconds, 1000);
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(batchJobs(batchId).map((job) => job.status)).toEqual(['downloading', 'downloading', 'downloading', 'downloading']);
    expect(fs.disk().downloads).toHaveLength(4);

    await vi.advanceTimersByTimeAsync(timings.stallFail + 1000);
    expect(batchJobs(batchId).map((job) => job.error?.detail)).toEqual(['stalled', 'stalled', 'stalled', 'stalled']);
  });

  it('leaves the download to iOS for as long as the app runs in the background', async () => {
    onIos();
    vi.useFakeTimers();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    (await taskFor(job)).progress(400, 1000);
    setAppState('inactive');
    setAppState('background');
    await vi.advanceTimersByTimeAsync(2 * timings.stallFail);
    expect(jobOf(job.id).status).toBe('downloading');
    expect(fs.disk().downloads).toHaveLength(1);
  });

  it('iOS: gets everything at once, because it may put off what an app starts in the background', async () => {
    onIos();
    mocks.downloadFile.mockImplementation(endlessDownload());
    const batches = [save(four, all(four)), save(photos)];
    await tick();
    expect(batches.flatMap((batchId) => batchJobs(batchId).map((job) => job.status))).toEqual(Array(5).fill('downloading'));
  });

  it('Android: gets two at a time, also when the app is left', async () => {
    mocks.downloadFile.mockImplementation(endlessDownload());
    const batchId = save(four, all(four));
    await tick();
    setAppState('background');
    await tick();
    expect(batchJobs(batchId).map((job) => job.status)).toEqual(['downloading', 'downloading', 'queued', 'queued']);
  });

  it('saves what finished meanwhile at once on return, however many others still run', async () => {
    onIos();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(four, all(four));
    setAppState('inactive');
    const [first, ...others] = await Promise.all(batchJobs(batchId).map((job) => taskFor(job)));
    setAppState('background');
    first.finish(1000);
    await vi.waitFor(() => expect(batchJobs(batchId)[0].status).toBe('ready'));

    setAppState('active');
    await vi.waitFor(() => expect(batchJobs(batchId)[0].status).toBe('done'));
    expect(batchJobs(batchId).map((job) => job.status)).toEqual(['done', 'downloading', 'downloading', 'downloading']);
    for (const task of others) task.finish(1000);
    expect((await settle(batchId)).map((job) => job.status)).toEqual(['done', 'done', 'done', 'done']);
  });

  /** Two items that download, with room for them, but not for one more beside them. */
  async function fillUp() {
    onIos();
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    fs.disk().freeSpace = 55 * MB;
    const running = batchJobs(save(four, all(four).slice(0, 2)));
    return { running, tasks: await Promise.all(running.map((job) => taskFor(job))) };
  }

  it("leaves waiting what doesn't fit beside the others, instead of stopping for space", async () => {
    const { tasks } = await fillUp();
    const batchId = save(four, all(four).slice(2));
    await tick();
    expect(batchJobs(batchId).map((job) => job.status)).toEqual(['queued', 'queued']);
    expect(fs.disk().downloads).toHaveLength(2);

    for (const task of tasks) task.finish(1000);
    for (const job of batchJobs(batchId)) (await taskFor(job)).finish(1000);
    expect((await settle(batchId)).map((job) => job.status)).toEqual(['done', 'done']);
  });

  it('leaves it waiting, too, when the phone was offline first', async () => {
    const { running } = await fillUp();
    goOffline();
    const batchId = save(four, all(four).slice(2));
    await tick();
    expect(batchJobs(batchId).map((job) => job.pauseReason)).toEqual(['offline', 'offline']);
    goOnline();
    await Promise.all(running.map((job) => taskFor(job, 2)));
    expect(batchJobs(batchId).map((job) => job.status)).toEqual(['queued', 'queued']);
  });

  it('keeps a cancel that comes while the space is checked', async () => {
    await fillUp();
    const batchId = save(four, all(four).slice(2));
    const [canceled, other] = batchJobs(batchId);
    useDownloads.getState().pause(canceled.id);
    await tick();
    expect(downloads.isHeld(jobOf(canceled.id))).toBe(true);
    expect(jobOf(other.id).status).toBe('queued');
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
    expect(isIn(downloadsFolder(), jobOf(job.id).fileUri)).toBe(true);
    expect(exists(jobOf(job.id).fileUri)).toBe(true);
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

    useDownloads.getState().saveReady(batchJobs(batchId)[0].id);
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
    for (const job of batchJobs(first)) useDownloads.getState().saveReady(job.id);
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

    // Access granted in the system settings: each file saves once.
    mocks.saveToPhotos.mockReset().mockResolvedValue(undefined);
    setAppState('background');
    setAppState('active');
    await vi.waitFor(() => expect(mocks.saveToPhotos).toHaveBeenCalledTimes(3));
    await settle(first);
    await settle(second);
    expect(new Set(mocks.saveToPhotos.mock.calls.map(([, options]) => (options as { sourceUrl: string }).sourceUrl)).size).toBe(3);
    expect([...batchJobs(first), ...batchJobs(second)].filter((job) => job.status === 'done')).toHaveLength(3);
  });
});

describe('files kept for Share (6.17, 9.7)', () => {
  it('keeps every finished file while the app runs, however many saves follow and whatever the Save screen shows', async () => {
    const first = save(photos, [{ media: photos.media[0] }]);
    const [oldest] = await settle(first);
    useDownloads.getState().setScreenBatch(first);
    const later: DownloadJob[] = [];
    for (let n = 0; n < 11; n++) later.push(...(await settle(save(photos, [{ media: photos.media[0] }]))));
    useDownloads.getState().setScreenBatch(later[10]?.batchId);

    expect(exists(oldest.fileUri)).toBe(true);
    expect(downloads.shareJob([jobOf(oldest.id)])?.fileUri).toBe(oldest.fileUri);
    expect(later.every((job) => exists(job.fileUri))).toBe(true);
  });

  it('lets a file go once its row has left the list for good, and Share has none then', async () => {
    const [done] = await settle(save(video));
    useDownloads.getState().releaseFiles([done.id]);
    expect(exists(done.fileUri)).toBe(false);
    expect(new fs.Directory(fs.Paths.cache, 'downloads', `${done.id}-1`).exists).toBe(false);
    expect(jobOf(done.id)).toMatchObject({ status: 'done', savedToPhotos: true, fileUri: undefined });
    expect(downloads.shareJob([jobOf(done.id)])).toBeUndefined();
  });

  it("a failed save's file goes with its row, so a retry downloads again", async () => {
    mocks.saveToPhotos.mockRejectedValue(new EngineError('permission_denied', 'Photos access is off', { detail: 'blocked' }));
    const [failed] = await settle(save(video));
    expect(failed).toMatchObject({ status: 'failed', stage: 'save' });
    expect(exists(failed.fileUri)).toBe(true);
    useDownloads.getState().releaseFiles([failed.id]);
    expect(exists(failed.fileUri)).toBe(false);
    expect(jobOf(failed.id)).toMatchObject({ status: 'failed', stage: 'download', fileUri: undefined });

    mocks.saveToPhotos.mockReset().mockResolvedValue(undefined);
    useDownloads.getState().retry(failed.id);
    await settle(failed.batchId);
    expect(jobOf(failed.id).status).toBe('done');
    expect(mocks.downloadFile).toHaveBeenCalledTimes(2);
  });

  it('does not run a removed save again once Photos access is on', async () => {
    mocks.saveToPhotos.mockRejectedValueOnce(new EngineError('permission_denied', 'Photos access is off', { detail: 'blocked' }));
    mocks.getPhotosAccess.mockResolvedValue('blocked');
    const [failed] = await settle(save(video));
    expect(failed).toMatchObject({ status: 'failed', error: { code: 'permission_denied' } });
    useDownloads.getState().releaseFiles([failed.id]);
    expect(jobOf(failed.id).removed).toBe(true);

    mocks.getPhotosAccess.mockResolvedValue('granted');
    setAppState('background');
    setAppState('active');
    for (let i = 0; i < 5; i++) await tick();
    expect(jobOf(failed.id).status).toBe('failed');
    expect(mocks.downloadFile).toHaveBeenCalledTimes(1);

    // Retry clears the mark.
    mocks.saveToPhotos.mockResolvedValue(undefined);
    useDownloads.getState().retry(failed.id);
    await settle(failed.batchId);
    expect(jobOf(failed.id)).toMatchObject({ status: 'done', removed: undefined });
  });

  it('leaves a job that runs again, or waits to be saved, with its files', async () => {
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    const task = await taskFor(job);
    task.progress(400, 1000);
    const running = jobOf(job.id);
    useDownloads.getState().releaseFiles([job.id]);
    expect(jobOf(job.id)).toBe(running);
    task.finish(1000);
    const [done] = await settle(batchId);
    expect(exists(done.fileUri)).toBe(true);

    onIos();
    mocks.downloadFile.mockImplementation(succeedingDownload());
    mocks.getPhotosAccess.mockResolvedValue('undetermined');
    env.appState = 'background';
    const waiting = save(photos, [{ media: photos.media[0] }]);
    await vi.waitFor(() => expect(batchJobs(waiting)[0].status).toBe('ready'));
    const [ready] = batchJobs(waiting);
    useDownloads.getState().releaseFiles([ready.id]);
    expect(jobOf(ready.id)).toBe(ready);
    expect(exists(ready.fileUri)).toBe(true);
  });
});

describe('launch: nothing about downloads outlives the app (9.7)', () => {
  it('what earlier versions kept goes at launch: the Library and the job records', async () => {
    const copy = new fs.File(fs.Paths.document, 'library', 'clip.mp4').uri;
    const index = new fs.File(fs.Paths.document, 'xvideo-library.json').uri;
    const temp = new fs.File(fs.Paths.document, 'transfers.json.tmp').uri;
    for (const uri of [copy, index, recordsFile(), temp]) fs.writeFile(uri, '{}');
    await launch();
    for (const uri of [copy, index, recordsFile(), temp]) expect(exists(uri)).toBe(false);
  });

  it('deletes the cookies iOS kept, at launch and each time the app is left', async () => {
    onIos();
    env.clearCookies.mockClear();
    await launch();
    expect(env.clearCookies).toHaveBeenCalledTimes(1);
    setAppState('inactive');
    expect(env.clearCookies).toHaveBeenCalledTimes(1);
    env.clearCookies.mockClear();
    setAppState('background');
    expect(env.clearCookies).toHaveBeenCalled();
  });

  it('writes nothing about the jobs while they run', async () => {
    mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
    const batchId = save(video);
    const [job] = batchJobs(batchId);
    const task = await taskFor(job);
    task.progress(400, 1000);
    useDownloads.getState().pause(job.id);
    useDownloads.getState().resume(job.id);
    (await taskFor(job, 2)).finish(1000);
    await settle(batchId);
    expect(fs.filesIn(fs.Paths.document)).toEqual([]);
  });

  it.each(['android', 'ios'] as const)(
    'a run the app was killed in is gone at the next launch: no rows, no files, nothing resumes (%s)',
    async (os) => {
      if (os === 'ios') onIos();
      const [done] = await settle(save(photos, [{ media: photos.media[0] }]));
      mocks.downloadFile.mockImplementation(realDownloader.downloadFile);
      const batchId = save(video);
      const [job] = batchJobs(batchId);
      (await taskFor(job)).progress(400, 1000);
      const stray = new fs.File(fs.Paths.cache, 'downloads', 'job-stray-1', 'old.mp4').uri;
      const loose = new fs.File(fs.Paths.cache, 'downloads', 'old.tmp').uri;
      fs.writeFile(stray, 'x');
      fs.writeFile(loose, 'x');
      expect(exists(done.fileUri)).toBe(true);
      const tasks = fs.disk().downloads.length;

      const app = await launch();
      const state = app.downloads.useDownloads.getState();
      expect(state.order).toEqual([]);
      expect(state.jobs).toEqual({});
      expect(fs.filesIn(downloadsFolder())).toEqual([]);
      expect([...fs.disk().dirs].filter((dir) => isIn(downloadsFolder(), dir))).toEqual([]);
      await tick();
      expect(fs.disk().downloads).toHaveLength(tasks);
      expect(mocks.saveToPhotos).toHaveBeenCalledTimes(1);
    },
  );

  it("keeps what this run's jobs hold, should one start before the first frame", async () => {
    const old = new fs.File(fs.Paths.cache, 'downloads', 'job-old-1', 'clip.mp4').uri;
    fs.writeFile(old, 'x');
    let batchId: string | undefined;
    const app = await launch((fresh) => {
      batchId = fresh.downloads.useDownloads.getState().start(video, [{ media: video.media[0] as Selection['media'] }]);
    });
    const [done] = await vi.waitFor(() => {
      const jobs = app.downloads.batchJobs(batchId as string);
      expect(jobs[0]?.status).toBe('done');
      return jobs;
    });
    expect(exists(done.fileUri)).toBe(true);
    expect(exists(old)).toBe(false);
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

  function stateOf(batches: { id: string; jobs: Partial<DownloadJob>[] }[]): DownloadsState {
    const state: DownloadsState = { jobs: {}, batches: {}, order: [] };
    for (const { id, jobs } of batches) {
      const list = jobs.map((overrides, index) => job({ id: `${id}-${index}`, batchId: id, ...overrides }));
      for (const item of list) state.jobs[item.id] = item;
      state.batches[id] = { id, post: video, jobIds: list.map((item) => item.id) };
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

  it('reads stalled after 2 s without bytes, and during a silent retry', () => {
    const now = 100_000;
    const running = job({ status: 'downloading', lastProgressAt: now });
    expect(downloads.isStalled(running, now + timings.stall - 1)).toBe(false);
    expect(downloads.isStalled(running, now + timings.stall)).toBe(true);
    expect(downloads.isStalled({ ...running, lastProgressAt: now + 10, retrying: true }, now + 10)).toBe(true);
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
      job({ status: 'cancelled' }),
      job({ status: 'ready' }),
    ];
    expect(rows.map((row) => downloads.rowState(row))).toEqual([
      'waiting',
      'downloading',
      'stalled',
      'paused',
      'saving',
      'saved',
      'failed',
      'canceled',
      'readyToSave',
    ]);
  });

  it("counts a batch's outcome without its cancelled items", () => {
    const done = job({ status: 'done' });
    const failed = job({ status: 'failed', error: { code: 'download_failed', message: 'x' } });
    const cancelled = job({ status: 'cancelled' });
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

  it('lists the batches in progress', () => {
    const state = stateOf([
      { id: 'live', jobs: [{ status: 'downloading' }, { status: 'paused', pauseReason: 'offline' }] },
      { id: 'ready', jobs: [{ status: 'ready' }] },
      { id: 'held', jobs: [{ status: 'paused', pauseReason: 'cancel' }] },
      { id: 'saved', jobs: [{ status: 'done' }, { status: 'cancelled' }] },
      { id: 'failed', jobs: [{ status: 'failed' }] },
      { id: 'cancelled', jobs: [{ status: 'cancelled' }] },
    ]);
    expect(downloads.inProgressBatchIds(state)).toEqual(['live']);
  });
});
