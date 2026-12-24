import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DownloadOutcome, DownloadProgress } from '@/core/downloader';
import { EngineError } from '@/engine';
import { MOCK_FAIL_HOST, MOCK_REFUSED_MARK, MOCK_SLOW_MARK, MOCK_STALL_MARK } from '@/engine/mock-marks';

const env = vi.hoisted(() => ({ platform: 'android' as 'android' | 'ios', mock: false }));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return env.platform;
    },
  },
}));
vi.mock('@/core/client', () => ({
  get isMockEngine() {
    return env.mock;
  },
}));
vi.mock('expo-file-system', () => import('@/core/__tests__/fake-file-system'));

const { Directory, disk, File, Paths, readFile, resetDisk } = await import('@/core/__tests__/fake-file-system');
const { downloadFile, mapDownloadError } = await import('@/core/downloader');

/** How expo-file-system 58 reports a failed download task on Android. */
const nativeError = (reason: string) =>
  new Error(`Call to function 'FileSystemDownloadTask.start' has been rejected.\n→ Caused by: Unable to download a file: ${reason}`);

const URL = 'https://video.twimg.com/clip.mp4';

interface Options {
  url?: string;
  controller?: AbortController;
  pause?: AbortController;
  resumeData?: string;
}

/** Starts a download into its folder and returns its fake native task. */
function start({ url = URL, controller = new AbortController(), pause, resumeData }: Options = {}) {
  const folder = new Directory(Paths.cache, 'downloads', 'job-1-1');
  folder.create({ intermediates: true, idempotent: true });
  const destination = new File(folder, 'clip.mp4').uri;
  const progress: DownloadProgress[] = [];
  const before = disk().downloads.length;
  const result = downloadFile({
    url,
    destination,
    signal: controller.signal,
    pause: pause?.signal,
    resumeData,
    onProgress: (update) => progress.push(update),
  });
  // Keeps the test runner from flagging a rejection before the test awaits it.
  result.catch(() => undefined);
  /** The native task of the operation started `index` operations after this call (0 = the first). */
  const task = async (index = 0) => {
    await vi.waitFor(() => expect(disk().downloads.length).toBeGreaterThan(before + index));
    return disk().downloads[before + index];
  };
  return { controller, destination, progress, result, task };
}

beforeEach(() => {
  env.platform = 'android';
  env.mock = false;
  resetDisk('android');
});

afterEach(() => {
  vi.useRealTimers();
});

function onIos() {
  env.platform = 'ios';
  resetDisk('ios');
}

describe('mapDownloadError', () => {
  const signal = new AbortController().signal;

  it.each([
    'Software caused connection abort',
    'Read error: ssl=0x7d3a2c1e88: I/O error during system call, Software caused connection abort',
    'stream was reset: CANCEL',
    'Connection reset',
    'The network connection was lost.',
  ])('treats a dropped connection (%s) as a failed download, not a cancel', (reason) => {
    const error = mapDownloadError(nativeError(reason), signal);
    expect(error.code).toBe('download_failed');
    expect(error.status).toBeUndefined();
    expect(error.detail).toContain(reason);
  });

  it('reads storage and HTTP failures', () => {
    expect(mapDownloadError(nativeError('No space left on device'), signal).code).toBe('storage_full');
    // iOS, when the finished file can't be put in place.
    const outOfSpace = 'You can’t save the file “clip.mp4” because the volume “Data” is out of space.';
    expect(mapDownloadError(nativeError(`Failed to move downloaded file: ${outOfSpace}`), signal).code).toBe('storage_full');
    expect(mapDownloadError(nativeError('HTTP 403'), signal)).toMatchObject({ code: 'download_failed', status: 403 });
    expect(mapDownloadError(new Error('server returned HTTP 410'), signal)).toMatchObject({ status: 410 });
  });

  it('only calls it cancelled when we cancelled', () => {
    const controller = new AbortController();
    controller.abort();
    expect(mapDownloadError(nativeError('Software caused connection abort'), controller.signal).code).toBe('cancelled');
  });
});

