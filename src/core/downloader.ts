/**
 * Native media downloads on expo-file-system's `DownloadTask` (DESIGN.md 9.6, 8.7): byte progress, pause and resume,
 * cancellation, and on iOS a background URL session whose completion is acknowledged once the file is in place (9.7).
 *
 * A download settles as an outcome rather than an error, so the caller always learns what was kept:
 * - `done`: the file is at `destination`. Call `acknowledge()` once it has been moved into place.
 * - `paused`: the `pause` signal fired. `resumeData` continues it later, to the same destination.
 * - `failed`: the transfer stopped. Android keeps the partial file at `destination` (`kept` bytes) and resumes it
 *   from `String(kept)`; iOS keeps nothing, because a task that errors gives no resume data.
 * Only a cancel (the `signal`) rejects, at once, and deletes anything at `destination`.
 *
 * Builds with EXPO_PUBLIC_ENGINE=mock also act out the transfer marks of DESIGN.md 8.12.
 */
import { DownloadTask, type DownloadTaskOptions, File } from 'expo-file-system';
import { Platform } from 'react-native';

import { EngineError } from '@/engine';
import {
  hasMockMark,
  isOnMockFailHost,
  MOCK_REFUSED_MARK,
  MOCK_SLOW_MARK,
  MOCK_STALL_MARK,
  offMockFailHost,
  withoutMockMarks,
} from '@/engine/mock';

import { isMockEngine } from './client';

export interface DownloadProgress {
  bytesWritten: number;
  /** Undefined when the server sent no Content-Length. */
  totalBytes?: number;
}

export interface DownloadRequest {
  url: string;
  /** Destination file URI. A fresh download replaces it; a resume continues it. */
  destination: string;
  /** Cancels: the download rejects with `cancelled` at once, and its file is deleted. */
  signal: AbortSignal;
  /** Pauses: the task stops with its bytes kept, and the download resolves `paused`. */
  pause?: AbortSignal;
  /** Continues an earlier download to the same destination (from a `paused` or `failed` outcome). */
  resumeData?: string;
  onProgress: (progress: DownloadProgress) => void;
}

export type DownloadOutcome =
  | { status: 'done'; uri: string; bytes: number; acknowledge: () => Promise<void> }
  | { status: 'paused'; kept: number; resumeData?: string }
  | { status: 'failed'; error: EngineError; kept: number; resumeData?: string };

const NO_SPACE = /no space|ENOSPC|disk full|not enough (free )?space|insufficient storage/i;
/** Resume data the native side can't use, or a Range the server won't serve: start again from 0 (9.6). */
const CANNOT_RESUME = /resume data|HTTP 416|does not match resume/i;

/** Mock builds: where a scripted stop happens (8.12), as a share of the file. */
const MOCK_FAIL_AT = 0.42;
const MOCK_STALL_AT = 0.3;
/** Mock builds: how long the stall mark holds the bytes back. */
const MOCK_STALL_MS = 6000;
/** Mock builds: without a known total, a scripted stop comes after this many bytes. */
const MOCK_STOP_BYTES = 1_000_000;
/** Mock builds: the slow mark spreads the whole file over about this long, like the web preview's slow transfer. */
const MOCK_SLOW_MS = 26_000;
/** Mock builds: the slow mark's pace when the server sends no size, in bytes per second. */
const MOCK_SLOW_RATE = 250_000;
/**
 * Mock builds: how far, as a share of the file, the slow mark lets the transfer run ahead of its pace before holding it
 * back. Each hold then lasts about 1.3 s, short of the 2 s after which a transfer reads as stalled (9.5).
 */
const MOCK_SLOW_BURST = 0.05;

/**
 * Maps a failed download to an error code. Only our own signal means "cancelled": native messages can't
 * tell (Android reports a dropped connection as "Software caused connection abort"), and a network
 * failure must stay a retryable download failure, which the download manager checks against the connection.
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

interface MockPlan {
  url: string;
  failAt?: number;
  stallAt?: number;
  refused: boolean;
  slow: boolean;
}

/**
 * What a mock build does with `url` (8.12): MOCK_FAIL_HOST fetches the same path from X's video server and stops
 * with a connection error at 42%, the stall mark holds the bytes back for 6 s at 30%, the refused mark answers 403,
 * and the slow mark paces the transfer (`mockPace`), so the device steps of 8.12, 9.7 and 16.4 have time to act.
 */
function mockPlan(url: string): MockPlan {
  if (!isMockEngine) return { url, refused: false, slow: false };
  return {
    url: withoutMockMarks(offMockFailHost(url)),
    failAt: isOnMockFailHost(url) ? MOCK_FAIL_AT : undefined,
    stallAt: hasMockMark(url, MOCK_STALL_MARK) ? MOCK_STALL_AT : undefined,
    refused: hasMockMark(url, MOCK_REFUSED_MARK),
    slow: hasMockMark(url, MOCK_SLOW_MARK),
  };
}

