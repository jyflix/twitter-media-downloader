/**
 * Web preview downloader: simulates a realistic transfer (no network, no files) so every progress, pause and
 * failure state can be seen in a browser. Driven by the mock engine's scenario marks (DESIGN.md 8.12), with the
 * outcomes of the native downloader. Like Android, a stopped transfer keeps its bytes, so a resume continues it.
 */
import { abortableSleep, EngineError, MOCK_SLOW_MARK } from '@/engine';
import { hasMockMark, isOnMockFailHost, MOCK_REFUSED_MARK, MOCK_STALL_MARK, mockFileBytes } from '@/engine/mock';

import type { DownloadOutcome, DownloadRequest } from './downloader';

export type { DownloadOutcome, DownloadProgress, DownloadRequest } from './downloader';

/** Where the scripted stops happen, as a share of the file (8.12). */
const FAIL_AT = 0.42;
const STALL_AT = 0.3;
/** How long the stall mark holds the bytes back. */
const STALL_MS = 6000;
/** How long X takes to refuse the file. */
const REFUSE_MS = 400;

export function mapDownloadError(error: unknown, signal: AbortSignal): EngineError {
  if (signal.aborted) return new EngineError('cancelled', 'Cancelled', { cause: error });
  return error instanceof EngineError ? error : new EngineError('download_failed', 'The download stopped', { cause: error });
}

/** Size of a simulated file the scenario doesn't size itself, derived from the URL so it's stable between runs. */
function simulatedSize(url: string): number {
  let hash = 0;
  for (let i = 0; i < url.length; i++) hash = (hash * 31 + url.charCodeAt(i)) >>> 0;
  return 6_000_000 + (hash % 18_000_000);
}

/** Waits `ms`; resolves early, with `true`, when `pause` fires. Rejects with `cancelled` when `signal` aborts. */
function wait(ms: number, signal: AbortSignal, pause: AbortSignal | undefined): Promise<boolean> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new EngineError('cancelled', 'Cancelled'));
      return;
    }
    if (pause?.aborted) {
      resolve(true);
      return;
    }
    const cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      pause?.removeEventListener('abort', onPause);
    };
    const onAbort = () => {
      cleanup();
      reject(new EngineError('cancelled', 'Cancelled'));
    };
    const onPause = () => {
      cleanup();
      resolve(true);
    };
    const timer = setTimeout(() => {
      cleanup();
      resolve(false);
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
    pause?.addEventListener('abort', onPause, { once: true });
  });
}

export async function downloadFile(request: DownloadRequest): Promise<DownloadOutcome> {
  const { url, destination, signal, pause, onProgress } = request;
  if (signal.aborted) throw new EngineError('cancelled', 'Cancelled');
  if (hasMockMark(url, MOCK_REFUSED_MARK)) {
    await abortableSleep(REFUSE_MS, signal);
    return {
      status: 'failed',
      error: new EngineError('download_failed', 'The download stopped', { detail: 'HTTP 403 (mock)', status: 403 }),
      kept: 0,
    };
  }
  // A scenario's own size first, so the transfer matches the size the post shows (8.12).
  const total = mockFileBytes(url) ?? simulatedSize(url);
  const slow = hasMockMark(url, MOCK_SLOW_MARK);
  const steps = slow ? 120 : 28;
  const stepMs = slow ? 220 : 70;
  const failAt = isOnMockFailHost(url) ? FAIL_AT : undefined;
  const stallAt = hasMockMark(url, MOCK_STALL_MARK) ? STALL_AT : undefined;
  const resumed = Number(request.resumeData);
  let bytes = Number.isFinite(resumed) && resumed > 0 ? Math.min(resumed, total) : 0;
  let stalled = false;
  const paused = (): DownloadOutcome => ({ status: 'paused', kept: bytes, resumeData: bytes > 0 ? String(bytes) : undefined });

  const failed = (): DownloadOutcome => ({
    status: 'failed',
    error: new EngineError('download_failed', 'The download stopped', { detail: 'simulated connection error' }),
    kept: bytes,
    resumeData: bytes > 0 ? String(bytes) : undefined,
  });

  while (bytes < total) {
    if (await wait(stepMs, signal, pause)) return paused();
    // A resume past the failing point drops again before any new byte, so it still stops "at 42%".
    if (failAt !== undefined && bytes / total >= failAt) return failed();
    bytes = Math.min(total, Math.round(bytes + total / steps));
    const share = bytes / total;
    onProgress({ bytesWritten: bytes, totalBytes: total });
    if (failAt !== undefined && share >= failAt) return failed();
    if (stallAt !== undefined && !stalled && share >= stallAt) {
      stalled = true;
      if (await wait(STALL_MS, signal, pause)) return paused();
    }
  }
  return { status: 'done', uri: destination, bytes: total, acknowledge: async () => undefined };
}
