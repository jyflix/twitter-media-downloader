/**
 * Download manager (DESIGN.md 9.5–9.7, 8.7–8.11): turns "save these media items from this post" into jobs that
 * download, save to Photos and land in the Library, with live progress, pause and resume, cancel with Undo, and retry.
 *
 * Job lifecycle: queued → downloading → saving → done. Along the way a job may be
 * - paused: offline (it continues by itself once the connection is back), held for a cancel's Undo window (`pause`,
 *   then `resume` or `cancel`), or found part-way at launch on Android (it continues on a tap);
 * - ready: downloaded but not saved yet (iOS finished it in the background, or the app stopped while saving);
 * - failed at a stage (`resolve`, `download` or `save`), so Retry runs only what's left: Android resumes the bytes it
 *   kept, and a save-only retry reuses the file;
 * - cancelled, or interrupted (found unfinished at launch with nothing to continue from).
 *
 * At most two jobs run at once. Each run of a job is an `Attempt` that downloads into a folder of its own
 * (Caches/downloads/<job>-<attempt>), and only the job's current attempt may change it: a cancelled run that is still
 * winding down changes nothing. Unfinished jobs are written to Documents/transfers.json, and `reconcileTransfers()`
 * picks them up at launch (9.7).
 */
import { addNetworkStateListener } from 'expo-network';
import { AppState, type AppStateStatus, Platform } from 'react-native';
import { create } from 'zustand';

import {
  EngineError,
  type EngineErrorCode,
  type Media,
  type MediaType,
  mediaFileName,
  type Post,
  toEngineError,
  type VideoMedia,
  type VideoVariant,
} from '@/engine';
import { hasMockMark, MOCK_UNKNOWN_MARK, mockFreeSpace, withMockMarksOf } from '@/engine/mock';

import { isMockEngine, xClient } from './client';
import { type DownloadOutcome, type DownloadProgress, downloadFile } from './downloader';
import {
  availableBytes,
  deleteFile,
  deleteTempFolder,
  fileExists,
  fileSize,
  libraryFileUri,
  moveToLibrary,
  readTransferRecords,
  tempDownloadUri,
  tempFileUri,
  tempFolderOf,
  tempFolders,
  writeTransferRecords,
} from './files';
import { type LibraryItem, useLibrary } from './library';
import { checkOffline, isOfflineState, offlineWithin } from './network';
import { getPhotosAccess, saveToPhotos } from './saver';
import { getSettings } from './settings';
import { resolvePolicy, timings } from './timings';

// --- Types ---------------------------------------------------------------------------------------

export type JobStatus = 'queued' | 'downloading' | 'paused' | 'saving' | 'ready' | 'done' | 'failed' | 'cancelled' | 'interrupted';
/** The step a job is at, or stopped at: fetching its post again (Download again, 9.7), downloading, or saving. */
export type JobStage = 'resolve' | 'download' | 'save';
/** Why a paused job is paused (9.6). */
export type PauseReason = 'offline' | 'cancel' | 'relaunch';
/** Where the save request came from (affects copy, e.g. "Saved from your share"). */
export type SaveOrigin = 'share' | 'clipboard' | 'input' | 'library';

/** The space check of a download (8.7). */
export interface SpaceCheck {
  /** Free bytes: measured, plus what a deletion still in its Undo window holds. */
  free: number;
  /** Bytes needed: what's left of the download × 1.1 + SPACE_MARGIN_BYTES, plus what other running downloads still need. */
  need: number;
  fits: boolean;
  /** Bytes to free up: need − free, never less than 1 MB. 0 when it fits. */
  shortfall: number;
  /** The largest smaller variant of the same video that fits ("Save in 360p"). */
  smaller?: VideoVariant;
}

export interface JobError {
  code: EngineErrorCode;
  message: string;
  detail?: string;
  status?: number;
  /** `storage_full`: the space check, measured again whenever the app returns to the foreground. */
  space?: SpaceCheck;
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
  /** Why it's paused, while `paused`. */
  pauseReason?: PauseReason;
  /** While held for a cancel's Undo window: what Undo returns to. */
  beforeHold?: { status: JobStatus; pauseReason?: PauseReason };
  bytesWritten: number;
  /** Size reported by the server; undefined until known. */
  totalBytes?: number;
  /** Size estimated from bitrate × duration, for progress before the server answers. */
  expectedBytes?: number;
  /** Smoothed transfer speed in bytes per second (while downloading). */
  speed?: number;
  /** When bytes last arrived (epoch ms). Stalls are derived from it (9.5). */
  lastProgressAt?: number;
  /** A silent retry is under way (8.11): the transfer shows its stall state, not an error. */
  retrying?: boolean;
  /** Bytes a resume won't fetch again: Android's partial file, or what an iOS pause kept (the 8.7 mini bar). */
  keptBytes: number;
  /** The partial download those bytes are in. */
  partialUri?: string;
  /** What continues it: `DownloadTask` resume data (on Android, the partial file's size). */
  resumeData?: string;
  error?: JobError;
  /** The downloaded file (library copy, or a temporary file when copies aren't kept). */
  fileUri?: string;
  savedToPhotos: boolean;
  libraryItemId?: string;
  /** Download again (9.7): the post is fetched again first, for fresh media URLs. */
  refetch?: boolean;
  /** The failure or interruption was seen (the TransferPill was tapped, or the notice dismissed). */
  reviewed?: boolean;
  /** Runs started so far. Each downloads into a folder of its own. */
  attempts: number;
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
}

export interface Batch {
  id: string;
  post: Post;
  /** Its jobs, in selection order. */
  jobIds: string[];
  origin: SaveOrigin;
  createdAt: number;
  /** Rebuilt from the job records at launch (9.7). */
  restored?: boolean;
  /** Its notice was dismissed on the Save screen: kept bytes stay until the post leaves the screen (8.7). */
  dismissed?: boolean;
  /** The Save screen showed its done state, so the TransferPill doesn't say "Saved…" again (6.20). */
  doneShown?: boolean;
}

export interface Selection {
  media: Media;
  /** The quality to download; defaults to the best variant. Ignored for GIFs and photos. */
  variant?: VideoVariant;
}

/** What a cancel put on hold, for the Undo bar (9.6): "Canceled 3 items", "Canceled 2 items · 2 saved". */
export interface CancelCounts {
  canceled: number;
  saved: number;
}

/** Bytes a deletion still in its Undo window holds (6.21). They count as free space (8.7). */
export interface PendingRelease {
  bytes: number;
  /** Runs the deletion now and ends its Undo window. Retry and Save smaller do this first (8.7). */
  commit: () => void;
}

export interface DownloadsState {
  jobs: Record<string, DownloadJob>;
  batches: Record<string, Batch>;
  /** Batch ids, newest first. */
  order: string[];
  /** The batch the Save screen shows. Its state shows there, so the TransferPill leaves it out. */
  screenBatchId?: string;
}

interface DownloadsStore extends DownloadsState {
  /**
   * Saves the selected media; returns the batch id. The same selection as a cancel in its Undo window acts as Undo,
   * and as an unfinished batch (failed, paused, ready, interrupted) continues it. Media already in progress isn't
   * queued twice. Anything else first commits a cancel in its Undo window (9.6).
   */
  start: (post: Post, selections: Selection[], origin: SaveOrigin) => string | undefined;
  /** Cancel × (9.6): holds the job, bytes kept, for the Undo window. False when it can't be held (saving, finished). */
  pause: (jobId: string) => boolean;
  /** Cancel × on a batch: holds every unfinished item. A save to Photos that has started finishes. */
  pauseBatch: (batchId: string) => CancelCounts;
  /** Undo, or Resume on a relaunch row (Android): continues from the kept bytes. */
  resume: (jobId: string) => void;
  resumeBatch: (batchId: string) => void;
  /** The TransferPill's "Paused · Resume": continues every job paused by a relaunch. */
  resumePaused: () => void;
  /** Stops a job at once and deletes what it kept (an Undo window's commit). A job saving to Photos finishes instead. */
  cancel: (jobId: string) => void;
  cancelBatch: (batchId: string) => void;
  /** Retries a failed or cancelled job (an interrupted one downloads again), at the front of the queue. */
  retry: (jobId: string) => void;
  /** Retries the batch's failed items (8.8). */
  retryBatch: (batchId: string) => void;
  /** A failed tile's or row's tap (6.12, 8.8): retries that item of the batch alone. False when it isn't failed. */
  retryItem: (batchId: string, mediaKey: string) => boolean;
  /** Save on a "Ready to save" row (9.7). */
  saveReady: (jobId: string) => void;
  /** The TransferPill's "N downloads ready · Save". */
  saveAllReady: () => void;
  /** Download again on an interrupted row: fetches the post again for fresh URLs, same quality or the closest lower. */
  downloadAgain: (jobId: string) => void;
  /** "Save in 360p" after `storage_full` (8.7): drops the bigger download and starts the smaller variant. Returns its batch id. */
  saveSmaller: (jobId: string) => string | undefined;
  /** Dismiss × on a failure (8.7): kept bytes stay while the post is on the Save screen, and the pill won't show it. */
  dismiss: (batchId: string) => void;
  /**
   * "Clear finished" (7.9): takes finished batches off the lists, relaunch rows included, for an Undo window (0.2).
   * Their leftover files stay until `commitClear()`; `undoClear()` puts the batches back. Undefined when nothing
   * could be cleared.
   */
  clearFinished: () => ClearedTransfers | undefined;
  undoClear: (cleared: ClearedTransfers) => void;
  /** The Undo window ended: the cleared batches' leftover files go. */
  commitClear: (cleared: ClearedTransfers) => void;
  /** Tells the store which batch the Save screen shows (undefined when none). */
  setScreenBatch: (batchId: string | undefined) => void;
  /** The Save screen showed the batch's done state: the TransferPill leaves its "Saved…" out (6.20). */
  markDoneShown: (batchId: string) => void;
  /** The TransferPill was tapped: failures and interruptions so far are seen. */
  markReviewed: () => void;
}

// --- Constants and module state ------------------------------------------------------------------

const MAX_CONCURRENT = 2;
/** Free space kept beyond a download (8.7). */
export const SPACE_MARGIN_BYTES = 50 * 1024 * 1024;
/** The smallest shortfall a storage notice names ("about 1 MB", 8.7). */
const MIN_SHORTFALL_BYTES = 1_000_000;
/** HTTP statuses after which the post is fetched again for a fresh media URL (8.7). */
const STALE_URL_STATUSES: ReadonlySet<number> = new Set([403, 404, 410]);
/** Resolve errors that make a row "Unavailable" (9.7). */
const GONE_CODES: ReadonlySet<EngineErrorCode> = new Set(['not_found', 'unavailable', 'no_media']);
/** Delay before the silent retry of a save Photos refused (8.11). */
const SAVE_RETRY_MS = 1000;
/** How often a running download is checked for a stall. */
const STALL_CHECK_MS = 1000;
/** While offline, how often the connection is checked besides expo-network's events. */
const OFFLINE_POLL_MS = 5000;
/** Job records are written on every status change, and at most this often for progress (9.7). */
const RECORDS_PROGRESS_MS = 5000;
/** Relaunch rows stay this long at most (9.7). */
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const RECORDS_VERSION = 1;

