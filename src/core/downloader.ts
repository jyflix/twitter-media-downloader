/**
 * Native media download using expo-file-system download tasks: real byte progress, cancellation,
 * and (on iOS) a background URL session so a brief trip out of the app doesn't kill the transfer.
 */
import { File } from 'expo-file-system';

import { EngineError } from '@/engine';

export interface DownloadProgress {
  bytesWritten: number;
  /** Undefined when the server sent no Content-Length. */
  totalBytes?: number;
}

export interface DownloadRequest {
  url: string;
  /** Destination file URI (overwritten if it exists). */
  destination: string;
  signal: AbortSignal;
  onProgress: (progress: DownloadProgress) => void;
}

export interface DownloadResult {
  uri: string;
  bytes: number;
}

export function mapDownloadError(error: unknown, signal: AbortSignal): EngineError {
  if (signal.aborted) return new EngineError('cancelled', 'Cancelled', { cause: error });
  const message = error instanceof Error ? error.message : String(error);
  if (/abort|cancel/i.test(message) && !/HTTP/i.test(message)) return new EngineError('cancelled', 'Cancelled', { cause: error });
  if (/no space|ENOSPC|disk full|not enough (free )?space|insufficient storage/i.test(message)) {
    return new EngineError('storage_full', 'Not enough storage', { detail: message, cause: error });
  }
  const status = /HTTP (\d{3})/i.exec(message)?.[1] ?? /status:? (\d{3})/i.exec(message)?.[1];
  return new EngineError('download_failed', 'The download stopped', {
    detail: message,
    status: status ? Number(status) : undefined,
    cause: error,
  });
}

export async function downloadFile(request: DownloadRequest): Promise<DownloadResult> {
  const { url, destination, signal, onProgress } = request;
  if (signal.aborted) throw new EngineError('cancelled', 'Cancelled');
  const target = new File(destination);
  const task = File.createDownloadTask(url, target, {
    signal,
    onProgress: ({ bytesWritten, totalBytes }) => {
      onProgress({ bytesWritten, totalBytes: totalBytes > 0 ? totalBytes : undefined });
    },
  });
  try {
    const file = await task.downloadAsync();
    if (!file) throw new EngineError('download_failed', 'The download was interrupted', { detail: 'paused' });
    const bytes = file.size;
    if (!bytes) throw new EngineError('download_failed', 'The file was empty', { detail: 'empty file' });
    return { uri: file.uri, bytes };
  } catch (error) {
    try {
      if (target.exists) target.delete();
    } catch {
      // ignore
    }
    if (error instanceof EngineError) throw error;
    throw mapDownloadError(error, signal);
  } finally {
    try {
      task.release();
    } catch {
      // Already released.
    }
  }
}