describe('downloadFile', () => {
  it('downloads with progress, then lets the native task go once acknowledged', async () => {
    const { destination, progress, result, task } = start();
    const native = await task();
    native.progress(500);
    native.finish(1000);
    const outcome = await result;
    expect(outcome).toMatchObject({ status: 'done', uri: destination, bytes: 1000 });
    expect(progress).toEqual([
      { bytesWritten: 500, totalBytes: undefined },
      { bytesWritten: 1000, totalBytes: 1000 },
    ]);
    expect(native.released).toBe(false);
    if (outcome.status === 'done') await outcome.acknowledge();
    expect(native.released).toBe(true);
  });

  it('acknowledges an iOS background download once the file is in place (9.7)', async () => {
    onIos();
    const { result, task } = start();
    const native = await task();
    native.finish(1000);
    const outcome = await result;
    expect(native.acknowledged).toBe(false);
    if (outcome.status !== 'done') throw new Error('expected a finished download');
    await outcome.acknowledge();
    await outcome.acknowledge();
    expect(native.acknowledged).toBe(true);
    expect(native.released).toBe(true);
  });

  it('Android: a dropped connection keeps the partial file, to resume from (8.7)', async () => {
    const { destination, result, task } = start();
    const native = await task();
    native.progress(400, 1000);
    native.fail('Software caused connection abort');
    const outcome = await result;
    expect(outcome).toMatchObject({ status: 'failed', kept: 400, resumeData: '400', error: { code: 'download_failed' } });
    expect(readFile(destination)).toHaveLength(400);
  });

  it('iOS: a dropped connection keeps nothing', async () => {
    onIos();
    const { destination, result, task } = start();
    const native = await task();
    native.progress(400, 1000);
    native.fail('The network connection was lost.');
    const outcome = await result;
    expect(outcome).toMatchObject({ status: 'failed', kept: 0, error: { code: 'download_failed' } });
    expect(outcome.status === 'failed' && outcome.resumeData).toBeFalsy();
    expect(readFile(destination)).toBeUndefined();
  });

  it('fails on an empty file', async () => {
    const { result, task } = start();
    (await task()).finish(0);
    expect(await result).toMatchObject({ status: 'failed', error: { code: 'download_failed', detail: 'empty file' } });
  });

  it("doesn't start once cancelled", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(start({ controller }).result).rejects.toBeInstanceOf(EngineError);
    expect(disk().downloads).toHaveLength(0);
  });
});

