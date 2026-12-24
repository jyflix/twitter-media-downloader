import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DownloadProgress, DownloadRequest } from '@/core/downloader';
import { downloadFile } from '@/core/downloader.web';
import { getPhotosAccess, saveToPhotos } from '@/core/saver.web';
import type { VideoMedia } from '@/engine';
import { createMockClient } from '@/engine/mock';
import {
  hasMockMark,
  isOnMockFailHost,
  MOCK_DENIED_MARK,
  MOCK_FAIL_HOST,
  MOCK_NOSPACE_ALL_MARK,
  MOCK_NOSPACE_MARK,
  MOCK_REFUSED_MARK,
  MOCK_SAVEFAIL_MARK,
  MOCK_STALL_MARK,
  MOCK_UNKNOWN_MARK,
  mockFreeSpace,
  mockSaveFailure,
  offMockFailHost,
  withMockMarksOf,
  withoutMockMarks,
} from '@/engine/mock-marks';

const URL = 'https://video.twimg.com/ext_tw_video/1/pu/vid/1280x720/a.mp4?tag=12';

afterEach(() => {
  vi.useRealTimers();
});

describe('transfer marks (DESIGN.md 8.12)', () => {
  it('match whole fragments only', () => {
    expect(hasMockMark(`${URL}${MOCK_NOSPACE_ALL_MARK}`, MOCK_NOSPACE_MARK)).toBe(false);
    expect(hasMockMark(`${URL}${MOCK_NOSPACE_ALL_MARK}`, MOCK_NOSPACE_ALL_MARK)).toBe(true);
    expect(hasMockMark(`${URL}${MOCK_DENIED_MARK}${MOCK_STALL_MARK}`, MOCK_STALL_MARK)).toBe(true);
    expect(hasMockMark(URL, MOCK_STALL_MARK)).toBe(false);
  });

  it('come off before a real request, and carry over to a fresh URL once', () => {
    expect(withoutMockMarks(`${URL}${MOCK_REFUSED_MARK}${MOCK_STALL_MARK}`)).toBe(URL);
    expect(withoutMockMarks(URL)).toBe(URL);
    const fresh = `${URL}&fresh=1`;
    expect(withMockMarksOf(`${URL}${MOCK_REFUSED_MARK}`, fresh)).toBe(`${fresh}${MOCK_REFUSED_MARK}`);
    expect(withMockMarksOf(`${URL}${MOCK_REFUSED_MARK}`, `${fresh}${MOCK_REFUSED_MARK}`)).toBe(`${fresh}${MOCK_REFUSED_MARK}`);
    expect(withMockMarksOf(`${URL}#t=10`, fresh)).toBe(fresh);
  });

  it('script the free space, the save to Photos and the failing host', () => {
    expect(mockFreeSpace(`${URL}${MOCK_NOSPACE_MARK}`)).toBe(70_000_000);
    expect(mockFreeSpace(`${URL}${MOCK_NOSPACE_ALL_MARK}`)).toBe(5_000_000);
    expect(mockFreeSpace(URL)).toBeUndefined();
    expect(mockSaveFailure(`${URL}${MOCK_DENIED_MARK}`)).toMatchObject({ code: 'permission_denied', detail: 'blocked' });
    expect(mockSaveFailure(`${URL}${MOCK_SAVEFAIL_MARK}`)).toMatchObject({ code: 'save_failed' });
    expect(mockSaveFailure(URL)).toBeUndefined();
    expect(mockSaveFailure(undefined)).toBeUndefined();
    const failing = URL.replace('video.twimg.com', MOCK_FAIL_HOST);
    expect(isOnMockFailHost(failing)).toBe(true);
    expect(isOnMockFailHost(URL)).toBe(false);
    expect(offMockFailHost(failing)).toBe(URL);
    expect(offMockFailHost(URL)).toBe(URL);
  });

  it('are on the media of their scenarios', async () => {
    const client = createMockClient({ latencyMs: 0 });
    const urlsOf = async (id: string) =>
      (await client.getPost(id)).media.flatMap((media) => (media.type === 'video' ? media.variants.map((variant) => variant.url) : []));
    const marked: [string, string][] = [
      ['5005', MOCK_NOSPACE_MARK],
      ['5006', MOCK_NOSPACE_ALL_MARK],
      ['5007', MOCK_DENIED_MARK],
      ['5008', MOCK_SAVEFAIL_MARK],
      ['5011', MOCK_STALL_MARK],
      ['5015', MOCK_REFUSED_MARK],
      ['5016', MOCK_UNKNOWN_MARK],
    ];
    for (const [id, mark] of marked) {
      const urls = await urlsOf(id);
      expect(urls.length).toBeGreaterThan(0);
      expect(urls.every((url) => hasMockMark(url, mark))).toBe(true);
    }
    // 5009: four videos, only the third on the failing host.
    const fourVideos = await client.getPost('5009');
    expect(fourVideos.media.map((media) => isOnMockFailHost((media as VideoMedia).variants[0].url))).toEqual([false, false, true, false]);
  });
});

