import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DownloadProgress } from '@/core/downloader';
import { EngineError } from '@/engine';

vi.mock('expo-file-system', () => import('@/core/__tests__/fake-file-system'));

const { Directory, disk, File, Paths, readFile, resetDisk } = await import('@/core/__tests__/fake-file-system');
const { downloadFile, mapDownloadError } = await import('@/core/downloader');

/** How expo-file-system 58 reports a failed download task on Android. */
const nativeError = (reason: string) =>
  new Error(`Call to function 'FileSystemDownloadTask.start' has been rejected.\n→ Caused by: Unable to download a file: ${reason}`);

/** Starts a download into a fresh folder and returns its fake native task. */
function start(controller = new AbortController()) {
  const folder = new Directory(Paths.cache, 'downloads', 'job-1-1');
  folder.create({ intermediates: true, idempotent: true });
  const destination = new File(folder, 'clip.mp4').uri;
  const progress: DownloadProgress[] = [];
  const result = downloadFile({
    url: 'https://video.twimg.com/clip.mp4',
    destination,
    signal: controller.signal,
    onProgress: (update) => progress.push(update),
  });
  // Keeps the test runner from flagging the rejection before the test awaits it.
  result.catch(() => undefined);
  const task = disk().downloads[disk().downloads.length - 1];
  return { controller, destination, progress, result, task };
}

beforeEach(() => {
  resetDisk('android');
});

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
    expect(error.detail).toContain(reason);
  });

  it('reads storage and HTTP failures', () => {
    expect(mapDownloadError(nativeError('No space left on device'), signal).code).toBe('storage_full');
    expect(mapDownloadError(nativeError('HTTP 403'), signal)).toMatchObject({ code: 'download_failed', status: 403 });
  });

  it('only calls it cancelled when we cancelled', () => {
    const controller = new AbortController();
    controller.abort();
    expect(mapDownloadError(nativeError('Software caused connection abort'), controller.signal).code).toBe('cancelled');
  });
});

describe('downloadFile', () => {
  it('downloads with progress, then lets the native task go', async () => {
    const { destination, progress, result, task } = start();
    task.progress(500);
    task.finish(1000);
    expect(await result).toEqual({ uri: destination, bytes: 1000 });
    expect(progress).toEqual([{ bytesWritten: 500, totalBytes: undefined }]);
    await vi.waitFor(() => expect(task.released).toBe(true));
  });

  it('fails on a dropped connection, deleting the partial file', async () => {
    const { destination, result, task } = start();
    task.progress(400, 1000);
    task.fail('Software caused connection abort');
    await expect(result).rejects.toMatchObject({ code: 'download_failed' });
    expect(readFile(destination)).toBeUndefined();
  });

  it('fails on an empty file', async () => {
    const { result, task } = start();
    task.finish(0);
    await expect(result).rejects.toMatchObject({ code: 'download_failed', detail: 'empty file' });
  });

  it("doesn't start once cancelled", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(start(controller).result).rejects.toBeInstanceOf(EngineError);
    expect(disk().downloads).toHaveLength(0);
  });
});

describe('cancelling a download', () => {
  it('settles at once even when the native task never does (Android)', async () => {
    disk().cancelMode = 'hang';
    const { controller, destination, progress, result, task } = start();
    task.progress(400, 1000);
    controller.abort();
    await expect(result).rejects.toMatchObject({ code: 'cancelled' });
    expect(task.cancelled).toBe(true);
    expect(task.settled).toBe(false);
    // The partial file goes right away; the task is still working, so it isn't released yet.
    expect(readFile(destination)).toBeUndefined();
    expect(task.released).toBe(false);

    // Whatever the task still does is ignored and cleaned up, and only then is it released.
    task.progress(700, 1000);
    task.finish(1000);
    await vi.waitFor(() => expect(task.released).toBe(true));
    expect(readFile(destination)).toBeUndefined();
    expect(progress).toEqual([{ bytesWritten: 400, totalBytes: 1000 }]);
  });

  it('is a cancel when the native task rejects too (iOS)', async () => {
    const { controller, destination, result, task } = start();
    task.progress(400, 1000);
    controller.abort();
    await expect(result).rejects.toMatchObject({ code: 'cancelled' });
    await vi.waitFor(() => expect(task.released).toBe(true));
    expect(readFile(destination)).toBeUndefined();
  });
});
