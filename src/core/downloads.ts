/**
 * Download manager: turns "save these media items from this post" into jobs that download, save to
 * Photos and land in the Library, with live progress, cancellation and retry.
 *
 * Job lifecycle: queued → downloading → saving → done, or failed / cancelled at any point.
 * A failed job remembers which stage failed, so "Retry" after a Photos permission problem only
 * re-runs the save, never the download.
 */
import { create } from 'zustand';

import { EngineError, type EngineErrorCode, type Media, mediaFileName, type Post, toEngineError, type VideoVariant } from '@/engine';

import { downloadFile } from './downloader';
import { availableBytes, clearTempDownloads, deleteFile, fileExists, moveToLibrary, tempDownloadUri } from './files';
import { type LibraryItem, useLibrary } from './library';
import { checkOffline, onReconnect } from './network';
import { saveToPhotos } from './saver';
import { getSettings } from './settings';

export type JobStatus = 'queued' | 'downloading' | 'saving' | 'done' | 'failed' | 'cancelled';
/** Which step a failed job stopped at. */
export type JobStage = 'download' | 'save';
/** Where the save request came from (affects copy, e.g. "Saved from your share"). */
export type SaveOrigin = 'share' | 'clipboard' | 'input' | 'library';

export interface JobError {
  code: EngineErrorCode;
  message: string;
  detail?: string;
  status?: number;
}

export interface DownloadJob {
  id: string;
  batchId: string;
  postId: string;
  media: Media;
  /** The chosen quality (videos and GIFs). */
  variant?: VideoVariant;
  url: string;
  fileName: string;
  status: JobStatus;
  stage: JobStage;
  bytesWritten: number;
  /** Size reported by the server; undefined until known. */
  totalBytes?: number;
  /** Size estimated from bitrate × duration, for progress before the server answers. */
  expectedBytes?: number;
  /** Smoothed transfer speed in bytes per second (while downloading). */
  speed?: number;
  error?: JobError;
  /** The downloaded file (library copy, or a temporary file when copies aren't kept). */
  fileUri?: string;
  savedToPhotos: boolean;
  libraryItemId?: string;
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
}

export interface Batch {
  id: string;
  post: Post;
  jobIds: string[];
  origin: SaveOrigin;
  createdAt: number;
}

export interface Selection {
  media: Media;
  /** The quality to download; defaults to the best variant. Ignored for GIFs and photos. */
  variant?: VideoVariant;
}

interface DownloadsStore {
  jobs: Record<string, DownloadJob>;
  batches: Record<string, Batch>;
  /** Batch ids, newest first. */
  order: string[];
  /** Queues the selected media; returns the batch id (an existing one if all are already queued). */
  start: (post: Post, selections: Selection[], origin: SaveOrigin) => string | undefined;
  /** Stops a queued or downloading job at once. A job already saving to Photos finishes instead. */
  cancel: (jobId: string) => void;
  cancelBatch: (batchId: string) => void;
  retry: (jobId: string) => void;
  retryBatch: (batchId: string) => void;
  /** Retries every job that failed because the device was offline. */
  retryOffline: () => void;
  /** Forgets a finished batch (and removes temporary files nobody kept). */
  dismiss: (batchId: string) => void;
}

const MAX_CONCURRENT = 2;
const PROGRESS_INTERVAL_MS = 120;
/** Keep this much free space beyond the file itself. */
const SPACE_MARGIN_BYTES = 50 * 1024 * 1024;