let sequence = 0;
const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(sequence++).toString(36)}`;

/** A batch-wide stop (`storage_full`, `permission_denied`) that fails the job the attempt runs. */
interface Stop {
  error: EngineError;
  space?: SpaceCheck;
}

/**
 * One run of a job. Cancelling retires it at once (the native transfer may take a while to stop, or on Android never
 * settle), and a retired attempt must leave the job and the library alone.
 */
interface Attempt {
  jobId: string;
  /** Its own download folder, so a later attempt never shares (or loses) a file with this one. */
  folder: string;
  /** Cancels it. */
  controller: AbortController;
  /** Pauses the download operation under way. */
  pauseOperation?: AbortController;
  /** Why the manager paused that operation. */
  pausedFor?: 'offline' | 'stall' | 'stallFail';
  /** Held for a cancel's Undo window: the attempt waits, bytes kept, without a slot. */
  hold?: 'cancel';
  /** Another item of the batch failed in a way this one will too (8.8). */
  stop?: Stop;
  /** Wakes the attempt from a wait: Undo, a reconnect, a cancel, a stop. */
  wake?: () => void;
  /** When bytes last arrived; online time without bytes ends in a silent resume, then a failure (8.7). */
  lastByteAt: number;
  /** Bytes of the file arrived in this attempt: a stale media URL is fetched again only before the first (8.11). */
  received: boolean;
  /** Silent retries, each spent once per attempt (8.11). */
  spent: { stallResume: boolean; refetch: boolean; connection: boolean; save: boolean };
}

/** A step failed: the job fails at `stage`. */
class JobFailure extends Error {
  constructor(
    readonly error: EngineError,
    readonly stage: JobStage,
    readonly space?: SpaceCheck,
  ) {
    super(error.message);
  }
}

type Finished = Extract<DownloadOutcome, { status: 'done' }>;

/** Jobs waiting for a slot, in order. */
const queue: string[] = [];
/** Attempts holding one of the MAX_CONCURRENT slots, in the order they got it. */
const running = new Set<Attempt>();
/** The current attempt of each job: the only one allowed to change it. */
const owners = new Map<string, Attempt>();
/** iOS: downloads that finished in the background and save at the next `active` (9.7). */
const finishedInBackground = new Set<string>();
/** Mock builds: jobs whose scripted unexpected failure (5016) has happened. */
const mockFailures = new Set<string>();
let pendingRelease: PendingRelease | undefined;

/** The OS reports no connection. */
let offline = false;
/** Downloads wait: offline, or back online for less than `timings.reconnectDelay`. */
let networkHold = false;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let offlinePoll: ReturnType<typeof setInterval> | undefined;

// --- Store ---------------------------------------------------------------------------------------

export const useDownloads = create<DownloadsStore>()((_, get) => ({
  jobs: {},
  batches: {},
  order: [],
  screenBatchId: undefined,

  start: (post, selections, origin) => startSave(post, selections, origin),
  pause: (jobId) => holdJobs([jobId]).canceled > 0,
  pauseBatch: (batchId) => holdJobs(get().batches[batchId]?.jobIds ?? []),
  resume: (jobId) => resumeJobs([jobId]),
  resumeBatch: (batchId) => resumeJobs(get().batches[batchId]?.jobIds ?? []),
  resumePaused: () => resumeJobs(idsWhere(get(), (job) => job.status === 'paused' && job.pauseReason === 'relaunch')),
  cancel: (jobId) => cancelJobs([jobId]),
  cancelBatch: (batchId) => cancelJobs(get().batches[batchId]?.jobIds ?? []),
  retry: (jobId) => retryJobs([jobId]),
  retryBatch: (batchId) => retryJobs((get().batches[batchId]?.jobIds ?? []).filter((jobId) => get().jobs[jobId]?.status === 'failed')),
  retryItem: (batchId, mediaKey) => {
    const job = retryableItem(get(), batchId, mediaKey);
    if (job) retryJobs([job.id]);
    return job !== undefined;
  },
  saveReady: (jobId) => saveReadyJobs([jobId]),
  saveAllReady: () => saveReadyJobs(idsWhere(get(), (job) => job.status === 'ready')),
  downloadAgain: (jobId) => downloadAgainJobs([jobId]),
  saveSmaller: (jobId) => saveSmallerVariant(jobId),
  dismiss: (batchId) => dismissBatch(batchId),
  clearFinished: () => clearFinishedBatches(),
  undoClear: (cleared) => restoreCleared(cleared),
  commitClear: (cleared) => commitCleared(cleared),
  setScreenBatch: (batchId) => showOnScreen(batchId),
  markDoneShown: (batchId) => {
    if (get().batches[batchId] && !get().batches[batchId]?.doneShown) patchBatch(batchId, { doneShown: true });
  },
  markReviewed: () => {
    for (const jobId of idsWhere(get(), (job) => (job.status === 'failed' || job.status === 'interrupted') && !job.reviewed)) {
      patch(jobId, { reviewed: true });
    }
  },
}));

useDownloads.subscribe(onDownloadsChange);

/**
 * Bytes a deletion in its Undo window holds count as free space until it commits or is undone (8.7). Pass undefined
 * when the window ends.
 */
export function setPendingRelease(release: PendingRelease | undefined): void {
  pendingRelease = release;
}

let initialized = false;

/**
 * Call once at startup: follows the connection (offline pauses, 9.6) and the app's state (9.7, 8.7), and after the
 * first frame reconciles the job records of the last run (`reconcileTransfers`).
 */
export function initDownloads(): void {
  if (initialized) return;
  initialized = true;
  addNetworkStateListener((state) => setOffline(isOfflineState(state)));
  void checkOffline().then((value) => {
    if (value) setOffline(true);
  });
  AppState.addEventListener('change', onAppStateChange);
  setTimeout(reconcileTransfers, 0);
}

// --- Actions -------------------------------------------------------------------------------------

function chosenVariant(media: Media, variant?: VideoVariant): VideoVariant | undefined {
  if (media.type === 'video') return variant ?? media.variants[0];
  if (media.type === 'gif') return media.variant;
  return undefined;
}

const urlOf = (media: Media, variant: VideoVariant | undefined) => (media.type === 'photo' ? media.url : (variant as VideoVariant).url);

function startSave(post: Post, selections: Selection[], origin: SaveOrigin): string | undefined {
  if (selections.length === 0) return undefined;
  const wanted = selections.map(({ media, variant }) => {
    const chosen = chosenVariant(media, variant);
    return { media, variant: chosen, url: urlOf(media, chosen) };
  });
  const matches = (job: DownloadJob, item: (typeof wanted)[number]) => job.media.key === item.media.key && job.url === item.url;
  const sameSelection = (jobs: DownloadJob[]) =>
    jobs.length === wanted.length && wanted.every((item) => jobs.some((job) => matches(job, item)));

  // 1. The same selection as a cancel in its Undo window acts as Undo; any other save commits that cancel first (9.6).
  const held = Object.values(useDownloads.getState().jobs).filter(isHeld);
  const heldBatches = [...new Set(held.map((job) => job.batchId))];
  const undone = heldBatches.find((batchId) => sameSelection(held.filter((job) => job.batchId === batchId)));
  if (undone) {
    resumeJobs(held.filter((job) => job.batchId === undone).map((job) => job.id));
    return undone;
  }
  cancelJobs(held.map((job) => job.id));

  // 2. The same selection as an unfinished batch continues it: kept bytes after Dismiss (8.7), failures, relaunch rows.
  const state = useDownloads.getState();
  for (const batchId of state.order) {
    const jobs = jobsOf(state, batchId);
    if (!sameSelection(jobs)) continue;
    const unfinished = jobs.filter(
      (job) =>
        job.status === 'failed' ||
        job.status === 'ready' ||
        job.status === 'interrupted' ||
        (job.status === 'paused' && job.pauseReason === 'relaunch'),
    );
    if (unfinished.length === 0 || jobs.some(isLive)) continue;
    if (state.batches[batchId]?.dismissed) patchBatch(batchId, { dismissed: undefined });
    retryJobs(unfinished.filter((job) => job.status === 'failed' || job.status === 'interrupted').map((job) => job.id));
    resumeJobs(unfinished.filter((job) => job.status === 'paused').map((job) => job.id));
    saveReadyJobs(unfinished.filter((job) => job.status === 'ready').map((job) => job.id));
    return batchId;
  }

  // 3. One job per file, or two would both save it. Media already in progress isn't queued twice, and media waiting
  //    to go on (Ready to save, a relaunch row) goes on instead of downloading again.
  const others = Object.values(state.jobs);
  const taken = [...others.filter(isLive), ...others.filter(isWaiting)].filter((job) => wanted.some((item) => matches(job, item)));
  saveReadyJobs(taken.filter((job) => job.status === 'ready').map((job) => job.id));
  resumeJobs(taken.filter((job) => job.status === 'paused').map((job) => job.id));
  const fresh = wanted.filter((item) => !taken.some((job) => matches(job, item)));
  if (fresh.length === 0) return taken[0]?.batchId;
  // A failed or interrupted job for the same file gives way to the new one: a Retry of it, or the automatic one once
  // Photos access is back (8.7), would save the file a second time.
  supersede(others.filter((job) => (job.status === 'failed' || job.status === 'interrupted') && fresh.some((item) => matches(job, item))));

  const batchId = nextId('batch');
  const now = Date.now();
  const jobs: DownloadJob[] = fresh.map(({ media, variant, url }) => ({
    id: nextId('job'),
    batchId,
    postId: post.id,
    media,
    variant,
    url,
    fileName: mediaFileName(post, media),
    status: 'queued',
    stage: 'download',
    bytesWritten: 0,
    expectedBytes: variant?.estimatedBytes,
    keptBytes: 0,
    savedToPhotos: false,
    attempts: 0,
    createdAt: now,
  }));
  useDownloads.setState((current) => ({
    jobs: { ...current.jobs, ...Object.fromEntries(jobs.map((job) => [job.id, job])) },
    batches: { ...current.batches, [batchId]: { id: batchId, post, jobIds: jobs.map((job) => job.id), origin, createdAt: now } },
    order: [batchId, ...current.order],
  }));
  // The save on the Save screen goes to the front of the queue, without stopping what runs (9.5).
  enqueue(
    jobs.map((job) => job.id),
    origin !== 'library',
  );
  pump();
  return batchId;
}

/** Waiting to go on: downloaded but not saved (Ready to save), or a relaunch row with bytes to continue (9.7). */
function isWaiting(job: DownloadJob): boolean {
  return job.status === 'ready' || (job.status === 'paused' && job.pauseReason === 'relaunch');
}

/** Ends stopped jobs whose file a new job saves instead. Like a cancel, never shown (8.10); the Library keeps its items. */
function supersede(jobs: DownloadJob[]): void {
  for (const job of jobs) {
    discardFiles(job);
    patch(job.id, {
      status: 'cancelled',
      finishedAt: Date.now(),
      keptBytes: 0,
      partialUri: undefined,
      resumeData: undefined,
      fileUri: job.libraryItemId ? job.fileUri : undefined,
    });
  }
}

/** Cancel × (9.6): holds jobs for the Undo window with their bytes kept. Queued ones first, so no freed slot starts them. */
function holdJobs(jobIds: string[]): CancelCounts {
  const { jobs } = useDownloads.getState();
  const holdable = jobIds.filter((jobId) => {
    const job = jobs[jobId];
    return !!job && (job.status === 'queued' || job.status === 'downloading' || (job.status === 'paused' && job.pauseReason !== 'cancel'));
  });
  for (const jobId of holdable) removeFromQueue(jobId);
  let freed = false;
  for (const jobId of holdable) {
    const job = jobs[jobId] as DownloadJob;
    patch(jobId, {
      status: 'paused',
      pauseReason: 'cancel',
      beforeHold: { status: job.status, pauseReason: job.pauseReason },
      speed: undefined,
      retrying: false,
    });
    const attempt = owners.get(jobId);
    if (!attempt) continue;
    attempt.hold = 'cancel';
    freed = running.delete(attempt) || freed;
    attempt.pauseOperation?.abort();
    attempt.wake?.();
  }
  // The slot is free now, whenever the paused transfer actually stops.
  if (freed) pump();
  return { canceled: holdable.length, saved: jobIds.filter((jobId) => jobs[jobId]?.status === 'done').length };
}

/** Undo, or Resume on a relaunch row. Jobs that were running go first, then the ones that were waiting. */
function resumeJobs(jobIds: string[]): void {
  const { jobs } = useDownloads.getState();
  const first: string[] = [];
  const then: string[] = [];
  for (const jobId of jobIds) {
    const job = jobs[jobId];
    if (job?.status !== 'paused') continue;
    if (job.pauseReason === 'relaunch') {
      patch(jobId, { status: 'queued', pauseReason: undefined });
      first.push(jobId);
      continue;
    }
    if (job.pauseReason !== 'cancel') continue;
    const before = job.beforeHold;
    if (!owners.has(jobId) && before?.status === 'paused') {
      // A relaunch row held and undone stays a relaunch row.
      patch(jobId, { status: 'paused', pauseReason: before.pauseReason, beforeHold: undefined });
      continue;
    }
    patch(jobId, { status: 'queued', pauseReason: undefined, beforeHold: undefined });
    (owners.has(jobId) ? first : then).push(jobId);
  }
  enqueue([...first, ...then], true);
  pump();
}

/** Statuses `cancel` stops. A save to Photos can't be stopped once it has started, so that job finishes instead. */
const CANCELLABLE: ReadonlySet<JobStatus> = new Set(['queued', 'downloading', 'paused']);

function cancelJobs(jobIds: string[]): void {
  const { jobs } = useDownloads.getState();
  const targets = jobIds.map((jobId) => jobs[jobId]).filter((job): job is DownloadJob => !!job && CANCELLABLE.has(job.status));
  // Queued jobs first: cancelling a running one starts the next in the queue, which mustn't be one of these.
  for (const job of targets) removeFromQueue(job.id);
  let freed = false;
  for (const job of targets) {
    const attempt = owners.get(job.id);
    owners.delete(job.id);
    if (attempt) {
      freed = running.delete(attempt) || freed;
      attempt.controller.abort();
      attempt.wake?.();
    }
    // A transfer that is still stopping may write into its folder: the next launch deletes the empty folder.
    discardFiles(job, !!attempt);
    finishedInBackground.delete(job.id);
    patch(job.id, {
      status: 'cancelled',
      pauseReason: undefined,
      beforeHold: undefined,
      finishedAt: Date.now(),
      speed: undefined,
      retrying: false,
      keptBytes: 0,
      partialUri: undefined,
      resumeData: undefined,
      fileUri: job.libraryItemId ? job.fileUri : undefined,
    });
  }
  // The slot is free now, whenever the cancelled transfer actually stops.
  if (freed) pump();
}

function retryJobs(jobIds: string[]): void {
  const { jobs } = useDownloads.getState();
  const again: string[] = [];
  const retried: string[] = [];
  for (const jobId of jobIds) {
    const job = jobs[jobId];
    if (job?.status === 'interrupted') again.push(jobId);
    if (job?.status !== 'failed' && job?.status !== 'cancelled') continue;
    // Bytes held by a deletion in its Undo window were counted as free: make them free for real (8.7).
    if (job.error?.code === 'storage_full') commitPendingRelease();
    patch(jobId, {
      status: 'queued',
      error: undefined,
      finishedAt: undefined,
      speed: undefined,
      retrying: false,
      reviewed: undefined,
      ...(job.status === 'cancelled' ? { bytesWritten: 0, stage: 'download' as const } : {}),
    });
    retried.push(jobId);
  }
  if (again.length > 0) downloadAgainJobs(again);
  enqueue(retried, true);
  pump();
}

function saveReadyJobs(jobIds: string[]): void {
  const ready = jobIds.filter((jobId) => useDownloads.getState().jobs[jobId]?.status === 'ready');
  for (const jobId of ready) {
    finishedInBackground.delete(jobId);
    patch(jobId, { status: 'queued' });
  }
  enqueue(ready, true);
  pump();
}

function downloadAgainJobs(jobIds: string[]): void {
  const again: string[] = [];
  for (const jobId of jobIds) {
    const job = useDownloads.getState().jobs[jobId];
    if (!job || !(job.status === 'interrupted' || (job.status === 'failed' && job.stage === 'resolve'))) continue;
    discardFiles(job);
    patch(jobId, {
      status: 'queued',
      stage: 'resolve',
      refetch: true,
      error: undefined,
      reviewed: undefined,
      bytesWritten: 0,
      totalBytes: undefined,
      keptBytes: 0,
      partialUri: undefined,
      resumeData: undefined,
      fileUri: job.libraryItemId ? job.fileUri : undefined,
      finishedAt: undefined,
      speed: undefined,
    });
    again.push(jobId);
  }
  enqueue(again, true);
  pump();
}

function saveSmallerVariant(jobId: string): string | undefined {
  const { jobs, batches } = useDownloads.getState();
  const job = jobs[jobId];
  const batch = job && batches[job.batchId];
  const smaller = job?.error?.space?.smaller;
  if (!job || !batch || !smaller || job.status !== 'failed') return undefined;
  commitPendingRelease();
  // The kept bytes of the bigger file go (8.7).
  discardFiles(job);
  patch(jobId, { status: 'cancelled', keptBytes: 0, partialUri: undefined, resumeData: undefined, finishedAt: Date.now() });
  return startSave(batch.post, [{ media: job.media, variant: smaller }], batch.origin);
}

function dismissBatch(batchId: string): void {
  const state = useDownloads.getState();
  if (!state.batches[batchId]) return;
  const jobs = jobsOf(state, batchId);
  if (jobs.some(isLive)) return;
  for (const job of jobs) if ((job.status === 'failed' || job.status === 'interrupted') && !job.reviewed) patch(job.id, { reviewed: true });
  if (state.screenBatchId === batchId) patchBatch(batchId, { dismissed: true });
  else dropKept(batchId);
}

/** The bytes a failed batch kept for Retry go: its post left the Save screen, or the app went to the background (8.7). */
function dropKept(batchId: string): void {
  const state = useDownloads.getState();
  for (const job of jobsOf(state, batchId)) {
    if (job.status !== 'failed') continue;
    const tempFile = !!job.fileUri && !job.libraryItemId && tempFolderOf(job.fileUri) !== undefined;
    if (!job.partialUri && !tempFile) continue;
    discardFiles(job);
    patch(job.id, {
      partialUri: undefined,
      resumeData: undefined,
      keptBytes: 0,
      ...(tempFile ? { fileUri: undefined, stage: 'download' as const } : {}),
    });
  }
  if (state.batches[batchId]?.dismissed) patchBatch(batchId, { dismissed: undefined });
}

/** What "Clear finished" removes: finished jobs, and the relaunch rows (9.7). */
function isClearable(job: DownloadJob): boolean {
  return (
    job.status === 'done' ||
    job.status === 'failed' ||
    job.status === 'cancelled' ||
    job.status === 'interrupted' ||
    job.status === 'ready' ||
    (job.status === 'paused' && job.pauseReason === 'relaunch')
  );
}

/** Batches "Clear finished" took off the lists, with their jobs, until its Undo window ends (7.9, 0.2). */
export interface ClearedTransfers {
  readonly batches: readonly Batch[];
  readonly jobs: readonly DownloadJob[];
}

function clearFinishedBatches(): ClearedTransfers | undefined {
  const state = useDownloads.getState();
  // The post on the Save screen keeps its batch: the screen still shows it.
  const cleared = state.order.filter(
    (batchId) => batchId !== state.screenBatchId && jobsOf(state, batchId).every((job) => isClearable(job) && !owners.has(job.id)),
  );
  if (cleared.length === 0) return undefined;
  const taken: ClearedTransfers = {
    batches: cleared.flatMap((batchId) => state.batches[batchId] ?? []),
    jobs: cleared.flatMap((batchId) => jobsOf(state, batchId)),
  };
  // Off every list and the records at once; the files wait for the commit, so Undo restores exactly (0.2).
  const gone = new Set(cleared);
  useDownloads.setState((current) => {
    const jobs = { ...current.jobs };
    const batches = { ...current.batches };
    for (const batchId of cleared) {
      for (const jobId of current.batches[batchId]?.jobIds ?? []) delete jobs[jobId];
      delete batches[batchId];
    }
    return { jobs, batches, order: current.order.filter((batchId) => !gone.has(batchId)) };
  });
  return taken;
}

/** Undo of "Clear finished": the batches come back where they were, newest first. */
function restoreCleared(cleared: ClearedTransfers): void {
  useDownloads.setState((current) => {
    const back = cleared.batches.filter((batch) => !current.batches[batch.id]);
    if (back.length === 0) return current;
    const jobs = { ...current.jobs };
    const batches = { ...current.batches };
    for (const batch of back) batches[batch.id] = batch;
    for (const job of cleared.jobs) if (back.some((batch) => batch.id === job.batchId)) jobs[job.id] = job;
    const createdAt = (batchId: string) => batches[batchId]?.createdAt ?? 0;
    const order = [...current.order, ...back.map((batch) => batch.id)].sort((a, b) => createdAt(b) - createdAt(a));
    return { jobs, batches, order };
  });
}

/** The window ended: the leftover files of the cleared batches go. A batch Undo brought back keeps its files. */
function commitCleared(cleared: ClearedTransfers): void {
  const state = useDownloads.getState();
  for (const job of cleared.jobs) {
    if (state.batches[job.batchId]) continue;
    discardFiles(job);
    finishedInBackground.delete(job.id);
  }
}

function showOnScreen(batchId: string | undefined): void {
  const previous = useDownloads.getState().screenBatchId;
  if (previous === batchId) return;
  useDownloads.setState({ screenBatchId: batchId });
  if (previous && useDownloads.getState().batches[previous]?.dismissed) dropKept(previous);
}

function commitPendingRelease(): void {
  const release = pendingRelease;
  pendingRelease = undefined;
  release?.commit();
}

// --- Queue ---------------------------------------------------------------------------------------

function removeFromQueue(jobId: string): void {
  const index = queue.indexOf(jobId);
  if (index !== -1) queue.splice(index, 1);
}

function enqueue(jobIds: string[], front: boolean): void {
  for (const jobId of jobIds) removeFromQueue(jobId);
  if (front) queue.unshift(...jobIds);
  else queue.push(...jobIds);
}

function pump(): void {
  while (running.size < MAX_CONCURRENT && queue.length > 0) {
    const jobId = queue.shift() as string;
    if (useDownloads.getState().jobs[jobId]?.status !== 'queued') continue;
    const held = owners.get(jobId);
    if (held?.hold === 'cancel') {
      // Undo: the held attempt continues where it stopped.
      held.hold = undefined;
      running.add(held);
      held.wake?.();
      continue;
    }
    startAttempt(jobId);
  }
}

function startAttempt(jobId: string): void {
  const job = useDownloads.getState().jobs[jobId];
  if (!job) return;
  const previous = owners.get(jobId);
  if (previous) {
    running.delete(previous);
    previous.controller.abort();
    previous.wake?.();
  }
  const number = job.attempts + 1;
  const attempt: Attempt = {
    jobId,
    folder: `${jobId}-${number}`,
    controller: new AbortController(),
    lastByteAt: Date.now(),
    received: false,
    spent: { stallResume: false, refetch: false, connection: false, save: false },
  };
  patch(jobId, { attempts: number });
  owners.set(jobId, attempt);
  running.add(attempt);
  void run(attempt).finally(() => {
    const freed = running.delete(attempt);
    if (owners.get(jobId) === attempt) owners.delete(jobId);
    if (freed) pump();
  });
}

// --- Running a job -------------------------------------------------------------------------------

const isCurrent = (attempt: Attempt) => owners.get(attempt.jobId) === attempt;
const jobOf = (attempt: Attempt) => useDownloads.getState().jobs[attempt.jobId];

function patch(jobId: string, changes: Partial<DownloadJob>): void {
  useDownloads.setState((state) => {
    const job = state.jobs[jobId];
    return job ? { jobs: { ...state.jobs, [jobId]: { ...job, ...changes } } } : state;
  });
}

function patchBatch(batchId: string, changes: Partial<Batch>): void {
  useDownloads.setState((state) => {
    const batch = state.batches[batchId];
    return batch ? { batches: { ...state.batches, [batchId]: { ...batch, ...changes } } } : state;
  });
}

/** Changes the job, unless the attempt was cancelled or replaced. */
function update(attempt: Attempt, changes: Partial<DownloadJob>): void {
  if (isCurrent(attempt)) patch(attempt.jobId, changes);
}

async function run(attempt: Attempt): Promise<void> {
  const initial = jobOf(attempt);
  const batch = initial && useDownloads.getState().batches[initial.batchId];
  if (!initial || !batch) return;
  const settings = getSettings();
  // A download has to end up somewhere: with Photos off, the app copy is always kept.
  const keepCopy = settings.keepInLibrary || !settings.saveToPhotos;
  try {
    if (initial.refetch && !(await resolveStep(attempt))) return;

    // 1. Download, unless a finished file is still on disk (a save-only retry, a ready job). Only finished files move
    //    to the library, so nothing partial ever lands there.
    const current = jobOf(attempt);
    if (!current) return;
    if (!(current.fileUri && fileExists(current.fileUri))) {
      const file = await downloadStep(attempt);
      if (!file) return;
      update(attempt, {
        fileUri: file.uri,
        bytesWritten: file.bytes,
        totalBytes: file.bytes,
        speed: undefined,
        retrying: false,
        partialUri: undefined,
        resumeData: undefined,
        keptBytes: 0,
      });
      try {
        // In place before the system's deadline for a background download (9.7), unless held for an Undo window.
        if (attempt.hold !== 'cancel') placeFile(attempt, batch, keepCopy);
      } finally {
        await file.acknowledge();
      }
    }

    // 2. Held for an Undo window as the download finished: the file waits with the job.
    while (isCurrent(attempt) && attempt.hold === 'cancel') await sleepUntilWoken(attempt);
    if (!isCurrent(attempt)) return;
    // Only downloads stop for the rest of the batch; a finished file goes on to its save.
    attempt.stop = undefined;
    placeFile(attempt, batch, keepCopy);

    // 3. Save to Photos. iOS: a download that finished in the background saves at the next `active` (9.7).
    const downloaded = jobOf(attempt);
    if (settings.saveToPhotos && downloaded && !downloaded.savedToPhotos) {
      if (batch.restored && savedBeforeRelaunch(downloaded, useLibrary.getState().items)) {
        // The last run stopped after this save finished, before the job's record said so: Photos has it already (9.7).
        update(attempt, { savedToPhotos: true });
      } else {
        if (Platform.OS === 'ios' && AppState.currentState === 'background') {
          update(attempt, { status: 'ready', stage: 'save', speed: undefined });
          finishedInBackground.add(attempt.jobId);
          return;
        }
        await saveStep(attempt, batch);
      }
    }

    // 4. Not keeping a copy: record the history entry and drop the temporary file.
    const saved = jobOf(attempt);
    if (!keepCopy && saved && !saved.libraryItemId && isCurrent(attempt)) {
      const item = libraryItemFor({ ...saved, savedToPhotos: true }, batch, undefined, saved.bytesWritten);
      useLibrary.getState().upsert(item);
      discardFiles(saved);
      update(attempt, { libraryItemId: item.id, fileUri: undefined });
    }

    update(attempt, { status: 'done', stage: 'save', finishedAt: Date.now(), error: undefined, speed: undefined, retrying: false });
  } catch (raw) {
    if (isCurrent(attempt)) fail(attempt, raw);
  }
}

function fail(attempt: Attempt, raw: unknown): void {
  const failure = raw instanceof JobFailure ? raw : undefined;
  const error = failure?.error ?? toEngineError(raw, 'unknown');
  if (error.code === 'cancelled') {
    update(attempt, { status: 'cancelled', finishedAt: Date.now(), speed: undefined, retrying: false });
    return;
  }
  const job = jobOf(attempt);
  if (attempt.hold === 'cancel') {
    // The transfer stopped as it was held for a cancel's Undo window (9.6): the job keeps its pause state, which the
    // TransferPill ignores, until the cancel commits. Undo (or the slot an Undo waits for) runs it again from what it
    // kept, so it can't show as failed while cancelled, or be left where neither Undo nor the cancel can reach it.
    if (job?.status === 'paused') update(attempt, { beforeHold: { status: 'queued' } });
    return;
  }
  update(attempt, {
    status: 'failed',
    stage: failure?.stage ?? (job?.fileUri ? 'save' : 'download'),
    error: toJobError(error, failure?.space),
    pauseReason: undefined,
    finishedAt: Date.now(),
    speed: undefined,
    retrying: false,
  });
  // No space, or no access to Photos: the rest of the batch can't succeed either (8.8).
  if (job && !attempt.stop && (error.code === 'storage_full' || error.code === 'permission_denied')) {
    stopBatch(job.batchId, job.id, { error, space: failure?.space });
  }
}

function toJobError(error: EngineError, space?: SpaceCheck): JobError {
  return { code: error.code, message: error.message, detail: error.detail, status: error.status, space };
}

/** Fails the batch's other unfinished downloads with the same error. Saves to Photos under way finish. */
function stopBatch(batchId: string, except: string, stop: Stop): void {
  const state = useDownloads.getState();
  for (const job of jobsOf(state, batchId)) {
    if (job.id === except) continue;
    const attempt = owners.get(job.id);
    if (job.status === 'queued' && attempt?.hold !== 'cancel') {
      removeFromQueue(job.id);
      patch(job.id, { status: 'failed', stage: 'download', error: toJobError(stop.error, stop.space), finishedAt: Date.now() });
      continue;
    }
    if (!attempt || attempt.hold === 'cancel') continue;
    if (job.status === 'downloading' || (job.status === 'paused' && job.pauseReason === 'offline')) {
      attempt.stop = stop;
      attempt.pauseOperation?.abort();
      attempt.wake?.();
    }
  }
}

/** Download again (9.7): the post is fetched again for fresh media URLs. False when the attempt ended. */
async function resolveStep(attempt: Attempt): Promise<boolean> {
  const { signal } = attempt.controller;
  for (;;) {
    if (!(await waitToRun(attempt))) return false;
    const job = jobOf(attempt);
    if (!job) return false;
    update(attempt, { status: 'downloading', stage: 'resolve', pauseReason: undefined, startedAt: job.startedAt ?? Date.now() });
    try {
      const fresh = await freshMedia(job, signal);
      if (!isCurrent(attempt)) return false;
      update(attempt, { ...fresh, refetch: undefined, stage: 'download' });
      return true;
    } catch (raw) {
      if (signal.aborted || !isCurrent(attempt)) return false;
      const error = toEngineError(raw, 'unknown');
      const offlineNow =
        error.code === 'offline' || (error.code === 'network' && (await offlineWithin(resolvePolicy.offlineWithin, signal)));
      // A cancelled run leaves the connection state to the runs that are still current.
      if (!isCurrent(attempt)) return false;
      if (offlineNow) {
        setOffline(true);
        continue;
      }
      throw new JobFailure(error, 'resolve');
    }
  }
}

/** The job's media in a fresh copy of its post: the same quality, or the closest lower one when it's gone (9.7). */
async function freshMedia(
  job: DownloadJob,
  signal: AbortSignal,
): Promise<Pick<DownloadJob, 'media' | 'variant' | 'url' | 'expectedBytes'>> {
  const post = await xClient.getPost(job.postId, { signal });
  const media = post.media.find((item) => item.key === job.media.key) ?? post.media.find((item) => item.mediaId === job.media.mediaId);
  if (!media || media.type !== job.media.type) {
    throw new EngineError('not_found', 'This media is no longer in the post', { detail: `media ${job.media.key} missing` });
  }
  const variant = media.type === 'video' ? closestVariant(media, job.variant) : media.type === 'gif' ? media.variant : undefined;
  const url = urlOf(media, variant);
  // Mock builds: the fresh copy of a scenario's post has no transfer marks, and the scenario must go on (8.12).
  return { media, variant, url: isMockEngine ? withMockMarksOf(job.url, url) : url, expectedBytes: variant?.estimatedBytes };
}

/** The variant labeled like `wanted`, else the closest lower one, else the smallest. */
function closestVariant(media: VideoMedia, wanted: VideoVariant | undefined): VideoVariant {
  const { variants } = media;
  if (!wanted) return variants[0] as VideoVariant;
  const same = variants.find((variant) => variant.label === wanted.label);
  if (same) return same;
  // Variants are sorted best first, so the first lower one is the closest.
  const lower = variants.find((variant) =>
    wanted.shortSide !== undefined && variant.shortSide !== undefined
      ? variant.shortSide < wanted.shortSide
      : variant.bitrate < wanted.bitrate,
  );
  return lower ?? (variants[variants.length - 1] as VideoVariant);
}

/**
 * Downloads the job's file: pauses and resumes (offline, Undo windows, a stall), and retries silently where 8.11 says
 * so. Undefined when the attempt ended without a file (cancelled); throws `JobFailure` when the download failed.
 */
async function downloadStep(attempt: Attempt): Promise<Finished | undefined> {
  const { signal } = attempt.controller;
  let spaceChecked = false;
  for (;;) {
    if (!(await waitToRun(attempt))) return undefined;
    const job = jobOf(attempt);
    if (!job) return undefined;

    if (!spaceChecked) {
      spaceChecked = true;
      const space = await checkSpace(job);
      if (!isCurrent(attempt)) return undefined;
      if (space && !space.fits) {
        const detail = `need ~${Math.round(space.need)} B, free ${Math.round(space.free)} B`;
        throw new JobFailure(new EngineError('storage_full', 'Not enough storage', { detail }), 'download', space);
      }
      // Holds may have changed meanwhile.
      continue;
    }

    // Continue what's kept (a pause, Android's partial file after a failure, a relaunch), else start fresh in this
    // attempt's own folder.
    const resumeData = resumeDataOf(job);
    const destination = resumeData && job.partialUri ? job.partialUri : tempDownloadUri(attempt.folder, job.fileName);
    const startBytes = resumeData ? keptBytesOf(job, resumeData) : 0;
    update(attempt, {
      status: 'downloading',
      stage: 'download',
      pauseReason: undefined,
      beforeHold: undefined,
      startedAt: job.startedAt ?? Date.now(),
      // Where the bytes go, in the job records too: Android keeps them if the app is closed mid-download (9.7).
      partialUri: destination,
      resumeData,
      bytesWritten: startBytes,
      speed: undefined,
      // Kept bytes on screen go "Waiting for X…" after 2 s without new ones; a fresh start reads "Starting…".
      lastProgressAt: startBytes > 0 ? Date.now() : undefined,
    });

    const pauseOperation = new AbortController();
    attempt.pauseOperation = pauseOperation;
    attempt.pausedFor = undefined;
    let progressed = false;
    const onProgress = progressReporter(attempt, startBytes, () => {
      progressed = true;
    });
    const watcher = setInterval(() => checkStall(attempt), STALL_CHECK_MS);
    let outcome: DownloadOutcome;
    try {
      outcome = await downloadFile({ url: job.url, destination, signal, pause: pauseOperation.signal, resumeData, onProgress });
    } catch (raw) {
      // Only a cancel rejects; anything else is treated as a failed transfer.
      if (signal.aborted) return undefined;
      const kept = Platform.OS === 'ios' ? 0 : (fileSize(destination) ?? 0);
      outcome = { status: 'failed', error: toEngineError(raw, 'download_failed'), kept, resumeData: kept > 0 ? String(kept) : undefined };
    } finally {
      clearInterval(watcher);
      attempt.pauseOperation = undefined;
    }

    if (!isCurrent(attempt)) {
      // Cancelled while the transfer finished anyway: drop the file.
      if (outcome.status === 'done') {
        deleteFile(outcome.uri);
        void outcome.acknowledge();
      }
      return undefined;
    }
    if (outcome.status === 'done') return outcome;

    if (outcome.status === 'paused') {
      if (progressed) attempt.received = true;
      update(attempt, keptChanges(outcome, destination));
      if (attempt.pausedFor === 'stallFail') {
        // Stalled 40 s online (8.7). Android keeps its partial file; iOS keeps nothing after a failure.
        if (Platform.OS === 'ios') update(attempt, { partialUri: undefined, resumeData: undefined, keptBytes: 0 });
        throw new JobFailure(new EngineError('download_failed', 'The download stopped', { detail: 'stalled' }), 'download');
      }
      // Held, offline, stopped, or a stall's silent resume: the next turn sorts it out.
      continue;
    }

    const { error } = outcome;
    // A refused request sent no byte of the file (iOS may count an error page).
    if (progressed && error.status === undefined) attempt.received = true;
    update(attempt, keptChanges(outcome, destination));
    if (error.code === 'storage_full') {
      const measured = await checkSpace(job);
      const space = measured && { ...measured, fits: false, shortfall: Math.max(MIN_SHORTFALL_BYTES, measured.shortfall) };
      throw new JobFailure(error, 'download', space);
    }
    if (error.status !== undefined) {
      // A media URL that went stale before the first byte of this attempt: once, fetch the post again and start over
      // with the fresh URL (8.7, 8.11). After a refused resume that is Retry's new attempt, as with a resume that
      // can't continue (9.6).
      if (STALE_URL_STATUSES.has(error.status) && !attempt.received && !attempt.spent.refetch) {
        attempt.spent.refetch = true;
        if (await refreshUrl(attempt)) continue;
        if (!isCurrent(attempt)) return undefined;
      }
      // A refused request adds nothing (iOS may have counted the bytes of an error page).
      update(attempt, { bytesWritten: outcome.kept });
      throw new JobFailure(error, 'download');
    }
    if (error.code === 'download_failed') {
      // A connection error is an offline pause when the phone reports no connection within 1 s (8.11).
      const offlineNow = await offlineWithin(resolvePolicy.offlineWithin, signal);
      if (!isCurrent(attempt)) return undefined;
      if (offlineNow) {
        setOffline(true);
        continue;
      }
      // One silent retry: Android resumes what it kept, and a transfer that never got a byte starts again. iOS keeps
      // nothing part-way, and a silent restart would move the fill backward (8.7).
      const partWay = outcome.kept > 0;
      const beforeFirstByte = !progressed && startBytes === 0;
      if (!attempt.spent.connection && (partWay || beforeFirstByte)) {
        attempt.spent.connection = true;
        update(attempt, { retrying: true });
        await delay(attempt, timings.silentRetry);
        attempt.lastByteAt = Date.now();
        continue;
      }
    }
    throw new JobFailure(error, 'download');
  }
}

/** The resume data to continue the job's partial download with, if any. */
function resumeDataOf(job: DownloadJob): string | undefined {
  if (!job.partialUri) return undefined;
  if (Platform.OS === 'android') {
    // Android resumes from the partial file's size, whatever was recorded (9.7); a file the system purged starts over.
    const size = fileSize(job.partialUri) ?? 0;
    return size > 0 ? String(size) : undefined;
  }
  // iOS: the resume data of a pause. The web preview has no files, only the bytes it counted.
  return job.resumeData;
}

function keptBytesOf(job: DownloadJob, resumeData: string): number {
  const size = Number(resumeData);
  return Platform.OS !== 'ios' && Number.isFinite(size) && size > 0 ? size : job.keptBytes;
}

/** What a paused or failed operation left to continue from. */
function keptChanges(outcome: { kept: number; resumeData?: string }, destination: string): Partial<DownloadJob> {
  return outcome.resumeData
    ? { partialUri: destination, resumeData: outcome.resumeData, keptBytes: outcome.kept }
    : { partialUri: undefined, resumeData: undefined, keptBytes: 0 };
}

/** Byte progress into the job, at most every `timings.progressEvent` ms, with a smoothed speed (9.5). */
function progressReporter(attempt: Attempt, startBytes: number, onBytes: () => void): (progress: DownloadProgress) => void {
  let seen = startBytes;
  /** Bytes arrived in this operation. */
  let moved = false;
  let lastEmit = 0;
  let lastBytes = startBytes;
  let lastTime = Date.now();
  let speed: number | undefined;
  return ({ bytesWritten, totalBytes }) => {
    const now = Date.now();
    if (bytesWritten !== seen) {
      // Fewer bytes than before: the resume was answered with 200 (or refused) and the file starts again from 0 (9.6).
      // Those bytes count as arriving too, or the download would read as stalled until it passed the old count.
      if (bytesWritten < seen) {
        lastBytes = bytesWritten;
        lastTime = now;
      }
      seen = bytesWritten;
      moved = true;
      attempt.lastByteAt = now;
      onBytes();
    }
    if (now - lastEmit < timings.progressEvent && bytesWritten !== totalBytes) return;
    const elapsed = (now - lastTime) / 1000;
    if (elapsed > 0.05) {
      const instant = Math.max(0, bytesWritten - lastBytes) / elapsed;
      speed = speed === undefined ? instant : speed * 0.7 + instant * 0.3;
      lastBytes = bytesWritten;
      lastTime = now;
    }
    lastEmit = now;
    const job = jobOf(attempt);
    update(attempt, {
      bytesWritten,
      totalBytes: totalBytes ?? job?.totalBytes,
      speed,
      lastProgressAt: moved ? attempt.lastByteAt : job?.lastProgressAt,
      ...(moved ? { retrying: false } : {}),
    });
  };
}

/** No bytes while online: one silent resume after 20 s, a failure after 40 s (9.5, 8.7). */
function checkStall(attempt: Attempt): void {
  const operation = attempt.pauseOperation;
  if (networkHold || !operation || operation.signal.aborted) return;
  const idle = Date.now() - attempt.lastByteAt;
  if (idle >= timings.stallFail) {
    attempt.pausedFor = 'stallFail';
    operation.abort();
  } else if (idle >= timings.stallResume && !attempt.spent.stallResume) {
    attempt.spent.stallResume = true;
    attempt.pausedFor = 'stall';
    operation.abort();
  }
}

/** A media URL that went stale: the same media from a fresh copy of the post. False when there is none. */
async function refreshUrl(attempt: Attempt): Promise<boolean> {
  const job = jobOf(attempt);
  if (!job) return false;
  try {
    const fresh = await freshMedia(job, attempt.controller.signal);
    if (!isCurrent(attempt)) return false;
    discardFiles(job);
    update(attempt, { ...fresh, bytesWritten: 0, totalBytes: undefined, keptBytes: 0, partialUri: undefined, resumeData: undefined });
    return true;
  } catch {
    return false;
  }
}

/**
 * Waits while the attempt is held for an Undo window or the phone is offline. False once the attempt was cancelled;
 * throws when the batch stopped.
 */
async function waitToRun(attempt: Attempt): Promise<boolean> {
  for (;;) {
    if (!isCurrent(attempt)) return false;
    if (attempt.stop) throw new JobFailure(attempt.stop.error, 'download', attempt.stop.space);
    if (attempt.hold === 'cancel') {
      await sleepUntilWoken(attempt);
      attempt.lastByteAt = Date.now();
      continue;
    }
    if (networkHold) {
      const job = jobOf(attempt);
      if (job && !(job.status === 'paused' && job.pauseReason === 'offline')) {
        update(attempt, { status: 'paused', pauseReason: 'offline', speed: undefined, retrying: false });
      }
      await sleepUntilWoken(attempt);
      attempt.lastByteAt = Date.now();
      continue;
    }
    return true;
  }
}

function sleepUntilWoken(attempt: Attempt): Promise<void> {
  return new Promise((resolve) => {
    attempt.wake = () => {
      attempt.wake = undefined;
      resolve();
    };
  });
}

/** Waits `ms`, or less when the attempt is woken (cancel, hold, stop, reconnect). */
function delay(attempt: Attempt, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      attempt.wake = undefined;
      resolve();
    };
    const timer = setTimeout(done, ms);
    attempt.wake = done;
  });
}

/** Moves a finished download into the Library when copies are kept, and records it there. Once per file. */
function placeFile(attempt: Attempt, batch: Batch, keepCopy: boolean): void {
  const job = jobOf(attempt);
  if (!job?.fileUri || job.libraryItemId || !isCurrent(attempt)) return;
  // Mock builds, 5016: an unexpected failure once, before the file moves; Retry then reuses the file (8.12).
  if (isMockEngine && hasMockMark(job.url, MOCK_UNKNOWN_MARK) && !mockFailures.has(job.id)) {
    mockFailures.add(job.id);
    throw new Error('The finished file could not be moved into place (mock)');
  }
  if (keepCopy) keepInLibrary(attempt, batch);
}

/** Moves the job's file into the Library and records the item (not in Photos yet). */
function keepInLibrary(attempt: Attempt, batch: Batch): void {
  const job = jobOf(attempt);
  if (!job?.fileUri || job.libraryItemId || !isCurrent(attempt)) return;
  const folder = tempFolderOf(job.fileUri);
  const fileUri = moveToLibrary(job.fileUri, job.fileName);
  // The download folder is empty now.
  if (folder !== undefined) deleteTempFolder(folder);
  const item = libraryItemFor({ ...job, savedToPhotos: false }, batch, fileUri, job.bytesWritten);
  useLibrary.getState().upsert(item);
  update(attempt, { fileUri, libraryItemId: item.id });
}

async function saveStep(attempt: Attempt, batch: Batch): Promise<void> {
  update(attempt, { status: 'saving', stage: 'save', speed: undefined, retrying: false });
  for (;;) {
    const job = jobOf(attempt);
    if (!job?.fileUri) throw new EngineError('unknown', 'The downloaded file is missing');
    try {
      await saveToPhotos(job.fileUri, { sourceUrl: job.url });
      break;
    } catch (raw) {
      const error = toEngineError(raw, 'save_failed');
      // Photos refused the file: one silent retry before the notice (8.11).
      if (error.code === 'save_failed' && !attempt.spent.save) {
        attempt.spent.save = true;
        await new Promise((resolve) => setTimeout(resolve, SAVE_RETRY_MS));
        continue;
      }
      // The file stays in the Library, even with Keep a copy off, for Share instead and Save to Photos Again (8.7).
      if (error.code === 'permission_denied' || error.code === 'storage_full' || error.code === 'save_failed') {
        try {
          keepInLibrary(attempt, batch);
        } catch {
          // It stays where it is: Retry reuses it from there.
        }
      }
      throw new JobFailure(error, 'save');
    }
  }
  update(attempt, { savedToPhotos: true });
  const libraryItemId = jobOf(attempt)?.libraryItemId;
  if (libraryItemId) useLibrary.getState().update(libraryItemId, { savedToPhotos: true });
}

/** The Library entry a job's item lands in: one per media item and quality. */
function libraryIdOf(job: Pick<DownloadJob, 'media' | 'variant'>): string {
  const quality = job.media.type === 'video' ? job.variant?.label : undefined;
  return `${job.media.key}:${quality ?? job.media.type}`;
}

/**
 * 9.7: a job the process stopped while saving comes back as Ready to save. If that save had finished, the Library
 * (written apart from the job's record) already says so, in an entry made or updated after the job began: saving
 * again would put a second copy in Photos.
 */
export function savedBeforeRelaunch(
  job: Pick<DownloadJob, 'media' | 'variant' | 'libraryItemId' | 'createdAt'>,
  items: readonly Pick<LibraryItem, 'id' | 'savedToPhotos' | 'savedAt'>[],
): boolean {
  const id = job.libraryItemId ?? libraryIdOf(job);
  const item = items.find((entry) => entry.id === id);
  return item?.savedToPhotos === true && item.savedAt >= job.createdAt;
}

function libraryItemFor(job: DownloadJob, batch: Batch, fileUri: string | undefined, bytes: number | undefined): LibraryItem {
  const { post } = batch;
  const source = post.mediaSource;
  const author = source?.author ?? post.author;
  const { media } = job;
  const quality = media.type === 'video' ? job.variant?.label : undefined;
  return {
    id: libraryIdOf(job),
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

/** Deletes what a job kept on disk: its partial download, and a finished file the Library doesn't own. */
function discardFiles(job: DownloadJob, keepFolders = false): void {
  const folders = new Set<string>();
  for (const uri of [job.partialUri, job.libraryItemId ? undefined : job.fileUri]) {
    const folder = tempFolderOf(uri);
    if (!uri || folder === undefined) continue;
    deleteFile(uri);
    folders.add(folder);
  }
  if (!keepFolders) for (const folder of folders) deleteTempFolder(folder);
}

// --- Space (8.7) ---------------------------------------------------------------------------------

/** Space a download of `bytes` needs: the file with 10% to spare, plus SPACE_MARGIN_BYTES. */
export function spaceNeeded(bytes: number): number {
  return bytes * 1.1 + SPACE_MARGIN_BYTES;
}

function shortfallOf(need: number, free: number): number {
  return free >= need ? 0 : Math.max(MIN_SHORTFALL_BYTES, Math.ceil(need - free));
}

/** Refuses a download that wouldn't fit when its size is known. Undefined when either size is unknown. */
async function checkSpace(job: DownloadJob): Promise<SpaceCheck | undefined> {
  const size = jobSize(job);
  if (size === undefined) return undefined;
  const scripted = isMockEngine ? mockFreeSpace(job.url) : undefined;
  const measured = scripted ?? (await availableBytes());
  if (measured === undefined) return undefined;
  const free = measured + (pendingRelease?.bytes ?? 0);
  // Downloads already running still need their remaining bytes.
  let reserved = 0;
  for (const other of Object.values(useDownloads.getState().jobs)) {
    if (other.id === job.id || other.status !== 'downloading') continue;
    reserved += Math.max(0, (jobSize(other) ?? 0) - other.bytesWritten);
  }
  const need = spaceNeeded(Math.max(0, size - job.keptBytes)) + reserved;
  const fits = free >= need;
  let smaller: VideoVariant | undefined;
  if (!fits && job.media.type === 'video') {
    smaller = job.media.variants.find(
      (variant) =>
        variant.estimatedBytes !== undefined && variant.estimatedBytes < size && spaceNeeded(variant.estimatedBytes) + reserved <= free,
    );
  }
  return { free, need, fits, shortfall: shortfallOf(need, free), smaller };
}

// --- Connection and app state --------------------------------------------------------------------

/**
 * Offline: running downloads pause, bytes kept (9.6); queued ones stay queued. Back online: after
 * `timings.reconnectDelay` they continue in queue order.
 */
function setOffline(value: boolean): void {
  if (value) {
    offline = true;
    networkHold = true;
    clearTimeout(reconnectTimer);
    reconnectTimer = undefined;
    // expo-network's events are the signal; this only makes sure a missed one can't keep downloads waiting.
    offlinePoll ??= setInterval(() => {
      void checkOffline().then((still) => {
        if (!still) setOffline(false);
      });
    }, OFFLINE_POLL_MS);
    for (const attempt of running) {
      const operation = attempt.pauseOperation;
      if (!operation || operation.signal.aborted) continue;
      attempt.pausedFor = 'offline';
      operation.abort();
    }
    return;
  }
  if (!offline) return;
  offline = false;
  clearInterval(offlinePoll);
  offlinePoll = undefined;
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = undefined;
    networkHold = false;
    for (const attempt of [...running]) attempt.wake?.();
  }, timings.reconnectDelay);
}

function onAppStateChange(state: AppStateStatus): void {
  if (state === 'active') {
    void saveFinishedInBackground();
    void recheckSpace();
    void retryAllowedSaves();
    return;
  }
  if (state === 'background') {
    // A cancel's Undo window commits when the app leaves (9.6, 9.7).
    cancelJobs(idsWhere(useDownloads.getState(), isHeld));
    // Kept bytes of a dismissed notice stay only while the app is in front (8.7).
    for (const batch of Object.values(useDownloads.getState().batches)) if (batch.dismissed) dropKept(batch.id);
  }
}

/** iOS: a download finished in the background saves by itself when no Photos prompt can appear, or the post is on screen (9.7). */
async function saveFinishedInBackground(): Promise<void> {
  const jobIds = [...finishedInBackground];
  finishedInBackground.clear();
  for (const jobId of jobIds) {
    const state = useDownloads.getState();
    const job = state.jobs[jobId];
    if (job?.status !== 'ready') continue;
    const now = state.screenBatchId === job.batchId || !getSettings().saveToPhotos || (await getPhotosAccess(job.url)) === 'granted';
    if (now) saveReadyJobs([jobId]);
  }
}

/** Space is measured again on return: when it's enough now, the notice offers Retry (8.7). */
async function recheckSpace(): Promise<void> {
  for (const job of Object.values(useDownloads.getState().jobs)) {
    if (job.status !== 'failed' || job.error?.code !== 'storage_full' || !job.error.space) continue;
    const space = await checkSpace(job);
    const current = useDownloads.getState().jobs[job.id];
    if (space && current?.status === 'failed' && current.error?.code === 'storage_full')
      patch(job.id, { error: { ...current.error, space } });
  }
}

/** Back from Settings with Photos access granted: the saves it blocked run by themselves (8.7). */
async function retryAllowedSaves(): Promise<void> {
  const blocked = Object.values(useDownloads.getState().jobs).filter(
    (job) => job.status === 'failed' && job.error?.code === 'permission_denied',
  );
  const allowed: string[] = [];
  for (const job of blocked) if ((await getPhotosAccess(job.url)) === 'granted') allowed.push(job.id);
  if (allowed.length > 0) retryJobs(allowed);
}

// --- Job records (9.7) ---------------------------------------------------------------------------

interface BatchRecord {
  id: string;
  post: Post;
  origin: SaveOrigin;
  createdAt: number;
  jobIds: string[];
}

interface JobRecord {
  id: string;
  batchId: string;
  postId: string;
  handle: string;
  media: Media;
  variant?: VideoVariant;
  url: string;
  fileName: string;
  status: JobStatus;
  stage: JobStage;
  pauseReason?: PauseReason;
  bytesWritten: number;
  totalBytes?: number;
  expectedBytes?: number;
  /** The download folder of the partial file (the file keeps the job's name). */
  partialFolder?: string;
  /** Where the finished file is: a download folder, or the library (by file name). Folders, because iOS moves the app's container on updates. */
  fileFolder?: string;
  libraryFile?: string;
  /** `DownloadTask.savable()` of a paused download. */
  savable?: { url: string; fileUri: string; isDirectory: false; resumeData: string };
  savedToPhotos: boolean;
  libraryItemId?: string;
  refetch?: boolean;
  attempts: number;
  createdAt: number;
}

interface RecordsFile {
  version: number;
  batches: BatchRecord[];
  jobs: JobRecord[];
}

let reconciled = false;
/** Records are written only once the last run's have been read, so they never replace them unread. */
let recordsReady = false;
let recordsKey = '';
let recordsQueued = false;
let recordsTimer: ReturnType<typeof setTimeout> | undefined;
let writtenRecords: string | undefined;

/** Unfinished jobs: what a relaunch can pick up. A cancel in its Undo window counts as committed. */
function isRecorded(job: DownloadJob): boolean {
  if (job.status === 'paused') return job.pauseReason !== 'cancel';
  return (
    job.status === 'queued' ||
    job.status === 'downloading' ||
    job.status === 'saving' ||
    job.status === 'ready' ||
    job.status === 'interrupted'
  );
}

function recordedJobs(state: DownloadsState, batchId: string): DownloadJob[] {
  const batch = state.batches[batchId];
  // A Library re-download cut short by a relaunch shows as a removed file in the Library instead (9.7).
  if (!batch || batch.origin === 'library') return [];
  return jobsOf(state, batchId).filter(isRecorded);
}

/** What makes a write urgent: anything but progress. */
function recordsKeyOf(state: DownloadsState): string {
  return state.order
    .map((batchId) =>
      recordedJobs(state, batchId)
        .map((job) =>
          [job.id, job.status, job.stage, job.pauseReason, job.url, job.partialUri, job.fileUri, job.libraryItemId, job.refetch].join('|'),
        )
        .join(','),
    )
    .join(';');
}

function onDownloadsChange(state: DownloadsStore): void {
  if (!recordsReady) return;
  const key = recordsKeyOf(state);
  if (key !== recordsKey) {
    recordsKey = key;
    if (!recordsQueued) {
      recordsQueued = true;
      queueMicrotask(flushRecords);
    }
    return;
  }
  recordsTimer ??= setTimeout(flushRecords, RECORDS_PROGRESS_MS);
}

/** Writes the records as they are now. A failed write leaves the previous ones whole, and is tried again soon. */
function flushRecords(): void {
  recordsQueued = false;
  clearTimeout(recordsTimer);
  recordsTimer = undefined;
  const text = recordsText(useDownloads.getState());
  if (text === writtenRecords) return;
  try {
    writeTransferRecords(text);
    writtenRecords = text;
  } catch {
    recordsTimer = setTimeout(flushRecords, RECORDS_PROGRESS_MS);
  }
}

function recordsText(state: DownloadsState): string {
  const batches: BatchRecord[] = [];
  const jobs: JobRecord[] = [];
  for (const batchId of state.order) {
    const recorded = recordedJobs(state, batchId);
    const batch = state.batches[batchId];
    if (!batch || recorded.length === 0) continue;
    batches.push({
      id: batch.id,
      post: batch.post,
      origin: batch.origin,
      createdAt: batch.createdAt,
      jobIds: recorded.map((job) => job.id),
    });
    for (const job of recorded) jobs.push(jobRecord(job, batch));
  }
  const file: RecordsFile = { version: RECORDS_VERSION, batches, jobs };
  return JSON.stringify(file);
}

function jobRecord(job: DownloadJob, batch: Batch): JobRecord {
  const fileFolder = tempFolderOf(job.fileUri);
  return {
    id: job.id,
    batchId: job.batchId,
    postId: job.postId,
    handle: batch.post.author.handle,
    media: job.media,
    variant: job.variant,
    url: job.url,
    fileName: job.fileName,
    status: job.status,
    stage: job.stage,
    pauseReason: job.pauseReason,
    bytesWritten: job.bytesWritten,
    totalBytes: job.totalBytes,
    expectedBytes: job.expectedBytes,
    partialFolder: tempFolderOf(job.partialUri),
    fileFolder,
    libraryFile: job.fileUri && fileFolder === undefined ? baseName(job.fileUri) : undefined,
    savable:
      job.status === 'paused' && job.partialUri && job.resumeData
        ? { url: job.url, fileUri: job.partialUri, isDirectory: false, resumeData: job.resumeData }
        : undefined,
    savedToPhotos: job.savedToPhotos,
    libraryItemId: job.libraryItemId,
    refetch: job.refetch,
    attempts: job.attempts,
    createdAt: job.createdAt,
  };
}

const baseName = (uri: string) => decodeURIComponent(uri.slice(uri.lastIndexOf('/') + 1));

const JOB_STATUSES: ReadonlySet<string> = new Set(['queued', 'downloading', 'paused', 'saving', 'ready', 'interrupted']);
const SAVE_ORIGINS: ReadonlySet<string> = new Set(['share', 'clipboard', 'input', 'library']);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isBatchRecord(value: unknown): value is BatchRecord {
  if (!isObject(value) || !isObject(value.post)) return false;
  const post = value.post as Partial<Post>;
  return (
    typeof value.id === 'string' &&
    typeof value.origin === 'string' &&
    SAVE_ORIGINS.has(value.origin) &&
    typeof value.createdAt === 'number' &&
    Array.isArray(value.jobIds) &&
    typeof post.id === 'string' &&
    isObject(post.author) &&
    Array.isArray(post.media)
  );
}

function isJobRecord(value: unknown): value is JobRecord {
  if (!isObject(value) || !isObject(value.media)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.batchId === 'string' &&
    typeof value.postId === 'string' &&
    typeof value.url === 'string' &&
    typeof value.fileName === 'string' &&
    typeof value.status === 'string' &&
    JOB_STATUSES.has(value.status) &&
    (value.stage === 'resolve' || value.stage === 'download' || value.stage === 'save') &&
    typeof value.bytesWritten === 'number' &&
    typeof value.savedToPhotos === 'boolean' &&
    typeof value.createdAt === 'number' &&
    typeof value.media.key === 'string' &&
    typeof value.media.type === 'string'
  );
}

function readRecords(): { batches: BatchRecord[]; jobs: JobRecord[] } {
  try {
    const text = readTransferRecords();
    const data: unknown = text ? JSON.parse(text) : undefined;
    if (!isObject(data) || data.version !== RECORDS_VERSION || !Array.isArray(data.batches) || !Array.isArray(data.jobs)) {
      return { batches: [], jobs: [] };
    }
    return { batches: data.batches.filter(isBatchRecord), jobs: data.jobs.filter(isJobRecord) };
  } catch {
    return { batches: [], jobs: [] };
  }
}

/**
 * Picks up the last run's unfinished jobs (9.7), once, after the first frame (`initDownloads` schedules it):
 * - a finished download that wasn't saved yet: Ready to save;
 * - Android, a partial file with bytes in it: Paused (continues on a tap, never by itself);
 * - anything else unfinished: Interrupted. iOS can't reuse the resume data of a process that is gone.
 * Rows older than 7 days go, with their files, and so does every download folder no job refers to.
 */
export function reconcileTransfers(): void {
  if (reconciled) return;
  reconciled = true;
  const now = Date.now();
  const saved = readRecords();
  const state = useDownloads.getState();
  const jobs: Record<string, DownloadJob> = {};
  const batches: Record<string, Batch> = {};
  const order: string[] = [];
  for (const record of saved.batches) {
    if (state.batches[record.id]) continue;
    const restored: DownloadJob[] = [];
    for (const jobRecord of saved.jobs) {
      if (jobRecord.batchId !== record.id || state.jobs[jobRecord.id]) continue;
      const job = restoreJob(jobRecord, now);
      if (job) restored.push(job);
    }
    if (restored.length === 0) continue;
    for (const job of restored) jobs[job.id] = job;
    batches[record.id] = {
      id: record.id,
      post: record.post,
      origin: record.origin,
      createdAt: record.createdAt,
      jobIds: restored.map((job) => job.id),
      restored: true,
    };
    order.push(record.id);
  }
  // The records list newest first; this run's batches are newer still.
  useDownloads.setState((current) => ({
    jobs: { ...jobs, ...current.jobs },
    batches: { ...batches, ...current.batches },
    order: [...current.order, ...order.filter((batchId) => !current.batches[batchId])],
  }));

  // Download folders nobody refers to: a run that stopped mid-download, a cancel that never settled.
  const referenced = new Set<string>();
  for (const job of Object.values(useDownloads.getState().jobs)) {
    for (const uri of [job.partialUri, job.fileUri]) {
      const folder = tempFolderOf(uri);
      if (folder !== undefined) referenced.add(folder);
    }
  }
  for (const attempt of owners.values()) referenced.add(attempt.folder);
  for (const folder of tempFolders()) if (!referenced.has(folder)) deleteTempFolder(folder);

  recordsReady = true;
  recordsKey = recordsKeyOf(useDownloads.getState());
  flushRecords();
}

function restoreJob(record: JobRecord, now: number): DownloadJob | undefined {
  const partialUri = record.partialFolder ? tempFileUri(record.partialFolder, record.fileName) : undefined;
  const fileUri = record.fileFolder
    ? tempFileUri(record.fileFolder, record.fileName)
    : record.libraryFile
      ? libraryFileUri(record.libraryFile)
      : undefined;
  const dropFiles = () => {
    if (partialUri) deleteFile(partialUri);
    if (record.fileFolder) deleteFile(fileUri);
  };
  // Saved to Photos already, or a week old: nothing left to do.
  if (record.savedToPhotos || now - record.createdAt > RETENTION_MS) {
    dropFiles();
    return undefined;
  }
  const job: DownloadJob = {
    id: record.id,
    batchId: record.batchId,
    postId: record.postId,
    media: record.media,
    variant: record.variant,
    url: record.url,
    fileName: record.fileName,
    status: 'interrupted',
    stage: record.stage,
    bytesWritten: record.bytesWritten,
    totalBytes: record.totalBytes,
    expectedBytes: record.expectedBytes,
    keptBytes: 0,
    savedToPhotos: false,
    libraryItemId: record.libraryItemId,
    refetch: record.refetch,
    attempts: typeof record.attempts === 'number' ? record.attempts : 0,
    createdAt: record.createdAt,
  };
  if (fileUri && fileExists(fileUri)) {
    if (partialUri && partialUri !== fileUri) deleteFile(partialUri);
    return { ...job, status: 'ready', stage: 'save', fileUri, bytesWritten: fileSize(fileUri) ?? record.bytesWritten };
  }
  const size = (partialUri && fileSize(partialUri)) || 0;
  if (Platform.OS === 'android' && partialUri && size > 0 && record.status !== 'interrupted' && record.stage !== 'resolve') {
    return {
      ...job,
      status: 'paused',
      pauseReason: 'relaunch',
      stage: 'download',
      bytesWritten: size,
      keptBytes: size,
      partialUri,
      resumeData: String(size),
    };
  }
  dropFiles();
  return { ...job, libraryItemId: undefined, bytesWritten: record.status === 'interrupted' ? record.bytesWritten : 0 };
}

// --- Selectors -----------------------------------------------------------------------------------

/** A job held for a cancel's Undo window. The TransferPill and the Transfers lists leave it out (9.6). */
export function isHeld(job: DownloadJob): boolean {
  return job.status === 'paused' && job.pauseReason === 'cancel';
}

/** A job in progress: waiting for a slot, downloading, saving, or waiting for the connection. */
export function isLive(job: DownloadJob): boolean {
  return (
    job.status === 'queued' ||
    job.status === 'downloading' ||
    job.status === 'saving' ||
    (job.status === 'paused' && job.pauseReason === 'offline')
  );
}

/** The jobs of a batch, in selection order. */
export function jobsOf(state: DownloadsState, batchId: string): DownloadJob[] {
  return (state.batches[batchId]?.jobIds ?? []).map((jobId) => state.jobs[jobId]).filter((job): job is DownloadJob => !!job);
}

/** The batch's item for this media key, when a tap can retry it: failed, or interrupted by a relaunch (6.12, 9.7). */
export function retryableItem(state: DownloadsState, batchId: string, mediaKey: string): DownloadJob | undefined {
  const job = jobsOf(state, batchId).find((candidate) => candidate.media.key === mediaKey);
  return job?.status === 'failed' || job?.status === 'interrupted' ? job : undefined;
}

/** Jobs of a batch, in selection order (from the store as it is now). */
export function batchJobs(batchId: string): DownloadJob[] {
  return jobsOf(useDownloads.getState(), batchId);
}

function idsWhere(state: DownloadsState, test: (job: DownloadJob) => boolean): string[] {
  return state.order.flatMap((batchId) =>
    jobsOf(state, batchId)
      .filter(test)
      .map((job) => job.id),
  );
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
  if (job.status === 'done' || job.status === 'saving' || job.status === 'ready' || (job.status === 'failed' && job.stage === 'save'))
    return 1;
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

/** Stalled (9.5): downloading with no bytes for `timings.stall` ms, or during a silent retry. */
export function isStalled(job: DownloadJob, now = Date.now()): boolean {
  if (job.status !== 'downloading' || job.stage !== 'download') return false;
  if (job.retrying) return true;
  return job.lastProgressAt !== undefined && now - job.lastProgressAt >= timings.stall;
}

/** Seconds remaining for a downloading job, when speed and size are known. Hidden while stalled (9.5). */
export function jobEta(job: DownloadJob, now = Date.now()): number | undefined {
  const size = jobSize(job);
  if (job.status !== 'downloading' || !job.speed || !size || isStalled(job, now)) return undefined;
  const remaining = size - job.bytesWritten;
  return remaining > 0 ? remaining / job.speed : undefined;
}

/**
 * The 8.7 mini bar: the share of the file kept for Retry. 1 after a save-stage failure (the file is complete);
 * undefined when nothing is kept, which is always the case after a download error on iOS.
 */
export function keptShare(job: DownloadJob): number | undefined {
  if (job.status === 'failed' && job.stage === 'save') return 1;
  // An unexpected error shows the bar only for a complete file (8.7).
  if (job.status === 'failed' && job.error?.code === 'unknown') return undefined;
  const size = jobSize(job);
  if (!job.keptBytes || !size) return undefined;
  return Math.min(job.totalBytes ? 1 : 0.95, job.keptBytes / size);
}

/** The trailing status of a Transfers row (6.16). */
export type RowState =
  | 'waiting'
  | 'downloading'
  | 'stalled'
  | 'paused'
  | 'saving'
  | 'saved'
  | 'failed'
  | 'canceled'
  | 'unavailable'
  | 'readyToSave'
  | 'interrupted';

export function rowState(job: DownloadJob, now = Date.now()): RowState {
  switch (job.status) {
    case 'queued':
      return 'waiting';
    case 'downloading':
      return isStalled(job, now) ? 'stalled' : 'downloading';
    case 'paused':
      return 'paused';
    case 'saving':
      return 'saving';
    case 'ready':
      return 'readyToSave';
    case 'done':
      return 'saved';
    case 'failed':
      return job.stage === 'resolve' && job.error && GONE_CODES.has(job.error.code) ? 'unavailable' : 'failed';
    case 'cancelled':
      return 'canceled';
    case 'interrupted':
      return 'interrupted';
  }
}

export type BatchState = 'active' | 'paused' | 'ready' | 'interrupted' | 'done' | 'partial' | 'failed' | 'cancelled';

/**
 * Summarizes a batch for headers, toasts and announcements. `partial` is some saved and some failed (8.8), except
 * that no space and no Photos access stop the whole batch and read `failed`. Saved and cancelled items read `done`.
 */
export function batchState(jobs: DownloadJob[]): BatchState {
  if (jobs.some((job) => job.status === 'queued' || job.status === 'downloading' || job.status === 'saving')) return 'active';
  if (jobs.some((job) => job.status === 'paused')) return 'paused';
  const failed = jobs.filter((job) => job.status === 'failed');
  if (failed.some((job) => job.error?.code === 'storage_full' || job.error?.code === 'permission_denied')) return 'failed';
  if (jobs.some((job) => job.status === 'ready')) return 'ready';
  if (jobs.some((job) => job.status === 'interrupted')) return 'interrupted';
  const done = jobs.filter((job) => job.status === 'done').length;
  if (failed.length > 0) return done > 0 ? 'partial' : 'failed';
  return done > 0 ? 'done' : 'cancelled';
}

export interface BatchOutcome {
  saved: number;
  failed: number;
  /** Every item but the cancelled ones. */
  total: number;
  /** "couldn't download" when every failure happened while downloading, else "couldn't be saved" (8.8). */
  failedWhile?: 'download' | 'save';
}

export function batchOutcome(jobs: DownloadJob[]): BatchOutcome {
  const failed = jobs.filter((job) => job.status === 'failed');
  return {
    saved: jobs.filter((job) => job.status === 'done').length,
    failed: failed.length,
    total: jobs.filter((job) => job.status !== 'cancelled').length,
    failedWhile: failed.length === 0 ? undefined : failed.some((job) => job.stage === 'save') ? 'save' : 'download',
  };
}

/**
 * A batch's `storage_full` notice (8.7): what's left of every unsaved item, against the free space measured last.
 * Undefined unless the batch stopped for space.
 */
export function batchSpace(jobs: DownloadJob[]): SpaceCheck | undefined {
  const measured = jobs.find((job) => job.status === 'failed' && job.error?.code === 'storage_full' && job.error.space)?.error?.space;
  if (!measured) return undefined;
  let remaining = 0;
  for (const job of jobs) {
    if (job.status === 'done' || job.status === 'cancelled' || (job.status === 'failed' && job.stage === 'save')) continue;
    remaining += Math.max(0, (jobSize(job) ?? 0) - job.keptBytes);
  }
  const need = spaceNeeded(remaining);
  return { free: measured.free, need, fits: measured.free >= need, shortfall: shortfallOf(need, measured.free) };
}

/** Batches with an item in progress, newest first: the Transfers sheet's "In progress" (7.9). */
export function inProgressBatchIds(state: DownloadsState): string[] {
  return state.order.filter((batchId) => jobsOf(state, batchId).some(isLive));
}

/** Batches with a relaunch row (Paused, Ready to save, Interrupted) and nothing in progress, newest first (9.7). */
export function relaunchBatchIds(state: DownloadsState): string[] {
  return state.order.filter((batchId) => {
    const jobs = jobsOf(state, batchId);
    return (
      !jobs.some(isLive) &&
      jobs.some(
        (job) => job.status === 'ready' || job.status === 'interrupted' || (job.status === 'paused' && job.pauseReason === 'relaunch'),
      )
    );
  });
}

/** The last `limit` finished batches, newest first: the Transfers sheet's "Done" (7.9). Batches only cancelled are left out. */
export function finishedBatchIds(state: DownloadsState, limit = 10): string[] {
  return state.order
    .filter((batchId) => {
      const jobs = jobsOf(state, batchId);
      return (
        jobs.length > 0 &&
        jobs.every((job) => job.status === 'done' || job.status === 'failed' || job.status === 'cancelled') &&
        jobs.some((job) => job.status !== 'cancelled')
      );
    })
    .slice(0, limit);
}

export interface TransferCounts {
  /** Waiting for a slot, downloading or saving. */
  active: number;
  /** Waiting for the connection. */
  offline: number;
  /** Paused by a relaunch (Android). */
  paused: number;
  ready: number;
  interrupted: number;
  failed: number;
}

/** How many jobs are in each state, leaving out jobs held for an Undo window. */
export function transferCounts(state: DownloadsState): TransferCounts {
  const counts: TransferCounts = { active: 0, offline: 0, paused: 0, ready: 0, interrupted: 0, failed: 0 };
  for (const job of Object.values(state.jobs)) {
    if (job.status === 'queued' || job.status === 'downloading' || job.status === 'saving') counts.active += 1;
    else if (job.status === 'paused' && job.pauseReason === 'offline') counts.offline += 1;
    else if (job.status === 'paused' && job.pauseReason === 'relaunch') counts.paused += 1;
    else if (job.status === 'ready') counts.ready += 1;
    else if (job.status === 'interrupted') counts.interrupted += 1;
    else if (job.status === 'failed') counts.failed += 1;
  }
  return counts;
}

/** The TransferPill's content (6.20): one state, the most pressing first. */
export type PillSummary =
  /** `batchIds`: the running batches it counts, so a pill can tell the same batches from new ones (6.20). */
  | { kind: 'active'; count: number; media?: MediaType; progress: number; offline: boolean; batchIds: readonly string[] }
  | { kind: 'failed'; count: number }
  | { kind: 'ready'; count: number }
  | { kind: 'paused'; count: number }
  | { kind: 'interrupted'; count: number }
  | { kind: 'done'; count: number; media?: MediaType; batchId: string; finishedAt: number };

/**
 * What the TransferPill shows for transfers that aren't on screen: the Save screen's batch, jobs held for an Undo
 * window, dismissed batches and reviewed failures are left out. `doneWithin`: show a batch saved that recently
 * (2500 ms, 10000 ms with a screen reader); 0 leaves "done" out. A batch whose done state the Save screen showed
 * isn't announced again (6.20).
 *
 * While a batch runs it counts every item it has, saved and failed ones too, and its progress covers them all: a
 * finished item never leaves the count or takes its 100% with it, so the pill doesn't go backward (6.20).
 */
export function pillSummary(state: DownloadsState, options: { now?: number; doneWithin?: number } = {}): PillSummary | undefined {
  const { now = Date.now(), doneWithin = 0 } = options;
  const shown = state.order.filter((batchId) => batchId !== state.screenBatchId && !state.batches[batchId]?.dismissed);
  const jobs = shown.flatMap((batchId) => jobsOf(state, batchId)).filter((job) => !isHeld(job));
  const single = (list: DownloadJob[]) => (list.length === 1 ? list[0]?.media.type : undefined);

  const running = shown.filter((batchId) => jobsOf(state, batchId).some(isLive));
  if (running.length > 0) {
    const items = running.flatMap((batchId) => jobsOf(state, batchId)).filter((job) => !isHeld(job) && job.status !== 'cancelled');
    const live = items.filter(isLive);
    const transferring = live.some((job) => job.status === 'downloading' || job.status === 'saving');
    const waiting = live.some((job) => job.status === 'paused');
    return {
      kind: 'active',
      count: items.length,
      media: single(items),
      progress: batchProgress(items),
      offline: waiting && !transferring,
      batchIds: running,
    };
  }
  const failed = jobs.filter((job) => job.status === 'failed' && !job.reviewed);
  if (failed.length > 0) return { kind: 'failed', count: failed.length };
  const ready = jobs.filter((job) => job.status === 'ready');
  if (ready.length > 0) return { kind: 'ready', count: ready.length };
  const paused = jobs.filter((job) => job.status === 'paused' && job.pauseReason === 'relaunch');
  if (paused.length > 0) return { kind: 'paused', count: paused.length };
  const interrupted = jobs.filter((job) => job.status === 'interrupted' && !job.reviewed);
  if (interrupted.length > 0) return { kind: 'interrupted', count: interrupted.length };
  if (doneWithin <= 0) return undefined;
  for (const batchId of shown) {
    const batch = jobsOf(state, batchId);
    if (batchState(batch) !== 'done' || state.batches[batchId]?.doneShown) continue;
    const saved = batch.filter((job) => job.status === 'done');
    const finishedAt = Math.max(...saved.map((job) => job.finishedAt ?? 0));
    if (now - finishedAt < doneWithin) return { kind: 'done', count: saved.length, media: single(saved), batchId, finishedAt };
  }
  return undefined;
}