describe('pause and resume (9.6)', () => {
  it('Android: a pause resolves `paused` with the partial file, and resumes from its size with a Range request', async () => {
    const pause = new AbortController();
    const first = start({ pause });
    const native = await first.task();
    native.progress(400, 1000);
    pause.abort();
    const paused = await first.result;
    expect(paused).toEqual({ status: 'paused', kept: 400, resumeData: '400' });
    expect(native.state).toBe('paused');
    expect(native.released).toBe(true);

    const second = start({ resumeData: paused.status === 'paused' ? paused.resumeData : undefined });
    const resumed = await second.task();
    expect(resumed.operations).toEqual([{ kind: 'resume', offset: 400 }]);
    resumed.progress(700, 1000);
    resumed.finish(1000);
    expect(await second.result).toMatchObject({ status: 'done', bytes: 1000 });
    expect(readFile(second.destination)).toHaveLength(1000);
  });

  it('Android: resumes from the bytes on disk, never past them', async () => {
    const folder = new Directory(Paths.cache, 'downloads', 'job-1-1');
    folder.create({ intermediates: true, idempotent: true });
    disk().files.set(new File(folder, 'clip.mp4').uri, 'x'.repeat(300));
    const { task, result } = start({ resumeData: '900' });
    const native = await task();
    expect(native.operations).toEqual([{ kind: 'resume', offset: 300 }]);
    native.finish(1000);
    expect(await result).toMatchObject({ status: 'done', bytes: 1000 });
  });

  it('starts from 0 when the server answers 200 instead of 206', async () => {
    const folder = new Directory(Paths.cache, 'downloads', 'job-1-1');
    folder.create({ intermediates: true, idempotent: true });
    disk().files.set(new File(folder, 'clip.mp4').uri, 'y'.repeat(300));
    const { task, result, destination } = start({ resumeData: '300' });
    const native = await task();
    native.ignoreRange();
    native.finish(1000);
    expect(await result).toMatchObject({ status: 'done', bytes: 1000 });
    expect(readFile(destination)).toBe('x'.repeat(1000));
  });

  it('iOS: a pause keeps the resume data, and the resume continues it', async () => {
    onIos();
    const pause = new AbortController();
    const first = start({ pause });
    const native = await first.task();
    native.progress(400, 1000);
    pause.abort();
    const paused = await first.result;
    expect(paused).toEqual({ status: 'paused', kept: 400, resumeData: 'ios-resume:400' });

    const second = start({ resumeData: 'ios-resume:400' });
    const resumed = await second.task();
    expect(resumed.operations).toEqual([{ kind: 'resume', offset: 400 }]);
    resumed.finish(1000);
    expect(await second.result).toMatchObject({ status: 'done', bytes: 1000 });
  });

  it('iOS: a pause before the first byte keeps nothing to resume', async () => {
    onIos();
    const pause = new AbortController();
    const { result, task } = start({ pause });
    await task();
    pause.abort();
    expect(await result).toEqual({ status: 'paused', kept: 0, resumeData: undefined });
  });

  it('starts again from 0, once, when the resume data is refused', async () => {
    onIos();
    const { result, task } = start({ resumeData: 'garbage' });
    const refused = await task();
    expect(refused.operations).toEqual([{ kind: 'resume', offset: 0 }]);
    const fresh = await task(1);
    expect(fresh.operations).toEqual([{ kind: 'download', offset: 0 }]);
    fresh.finish(1000);
    expect(await result).toMatchObject({ status: 'done', bytes: 1000 });
  });

  it('iOS: starts again from 0, once, when the part iOS kept is gone, whatever it calls that', async () => {
    onIos();
    const { result, task } = start({ resumeData: 'ios-resume:400' });
    const gone = 'Unable to download a file: The operation couldn’t be completed. No such file or directory';
    (await task()).fail(gone);
    const fresh = await task(1);
    expect(fresh.operations).toEqual([{ kind: 'download', offset: 0 }]);
    fresh.fail(gone);
    expect(await result).toMatchObject({ status: 'failed', kept: 0, error: { code: 'download_failed' } });
    expect(disk().downloads).toHaveLength(2);
  });

  it("iOS: doesn't start again when the server refuses the resume, the phone is full, or bytes came before it failed", async () => {
    onIos();
    const refused = start({ resumeData: 'ios-resume:400' });
    (await refused.task()).fail('Unable to download a file: server returned HTTP 403');
    expect(await refused.result).toMatchObject({ status: 'failed', error: { status: 403 } });

    const full = start({ resumeData: 'ios-resume:400' });
    (await full.task()).fail('Unable to download a file: The operation couldn’t be completed. No space left on device');
    expect(await full.result).toMatchObject({ status: 'failed', error: { code: 'storage_full' } });

    const dropped = start({ resumeData: 'ios-resume:400' });
    const native = await dropped.task();
    native.progress(500, 1000);
    native.fail('Unable to download a file: The network connection was lost.');
    expect(await dropped.result).toMatchObject({ status: 'failed', kept: 0 });
    expect(disk().downloads).toHaveLength(3);
  });

  it('reports the status of a refused resume', async () => {
    const folder = new Directory(Paths.cache, 'downloads', 'job-1-1');
    folder.create({ intermediates: true, idempotent: true });
    disk().files.set(new File(folder, 'clip.mp4').uri, 'x'.repeat(300));
    const { result, task } = start({ resumeData: '300' });
    (await task()).fail('Unable to download a file: HTTP 403');
    expect(await result).toMatchObject({ status: 'failed', kept: 300, error: { code: 'download_failed', status: 403 } });
  });

  it("doesn't start when paused before it began", async () => {
    const pause = new AbortController();
    pause.abort();
    expect(await start({ pause }).result).toEqual({ status: 'paused', kept: 0, resumeData: undefined });
    expect(disk().downloads).toHaveLength(0);
  });
});

describe('cancelling a download', () => {
  it('settles at once even when the native task never does (Android)', async () => {
    disk().cancelMode = 'hang';
    const { controller, destination, progress, result, task } = start();
    const native = await task();
    native.progress(400, 1000);
    controller.abort();
    await expect(result).rejects.toMatchObject({ code: 'cancelled' });
    expect(native.cancelled).toBe(true);
    expect(native.settled).toBe(false);
    // The partial file goes right away; the task is still working, so it isn't released yet.
    expect(readFile(destination)).toBeUndefined();
    expect(native.released).toBe(false);

    // Whatever the task still does is ignored and cleaned up, and only then is it released.
    native.progress(700, 1000);
    native.finish(1000);
    await vi.waitFor(() => expect(native.released).toBe(true));
    expect(readFile(destination)).toBeUndefined();
    expect(progress).toEqual([{ bytesWritten: 400, totalBytes: 1000 }]);
  });

  it('is a cancel when the native task rejects too (iOS)', async () => {
    onIos();
    const { controller, destination, result, task } = start();
    const native = await task();
    native.progress(400, 1000);
    controller.abort();
    await expect(result).rejects.toMatchObject({ code: 'cancelled' });
    await vi.waitFor(() => expect(native.released).toBe(true));
    expect(readFile(destination)).toBeUndefined();
  });

  it('deletes a paused download it was about to continue', async () => {
    const folder = new Directory(Paths.cache, 'downloads', 'job-1-1');
    folder.create({ intermediates: true, idempotent: true });
    disk().files.set(new File(folder, 'clip.mp4').uri, 'x'.repeat(300));
    const { controller, destination, result, task } = start({ resumeData: '300' });
    await task();
    controller.abort();
    await expect(result).rejects.toMatchObject({ code: 'cancelled' });
    expect(readFile(destination)).toBeUndefined();
  });
});