/**
 * Mock builds, the slow mark: holds a real transfer to a pace of the whole file in about 26 s. The native task runs at
 * the network's speed until it is a burst ahead of the pace, then pauses until the pace catches up, so what a pause,
 * the offline state or a relaunch finds on disk is about what the progress shows (9.6, 9.7).
 */
function mockPace() {
  let base: { bytes: number; at: number } | undefined;
  return {
    /** How long to hold the transfer back now that it has `bytes` of `total`: 0 while it may go on. */
    holdFor(bytes: number, total: number | undefined): number {
      const now = Date.now();
      base ??= { bytes, at: now };
      const perMs = total ? total / MOCK_SLOW_MS : MOCK_SLOW_RATE / 1000;
      const burst = perMs * MOCK_SLOW_MS * MOCK_SLOW_BURST;
      const ahead = bytes - base.bytes - perMs * (now - base.at);
      return ahead >= burst ? Math.ceil(ahead / perMs) : 0;
    },
  };
}

/** One native operation: a fresh download or a resume. */
interface Operation {
  task?: DownloadTask;
  result: Promise<File | null>;
  pause: () => void;
}

/**
 * Downloads `request.url` to `request.destination`. Cancelling (aborting `signal`) rejects at once with
 * `cancelled`, without waiting for the native task: on Android a cancelled task can stay pending forever
 * (expo-file-system 58 returns from its read loop without settling). Whatever the task does later is ignored, and
 * anything it leaves at the destination is deleted.
 */
export async function downloadFile(request: DownloadRequest): Promise<DownloadOutcome> {
  const { signal, pause, onProgress } = request;
  if (signal.aborted) throw new EngineError('cancelled', 'Cancelled');
  const mock = mockPlan(request.url);
  if (mock.refused) {
    return {
      status: 'failed',
      error: new EngineError('download_failed', 'The download stopped', { detail: 'HTTP 403 (mock)', status: 403 }),
      kept: 0,
    };
  }
  const target = new File(request.destination);
  let resumeData = resumePoint(target, request.resumeData);
  let bytes = 0;
  let total: number | undefined;
  let stalledOnce = false;
  let restarted = false;
  const pace = mock.slow ? mockPace() : undefined;

  for (;;) {
    if (pause?.aborted) return { status: 'paused', kept: keptBytes(target, resumeData, bytes), resumeData };
    // Changed by progress events while the operation runs.
    const step: { progressed: boolean; scripted?: 'stall' | 'slow' | 'fail'; holdMs?: number } = { progressed: false };
    const operation: Operation = start(mock.url, target, resumeData, signal, (progress) => {
      if (step.scripted) return;
      bytes = progress.bytesWritten;
      total = progress.totalBytes;
      step.progressed = true;
      onProgress(progress);
      const reached = (share: number) => (total ? bytes >= total * share : bytes >= MOCK_STOP_BYTES);
      if (mock.failAt !== undefined && reached(mock.failAt)) step.scripted = 'fail';
      else if (mock.stallAt !== undefined && !stalledOnce && reached(mock.stallAt)) {
        stalledOnce = true;
        step.scripted = 'stall';
      } else if (pace && bytes !== total) {
        const holdMs = pace.holdFor(bytes, total);
        if (holdMs > 0) {
          step.scripted = 'slow';
          step.holdMs = holdMs;
        }
      }
      if (step.scripted) operation.pause();
    });
    const onPause = () => operation.pause();
    pause?.addEventListener('abort', onPause, { once: true });

    let file: File | null;
    try {
      file = await untilAborted(operation.result, signal);
    } catch (error) {
      if (signal.aborted) {
        discard(target);
        // The task may still finish (or write more) after the cancel: clean up again once it has settled.
        void settled(operation.result).then(() => {
          discard(target);
          release(operation.task);
        });
        throw new EngineError('cancelled', 'Cancelled', { cause: error });
      }
      release(operation.task);
      const mapped = mapDownloadError(error, signal);
      if (resumeData && !step.progressed && !restarted && CANNOT_RESUME.test(mapped.detail ?? '')) {
        // A resume the native side or the server refused: once, start again from 0.
        restarted = true;
        resumeData = undefined;
        discard(target);
        continue;
      }
      const kept = keptAfterFailure(target);
      return { status: 'failed', error: mapped, kept, resumeData: kept > 0 ? String(kept) : undefined };
    } finally {
      pause?.removeEventListener('abort', onPause);
    }

    if (file) {
      const size = file.size;
      if (!size) {
        release(operation.task);
        discard(target);
        return { status: 'failed', error: new EngineError('download_failed', 'The file was empty', { detail: 'empty file' }), kept: 0 };
      }
      return { status: 'done', uri: file.uri, bytes: size, acknowledge: acknowledger(operation.task) };
    }

    // Paused: by the caller, or by a mock script.
    const saved = savedResumeData(operation.task);
    release(operation.task);
    if (step.scripted === 'fail') {
      const kept = keptAfterFailure(target);
      const error = new EngineError('download_failed', 'The download stopped', { detail: 'Software caused connection abort (mock)' });
      return { status: 'failed', error, kept, resumeData: kept > 0 ? String(kept) : undefined };
    }
    resumeData = resumePoint(target, saved);
    if (step.scripted === 'stall' || step.scripted === 'slow') {
      await holdBack(step.scripted === 'stall' ? MOCK_STALL_MS : (step.holdMs ?? 0), signal, pause);
      if (signal.aborted) {
        discard(target);
        throw new EngineError('cancelled', 'Cancelled');
      }
      continue;
    }
    return { status: 'paused', kept: keptBytes(target, resumeData, bytes), resumeData };
  }
}

