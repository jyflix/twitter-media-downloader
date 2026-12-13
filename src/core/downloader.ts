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

const NO_SPACE = /no space|ENOSPC|disk full|not enough (free )?space|insufficient storage/i;

/**
 * Maps a failed download to an error code. Only our own signal means "cancelled": native messages can't
 * tell (Android reports a dropped connection as "Software caused connection abort"), and a network
 * failure must stay a retryable download failure, which becomes "offline" when the device is.
 */
export function mapDownloadError(error: unknown, signal: AbortSignal): EngineError {
  if (signal.aborted) return new EngineError('cancelled', 'Cancelled', { cause: error });
  const message = error instanceof Error ? error.message : String(error);
  if (NO_SPACE.test(message)) return new EngineError('storage_full', 'Not enough storage', { detail: message, cause: error });
  const status = /HTTP (\d{3})/i.exec(message)?.[1] ?? /status:? (\d{3})/i.exec(message)?.[1];
  return new EngineError('download_failed', 'The download stopped', {
    detail: message,
    status: status ? Number(status) : undefined,
    cause: error,
  });
}

/**
 * Downloads `url` to `destination`. Cancelling (aborting `signal`) rejects at once with `cancelled`,
 * without waiting for the native task: on Android a cancelled task can stay pending forever
 * (expo-file-system 58 returns from its read loop without settling). Whatever the task does later is
 * ignored, and anything it leaves at the destination is deleted.
 */
export async function downloadFile(request: DownloadRequest): Promise<DownloadResult> {
  const { url, destination, signal, onProgress } = request;
  if (signal.aborted) throw new EngineError('cancelled', 'Cancelled');
  const target = new File(destination);
  const transfer = startTransfer(url, target, signal, onProgress);
  try {
    const file = await untilAborted(transfer, signal);
    if (!file) throw new EngineError('download_failed', 'The download was interrupted', { detail: 'paused' });
    const bytes = file.size;
    if (!bytes) throw new EngineError('download_failed', 'The file was empty', { detail: 'empty file' });
    return { uri: file.uri, bytes };
  } catch (error) {
    discard(target);
    if (signal.aborted) {
      // The task may still finish (or write more) after the cancel: clean up again once it's done.
      void settled(transfer).then(() => discard(target));
      throw new EngineError('cancelled', 'Cancelled', { cause: error });
    }
    throw error instanceof EngineError ? error : mapDownloadError(error, signal);
  }
}

/** Starts the native task. It is released once it has settled, never earlier (it may still be working). */
function startTransfer(url: string, target: File, signal: AbortSignal, onProgress: DownloadRequest['onProgress']): Promise<File | null> {
  try {
    const task = File.createDownloadTask(url, target, {
      signal,
      onProgress: ({ bytesWritten, totalBytes }) => {
        if (!signal.aborted) onProgress({ bytesWritten, totalBytes: totalBytes > 0 ? totalBytes : undefined });
      },
    });
    const transfer = task.downloadAsync();
    void settled(transfer).then(() => {
      try {
        task.release();
      } catch {
        // Already released.
      }
    });
    return transfer;
  } catch (error) {
    return Promise.reject(error);
  }
}

/** `promise`, or a cancellation as soon as `signal` aborts, whichever comes first. */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(new EngineError('cancelled', 'Cancelled'));
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener('abort', abort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', abort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', abort);
        reject(error);
      },
    );
  });
}

/** Resolves once `promise` has settled, either way. */
function settled(promise: Promise<unknown>): Promise<void> {
  return promise.then(
    () => undefined,
    () => undefined,
  );
}

function discard(file: File): void {
  try {
    if (file.exists) file.delete();
  } catch {
    // Best effort: temporary downloads are cleared at startup anyway.
  }
}