describe('transfer marks in mock builds (8.12)', () => {
  beforeEach(() => {
    env.mock = true;
  });

  it('5015: X refuses the file before the first byte', async () => {
    const outcome = await start({ url: `${URL}${MOCK_REFUSED_MARK}` }).result;
    expect(outcome).toMatchObject({ status: 'failed', kept: 0, error: { code: 'download_failed', status: 403 } });
    expect(disk().downloads).toHaveLength(0);
  });

  it('5002, 5009: fetches the path from X, then drops the connection at 42%, bytes kept (Android)', async () => {
    const { result, task, destination } = start({ url: `https://${MOCK_FAIL_HOST}/ext_tw_video/1/pu/vid/720x1280/a.mp4` });
    const native = await task();
    expect(native.url).toBe('https://video.twimg.com/ext_tw_video/1/pu/vid/720x1280/a.mp4');
    native.progress(300, 1000);
    native.progress(450, 1000);
    const outcome: DownloadOutcome = await result;
    expect(outcome).toMatchObject({ status: 'failed', kept: 450, resumeData: '450', error: { code: 'download_failed' } });
    expect(outcome.status === 'failed' && outcome.error.status).toBeUndefined();
    expect(readFile(destination)).toHaveLength(450);
  });

  it('5011: no bytes for 6 s from 30%, then the download continues', async () => {
    vi.useFakeTimers();
    const { progress, result, task } = start({ url: `${URL}${MOCK_STALL_MARK}` });
    const native = await task();
    expect(native.url).toBe(URL);
    native.progress(350, 1000);
    await vi.advanceTimersByTimeAsync(5900);
    expect(disk().downloads).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(200);
    const resumed = await task(1);
    expect(resumed.operations).toEqual([{ kind: 'resume', offset: 350 }]);
    resumed.progress(800, 1000);
    resumed.finish(1000);
    expect(await result).toMatchObject({ status: 'done', bytes: 1000 });
    expect(progress.map((update) => update.bytesWritten)).toEqual([350, 800, 1000]);
  });

  it('5003, 1013: the slow mark paces the transfer, holding the native task back when it runs ahead', async () => {
    vi.useFakeTimers();
    const { progress, result, task } = start({ url: `${URL}${MOCK_SLOW_MARK}` });
    const native = await task();
    expect(native.url).toBe(URL);
    // The pace is the whole file in about 26 s, and the transfer may run up to 5% of the file ahead of it…
    native.progress(30_000, 1_000_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(native.state).toBe('active');
    // …then it waits for the pace, about 1.6 s here: short of the 2 s after which it would read as stalled.
    native.progress(90_000, 1_000_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(native.state).toBe('paused');
    await vi.advanceTimersByTimeAsync(1500);
    expect(disk().downloads).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(100);
    const resumed = await task(1);
    expect(resumed.operations).toEqual([{ kind: 'resume', offset: 90_000 }]);
    resumed.finish(1_000_000);
    expect(await result).toMatchObject({ status: 'done', bytes: 1_000_000 });
    expect(progress.map((update) => update.bytesWritten)).toEqual([30_000, 90_000, 1_000_000]);
  });

  it('a pause while the slow mark holds the transfer back settles at once, bytes kept', async () => {
    vi.useFakeTimers();
    const pause = new AbortController();
    const { result, task } = start({ url: `${URL}${MOCK_SLOW_MARK}`, pause });
    const native = await task();
    native.progress(10_000, 1_000_000);
    native.progress(90_000, 1_000_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(native.state).toBe('paused');
    pause.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(await result).toMatchObject({ status: 'paused', kept: 90_000, resumeData: '90000' });
    expect(disk().downloads).toHaveLength(1);
  });

  it('leaves real builds alone', async () => {
    env.mock = false;
    const { result, task } = start({ url: `${URL}${MOCK_REFUSED_MARK}` });
    const native = await task();
    expect(native.url).toBe(`${URL}${MOCK_REFUSED_MARK}`);
    native.finish(10);
    expect(await result).toMatchObject({ status: 'done' });
  });
});
