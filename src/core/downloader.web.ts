/**
 * Web preview downloader: simulates a realistic transfer (no network, no files) so every progress
 * and failure state can be seen in a browser. Driven by the mock engine's scenario markers.
 */
import { abortableSleep, EngineError, MOCK_FAIL_HOST, MOCK_SLOW_MARK } from '@/engine';

import type { DownloadRequest, DownloadResult } from './downloader';

export type { DownloadProgress, DownloadRequest, DownloadResult } from './downloader';

export function mapDownloadError(error: unknown, signal: AbortSignal): EngineError {
  if (signal.aborted) return new EngineError('cancelled', 'Cancelled', { cause: error });
  return error instanceof EngineError ? error : new EngineError('download_failed', 'The download stopped', { cause: error });
}

/** Total size of the simulated file, derived from the URL so it's stable between runs. */
function simulatedSize(url: string): number {
  let hash = 0;
  for (let i = 0; i < url.length; i++) hash = (hash * 31 + url.charCodeAt(i)) >>> 0;
  return 6_000_000 + (hash % 18_000_000);
}

export async function downloadFile(request: DownloadRequest): Promise<DownloadResult> {
  const { url, destination, signal, onProgress } = request;
  const total = simulatedSize(url);
  const slow = url.includes(MOCK_SLOW_MARK);
  const failAt = url.includes(MOCK_FAIL_HOST) ? 0.42 : undefined;
  const steps = slow ? 120 : 28;
  const stepMs = slow ? 220 : 70;
  for (let step = 1; step <= steps; step++) {
    await abortableSleep(stepMs, signal);
    const fraction = step / steps;
    if (failAt !== undefined && fraction >= failAt) {
      throw new EngineError('download_failed', 'The download stopped', { detail: 'simulated failure', status: 503 });
    }
    onProgress({ bytesWritten: Math.round(total * fraction), totalBytes: total });
  }
  return { uri: destination, bytes: total };
}