describe('web preview downloader', () => {
  function start(url: string, options: { resumeData?: string; pause?: AbortController; controller?: AbortController } = {}) {
    const progress: DownloadProgress[] = [];
    const controller = options.controller ?? new AbortController();
    const request: DownloadRequest = {
      url,
      destination: 'mock://temp/job-1-1/clip.mp4',
      signal: controller.signal,
      pause: options.pause?.signal,
      resumeData: options.resumeData,
      onProgress: (update) => progress.push(update),
    };
    const result = downloadFile(request);
    result.catch(() => undefined);
    return { controller, progress, result };
  }

  it('simulates a transfer to the end', async () => {
    vi.useFakeTimers();
    const { progress, result } = start(URL);
    await vi.runAllTimersAsync();
    const outcome = await result;
    const total = progress[progress.length - 1]?.totalBytes as number;
    expect(outcome).toMatchObject({ status: 'done', uri: 'mock://temp/job-1-1/clip.mp4', bytes: total });
    expect(progress.map((update) => update.bytesWritten)).toEqual([...progress.map((update) => update.bytesWritten)].sort((a, b) => a - b));
  });

  it('pauses with its bytes, and a resume continues from them', async () => {
    vi.useFakeTimers();
    const pause = new AbortController();
    const first = start(URL, { pause });
    await vi.advanceTimersByTimeAsync(70 * 5);
    pause.abort();
    const paused = await first.result;
    const kept = first.progress[first.progress.length - 1]?.bytesWritten as number;
    expect(paused).toEqual({ status: 'paused', kept, resumeData: String(kept) });

    const second = start(URL, { resumeData: String(kept) });
    await vi.advanceTimersByTimeAsync(70);
    expect(second.progress[0]?.bytesWritten).toBeGreaterThan(kept);
    await vi.runAllTimersAsync();
    expect(await second.result).toMatchObject({ status: 'done' });
  });

  it('5015: X refuses the file before the first byte', async () => {
    vi.useFakeTimers();
    const { progress, result } = start(`${URL}${MOCK_REFUSED_MARK}`);
    await vi.advanceTimersByTimeAsync(400);
    expect(await result).toMatchObject({ status: 'failed', kept: 0, error: { code: 'download_failed', status: 403 } });
    expect(progress).toEqual([]);
  });

  it('5002, 5009: stops at 42% with its bytes, and again right away when resumed', async () => {
    vi.useFakeTimers();
    const failing = URL.replace('video.twimg.com', MOCK_FAIL_HOST);
    const first = start(failing);
    await vi.runAllTimersAsync();
    const outcome = await first.result;
    const last = first.progress[first.progress.length - 1] as DownloadProgress;
    expect(last.bytesWritten / (last.totalBytes as number)).toBeGreaterThanOrEqual(0.42);
    expect(outcome).toMatchObject({ status: 'failed', kept: last.bytesWritten, resumeData: String(last.bytesWritten) });
    expect(outcome.status === 'failed' && outcome.error.status).toBeUndefined();

    const again = start(failing, { resumeData: String(last.bytesWritten) });
    await vi.runAllTimersAsync();
    expect(await again.result).toMatchObject({ status: 'failed', kept: last.bytesWritten });
    expect(again.progress).toEqual([]);
  });

  it('5011: holds the bytes back for 6 s at 30%, then continues', async () => {
    vi.useFakeTimers();
    const { progress, result } = start(`${URL}${MOCK_STALL_MARK}`);
    await vi.advanceTimersByTimeAsync(70 * 9);
    const held = progress.length;
    const share = (progress[held - 1]?.bytesWritten as number) / (progress[held - 1]?.totalBytes as number);
    expect(share).toBeGreaterThanOrEqual(0.3);
    await vi.advanceTimersByTimeAsync(5900);
    expect(progress).toHaveLength(held);
    await vi.advanceTimersByTimeAsync(200);
    expect(progress.length).toBeGreaterThan(held);
    await vi.runAllTimersAsync();
    expect(await result).toMatchObject({ status: 'done' });
  });

  it('rejects with cancelled when cancelled', async () => {
    vi.useFakeTimers();
    const { controller, result } = start(URL);
    await vi.advanceTimersByTimeAsync(70 * 3);
    controller.abort();
    await expect(result).rejects.toMatchObject({ code: 'cancelled' });
  });
});

describe('web preview saver', () => {
  it('5007: access off fails at once; 5008: the file fails once the save was tried', async () => {
    vi.useFakeTimers();
    expect(await getPhotosAccess(`${URL}${MOCK_DENIED_MARK}`)).toBe('blocked');
    expect(await getPhotosAccess(URL)).toBe('granted');
    await expect(saveToPhotos('mock://cache/a.mp4', { sourceUrl: `${URL}${MOCK_DENIED_MARK}` })).rejects.toMatchObject({
      code: 'permission_denied',
    });

    const refused = saveToPhotos('mock://cache/a.mp4', { sourceUrl: `${URL}${MOCK_SAVEFAIL_MARK}` });
    refused.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(450);
    await expect(refused).rejects.toMatchObject({ code: 'save_failed' });

    const saved = saveToPhotos('mock://cache/a.mp4', { sourceUrl: URL });
    await vi.advanceTimersByTimeAsync(450);
    await expect(saved).resolves.toBeUndefined();
  });
});