let sequence = 0;
const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(sequence++).toString(36)}`;

/**
 * One run of a job. Cancelling retires it at once (the native transfer may take a while to stop, or on
 * Android never settle), and a retired attempt must leave the job and the library alone.
 */
interface Attempt {
  jobId: string;
  /** Its own download folder, so a later attempt never shares (or loses) a file with this one. */
  folder: string;
  controller: AbortController;
}

const queue: string[] = [];
/** The current attempt of each running job. */
const running = new Map<string, Attempt>();
let attempts = 0;

const isCurrent = (attempt: Attempt) => running.get(attempt.jobId) === attempt;

const isActive = (job: DownloadJob) => job.status === 'queued' || job.status === 'downloading' || job.status === 'saving';

function chosenVariant(media: Media, variant?: VideoVariant): VideoVariant | undefined {
  if (media.type === 'video') return variant ?? media.variants[0];
  if (media.type === 'gif') return media.variant;
  return undefined;
}

export const useDownloads = create<DownloadsStore>()((set, get) => ({
  jobs: {},
  batches: {},
  order: [],

  start: (post, selections, origin) => {
    const active = Object.values(get().jobs).filter(isActive);
    const fresh = selections.filter(({ media, variant }) => {
      const url = media.type === 'photo' ? media.url : chosenVariant(media, variant)?.url;
      return !active.some((job) => job.media.key === media.key && job.url === url);
    });
    if (fresh.length === 0) {
      const existing = active.find((job) => selections.some(({ media }) => media.key === job.media.key));
      return existing?.batchId;
    }

    const batchId = nextId('batch');
    const now = Date.now();
    const jobs: DownloadJob[] = fresh.map(({ media, variant }) => {
      const chosen = chosenVariant(media, variant);
      return {
        id: nextId('job'),
        batchId,
        postId: post.id,
        media,
        variant: chosen,
        url: media.type === 'photo' ? media.url : (chosen as VideoVariant).url,
        fileName: mediaFileName(post, media),
        status: 'queued',
        stage: 'download',
        bytesWritten: 0,
        expectedBytes: chosen?.estimatedBytes,
        savedToPhotos: false,
        createdAt: now,
      };
    });
    set((state) => ({
      jobs: { ...state.jobs, ...Object.fromEntries(jobs.map((job) => [job.id, job])) },
      batches: { ...state.batches, [batchId]: { id: batchId, post, jobIds: jobs.map((job) => job.id), origin, createdAt: now } },
      order: [batchId, ...state.order],
    }));
    for (const job of jobs) queue.push(job.id);
    pump();
    return batchId;
  },

  cancel: (jobId) => {
    const job = get().jobs[jobId];
    // A save to Photos can't be stopped once it has started, so that job finishes (and is recorded).
    if (!job || !isActive(job) || job.status === 'saving') return;
    const index = queue.indexOf(jobId);
    if (index !== -1) queue.splice(index, 1);
    const attempt = running.get(jobId);
    running.delete(jobId);
    attempt?.controller.abort();
    patch(jobId, { status: 'cancelled', finishedAt: Date.now(), speed: undefined });
    // The slot is free now, whenever the cancelled transfer actually stops.
    if (attempt) pump();
  },

  cancelBatch: (batchId) => {
    const jobIds = get().batches[batchId]?.jobIds ?? [];
    // Queued jobs first: cancelling a running one starts the next in the queue, which mustn't be one of these.
    const queued = jobIds.filter((jobId) => get().jobs[jobId]?.status === 'queued');
    for (const jobId of [...queued, ...jobIds.filter((jobId) => !queued.includes(jobId))]) get().cancel(jobId);
  },

  retry: (jobId) => {
    const job = get().jobs[jobId];
    if (!job || (job.status !== 'failed' && job.status !== 'cancelled')) return;
    patch(jobId, { status: 'queued', error: undefined, finishedAt: undefined, speed: undefined });
    queue.push(jobId);
    pump();
  },

  retryBatch: (batchId) => {
    for (const jobId of get().batches[batchId]?.jobIds ?? []) get().retry(jobId);
  },

  retryOffline: () => {
    for (const job of Object.values(get().jobs)) {
      if (job.status === 'failed' && job.error?.code === 'offline') get().retry(job.id);
    }
  },

  dismiss: (batchId) => {
    const batch = get().batches[batchId];
    if (!batch) return;
    const jobs = batch.jobIds.map((jobId) => get().jobs[jobId]).filter((job): job is DownloadJob => !!job);
    if (jobs.some(isActive)) return;
    // Temporary files that never made it anywhere can go now.
    for (const job of jobs) if (job.fileUri && !job.libraryItemId) deleteFile(job.fileUri);
    set((state) => {
      const nextJobs = { ...state.jobs };
      for (const jobId of batch.jobIds) delete nextJobs[jobId];
      const batches = { ...state.batches };
      delete batches[batchId];
      return { jobs: nextJobs, batches, order: state.order.filter((id) => id !== batchId) };
    });
  },
}));

let initialized = false;

/**
 * Call once at startup: removes partial downloads left behind when the app was closed, and retries
 * downloads that failed for lack of a connection (from the start) as soon as the device is back online.
 */
export function initDownloads(): void {
  if (initialized) return;
  initialized = true;
  if (running.size === 0) clearTempDownloads();
  onReconnect(() => useDownloads.getState().retryOffline());
}

function patch(jobId: string, changes: Partial<DownloadJob>): void {
  useDownloads.setState((state) => {
    const job = state.jobs[jobId];
    if (!job) return {};
    return { jobs: { ...state.jobs, [jobId]: { ...job, ...changes } } };
  });
}

function pump(): void {
  while (running.size < MAX_CONCURRENT && queue.length > 0) {
    const jobId = queue.shift() as string;
    const job = useDownloads.getState().jobs[jobId];
    if (job?.status !== 'queued') continue;
    attempts += 1;
    const attempt: Attempt = { jobId, folder: `${jobId}-${attempts}`, controller: new AbortController() };
    running.set(jobId, attempt);
    void run(attempt).finally(() => {
      // A cancelled attempt gave its slot up already.
      if (!isCurrent(attempt)) return;
      running.delete(jobId);
      pump();
    });
  }
}

function libraryItemFor(job: DownloadJob, batch: Batch, fileUri: string | undefined, bytes: number | undefined): LibraryItem {
  const { post } = batch;
  const source = post.mediaSource;
  const author = source?.author ?? post.author;
  const { media } = job;
  const quality = media.type === 'video' ? job.variant?.label : undefined;
  return {
    id: `${media.key}:${quality ?? media.type}`,
    postId: source?.id ?? post.id,
    postUrl: source?.url ?? post.url,
    mediaKey: media.key,
    mediaIndex: media.index,
    mediaCount: post.media.length,
    type: media.type,
    quality,
    width: job.variant?.width ?? media.width,
    height: job.variant?.height ?? media.height,
    aspectRatio: media.aspectRatio,
    durationMs: media.type === 'video' ? media.durationMs : undefined,
    bytes,
    author: {
      name: author.name,
      handle: author.handle,
      avatarUrl: author.avatarUrl,
      avatarShape: author.avatarShape,
      verified: author.verified,
    },
    text: post.text.slice(0, 500),
    quotedFrom: source ? post.author.handle : undefined,
    thumbnailUrl: media.thumbnail.medium,
    sourceUrl: job.url,
    fileName: job.fileName,
    fileUri,
    savedToPhotos: job.savedToPhotos,
    savedAt: Date.now(),
  };
}

/** Refuses to start a download that wouldn't fit (with a margin), when both sizes are known. */
async function ensureSpace(expected: number | undefined): Promise<void> {
  if (expected === undefined) return;
  const free = await availableBytes();
  if (free !== undefined && free < expected * 1.1 + SPACE_MARGIN_BYTES) {
    throw new EngineError('storage_full', 'Not enough storage', { detail: `need ~${expected} B, free ${free} B` });
  }
}

async function run(attempt: Attempt): Promise<void> {
  const { jobId } = attempt;
  const { signal } = attempt.controller;
  const settings = getSettings();
  // A download has to end up somewhere: with Photos off, the app copy is always kept.
  const keepCopy = settings.keepInLibrary || !settings.saveToPhotos;
  const initial = useDownloads.getState().jobs[jobId];
  const batch = initial ? useDownloads.getState().batches[initial.batchId] : undefined;
  if (!initial || !batch) return;
  // Once cancelled, this attempt stops at its next step and changes nothing.
  const update = (changes: Partial<DownloadJob>) => {
    if (isCurrent(attempt)) patch(jobId, changes);
  };
  const ensureCurrent = () => {
    if (!isCurrent(attempt)) throw new EngineError('cancelled', 'Cancelled');
  };

  try {
    // 1. Download into this attempt's temporary folder, unless a previous attempt already has the file
    //    (save-only retry). Only finished files move to the library, so nothing partial ever lands there.
    let fileUri = initial.fileUri && fileExists(initial.fileUri) ? initial.fileUri : undefined;
    let bytes = fileUri ? initial.bytesWritten : undefined;
    if (!fileUri) {
      update({
        status: 'downloading',
        stage: 'download',
        bytesWritten: 0,
        totalBytes: undefined,
        fileUri: undefined,
        startedAt: Date.now(),
      });
      await ensureSpace(initial.expectedBytes);
      ensureCurrent();

      let lastEmit = 0;
      let lastBytes = 0;
      let lastTime = Date.now();
      let speed: number | undefined;
      const result = await downloadFile({
        url: initial.url,
        destination: tempDownloadUri(attempt.folder, initial.fileName),
        signal,
        onProgress: ({ bytesWritten, totalBytes }) => {
          const now = Date.now();
          if (now - lastEmit < PROGRESS_INTERVAL_MS && bytesWritten !== totalBytes) return;
          const elapsed = (now - lastTime) / 1000;
          if (elapsed > 0.05) {
            const instant = (bytesWritten - lastBytes) / elapsed;
            speed = speed === undefined ? instant : speed * 0.7 + instant * 0.3;
            lastBytes = bytesWritten;
            lastTime = now;
          }
          lastEmit = now;
          update({ bytesWritten, totalBytes, speed });
        },
      });
      if (!isCurrent(attempt)) {
        deleteFile(result.uri);
        return;
      }
      fileUri = result.uri;
      bytes = result.bytes;
      update({ fileUri, bytesWritten: result.bytes, totalBytes: result.bytes, speed: undefined });
    }

    // 2. Record it in the Library as soon as the app has its copy. Without a library entry yet, the file is
    //    still the temporary download (this step moves it and records the entry together).
    let libraryItemId = useDownloads.getState().jobs[jobId]?.libraryItemId;
    if (keepCopy && !libraryItemId) {
      fileUri = moveToLibrary(fileUri, initial.fileName);
      const item = libraryItemFor({ ...initial, savedToPhotos: false }, batch, fileUri, bytes);
      useLibrary.getState().upsert(item);
      libraryItemId = item.id;
      update({ fileUri, libraryItemId });
    }

    // 3. Save to Photos.
    const current = useDownloads.getState().jobs[jobId];
    if (settings.saveToPhotos && !current?.savedToPhotos) {
      update({ status: 'saving', stage: 'save' });
      await saveToPhotos(fileUri);
      ensureCurrent();
      update({ savedToPhotos: true });
      if (libraryItemId) useLibrary.getState().update(libraryItemId, { savedToPhotos: true });
    }

    // 4. Not keeping a copy: record the history entry and drop the temporary file.
    if (!keepCopy && !libraryItemId) {
      const item = libraryItemFor({ ...initial, savedToPhotos: true }, batch, undefined, bytes);
      useLibrary.getState().upsert(item);
      deleteFile(fileUri);
      update({ libraryItemId: item.id, fileUri: undefined });
    }

    update({ status: 'done', finishedAt: Date.now(), error: undefined });
  } catch (raw) {
    // Cancelled: cancel() has already marked the job.
    if (!isCurrent(attempt)) return;
    let error = toEngineError(raw, 'unknown');
    if (error.code === 'cancelled') {
      update({ status: 'cancelled', finishedAt: Date.now(), speed: undefined });
      return;
    }
    if ((error.code === 'download_failed' || error.code === 'network' || error.code === 'unknown') && (await checkOffline())) {
      error = new EngineError('offline', "You're offline", { detail: error.detail, cause: error });
    }
    const stage: JobStage = useDownloads.getState().jobs[jobId]?.fileUri ? 'save' : 'download';
    update({
      status: 'failed',
      stage,
      error: { code: error.code, message: error.message, detail: error.detail, status: error.status },
      finishedAt: Date.now(),
      speed: undefined,
    });
  }
}

/** Size used for progress: the server's figure, else the estimate. */
export function jobSize(job: DownloadJob): number | undefined {
  return job.totalBytes ?? job.expectedBytes;
}

/**
 * Progress of one job, 0–1. Undefined when the size is unknown (show an indeterminate indicator).
 * Estimated sizes are capped at 95% so the bar never claims to be done early.
 */
export function jobProgress(job: DownloadJob): number | undefined {
  if (job.status === 'done' || job.status === 'saving' || (job.status === 'failed' && job.stage === 'save')) return 1;
  if (job.totalBytes) return Math.min(1, job.bytesWritten / job.totalBytes);
  if (job.expectedBytes) return Math.min(0.95, job.bytesWritten / job.expectedBytes);
  return job.status === 'downloading' ? undefined : 0;
}

/** Overall progress for a batch, 0–1, weighting each job by its (estimated) size. */
export function batchProgress(jobs: DownloadJob[]): number {
  if (jobs.length === 0) return 0;
  let done = 0;
  let total = 0;
  for (const job of jobs) {
    const size = jobSize(job) ?? 5_000_000;
    total += size;
    done += size * (jobProgress(job) ?? 0);
  }
  return total > 0 ? Math.min(1, done / total) : 0;
}

/** Seconds remaining for a downloading job, when speed and size are known. */
export function jobEta(job: DownloadJob): number | undefined {
  const size = jobSize(job);
  if (job.status !== 'downloading' || !job.speed || !size) return undefined;
  const remaining = size - job.bytesWritten;
  return remaining > 0 ? remaining / job.speed : undefined;
}

export type BatchState = 'active' | 'done' | 'failed' | 'partial' | 'cancelled';

/** Summarizes a batch for headers, toasts and announcements. */
export function batchState(jobs: DownloadJob[]): BatchState {
  if (jobs.some(isActive)) return 'active';
  const done = jobs.filter((job) => job.status === 'done').length;
  if (done === jobs.length) return 'done';
  if (done > 0) return 'partial';
  if (jobs.every((job) => job.status === 'cancelled')) return 'cancelled';
  return 'failed';
}

/** Jobs of a batch, in selection order. */
export function batchJobs(batchId: string): DownloadJob[] {
  const { batches, jobs } = useDownloads.getState();
  return (batches[batchId]?.jobIds ?? []).map((id) => jobs[id]).filter((job): job is DownloadJob => !!job);
}