/** Starts the native operation: a resume through `DownloadTask.fromSavable` when there is resume data. */
function start(
  url: string,
  target: File,
  resumeData: string | undefined,
  signal: AbortSignal,
  onProgress: (progress: DownloadProgress) => void,
): Operation {
  const options: DownloadTaskOptions = {
    signal,
    // iOS: a download that finishes in the background waits for `acknowledge()` (9.7). Android ignores it.
    deferBackgroundSessionCompletion: true,
    onProgress: ({ bytesWritten, totalBytes }) => {
      if (!signal.aborted) onProgress({ bytesWritten, totalBytes: totalBytes > 0 ? totalBytes : undefined });
    },
  };
  try {
    const task = resumeData
      ? DownloadTask.fromSavable({ url, fileUri: target.uri, isDirectory: false, resumeData }, options)
      : File.createDownloadTask(url, target, options);
    const result = resumeData ? task.resumeAsync() : task.downloadAsync();
    return {
      task,
      result,
      // `pauseAsync()` throws once the task has completed or failed: the operation's own result says what happened.
      pause: () => void task.pauseAsync().catch(() => undefined),
    };
  } catch (error) {
    return { result: Promise.reject(error), pause: () => undefined };
  }
}

/**
 * The resume data to continue with. On Android it is the partial file's size, whatever an earlier pause reported:
 * resuming from more bytes than the file holds would pad it with zeros. "0" means nothing to continue.
 */
function resumePoint(target: File, resumeData: string | undefined): string | undefined {
  if (Platform.OS === 'android') {
    const size = sizeOf(target);
    return resumeData !== undefined && size > 0 ? String(size) : undefined;
  }
  return resumeData && resumeData !== '0' ? resumeData : undefined;
}

/** Bytes a resume won't fetch again after a pause: the partial file (Android), or what the resume data covers. */
function keptBytes(target: File, resumeData: string | undefined, bytes: number): number {
  if (!resumeData) return 0;
  return Platform.OS === 'android' ? sizeOf(target) : bytes;
}

/** Bytes kept after a failure: Android's partial file; iOS keeps nothing (8.7). */
function keptAfterFailure(target: File): number {
  if (Platform.OS !== 'android') {
    discard(target);
    return 0;
  }
  return sizeOf(target);
}

function sizeOf(file: File): number {
  try {
    return file.exists ? file.size : 0;
  } catch {
    return 0;
  }
}

function savedResumeData(task: DownloadTask | undefined): string | undefined {
  try {
    return task?.savable().resumeData;
  } catch {
    return undefined;
  }
}

/** Acknowledges a finished download (iOS background sessions), then lets the native task go. Runs once. */
function acknowledger(task: DownloadTask | undefined): () => Promise<void> {
  let done: Promise<void> | undefined;
  return () => {
    done ??= (async () => {
      try {
        await task?.acknowledgeBackgroundCompletionAsync();
      } catch {
        // Nothing to acknowledge (Android, a foreground session): the system's own deadline covers the rest.
      } finally {
        release(task);
      }
    })();
    return done;
  };
}

/** Waits `ms`, or less when the download is cancelled or paused meanwhile. */
function holdBack(ms: number, signal: AbortSignal, pause: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve) => {
    // A pause or cancel that came while the task was stopping: an aborted signal fires no more events.
    if (signal.aborted || pause?.aborted) {
      resolve();
      return;
    }
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      pause?.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
    pause?.addEventListener('abort', finish, { once: true });
  });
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

/** Lets a native task go. Never before it has settled: it may still be working. */
function release(task: DownloadTask | undefined): void {
  try {
    task?.release();
  } catch {
    // Already released.
  }
}

function discard(file: File): void {
  try {
    if (file.exists) file.delete();
  } catch {
    // Best effort: the startup reconcile deletes temporary files no job refers to.
  }
}
