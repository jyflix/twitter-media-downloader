/**
 * The Transfers sheet's model (docs/DESIGN.md 6.16, 7.9, 9.7): which batches show where, each DownloadCard's header
 * and rows, the "Done" rows, and the Undo bar's message after Cancel all. Plain TypeScript over the downloads store's
 * types and selectors, so the components draw what these return and the unit tests read the same values.
 *
 * Jobs held for a cancel's Undo window are left out of both lists (9.6): their batch leaves "In progress" until Undo
 * brings it back, or the commit moves it to "Done".
 */
import { copyFor, type Side } from '@/copy';
import type { Batch, CancelCounts, DownloadJob, RowState } from '@/core/downloads';
import {
  formatBytePair,
  formatBytes,
  formatInteger,
  formatSavedAgo,
  spokenBytePair,
  spokenBytes,
  spokenHandle,
  spokenSavedAgo,
} from '@/engine/format';
import type { MediaType } from '@/engine/types';
import { spoken } from '@/features/toast/spoken';
import type { ColorToken, IconName } from '@/ui';
import { displayPercent } from '@/ui/progress';

/** The trailing action of a row (6.16, 9.7). */
export type RowActionKind = 'retry' | 'save' | 'downloadAgain' | 'resume';

export interface RowStatus {
  /** "Waiting", "2.6 of 4.3 MB", "Failed"; undefined when the action says it all (Ready to save). */
  readonly text?: string;
  readonly color: ColorToken;
  readonly icon?: { readonly name: IconName; readonly size: 14 | 16; readonly color: ColorToken };
}

export interface RowAction {
  readonly kind: RowActionKind;
  readonly label: string;
  readonly accessibilityLabel: string;
}

export interface TransferRowView {
  readonly jobId: string;
  readonly state: RowState;
  /** "Video 1 · 1080p", "Video · 720p", "GIF", "Photo". */
  readonly label: string;
  readonly status: RowStatus;
  readonly action?: RowAction;
  /** The thumbnail's 20 pt ring while downloading; `progress` undefined spins (no size known yet). */
  readonly ring?: { readonly progress?: number };
  /** "Video 2, 720p, 2.6 of 4.3 megabytes" (12.1): the label and status as spoken, with no symbols (10.1). */
  readonly accessibilityLabel: string;
}

export interface CardHeaderView {
  /** "@nasa · 4 items". */
  readonly text: string;
  /** "46%". */
  readonly percent: string;
  readonly progress: number;
  /** Everything unfinished waits for the connection: the bar freezes (6.15). */
  readonly frozen: boolean;
  /** "Saving 4 items from at nasa, 46 percent". */
  readonly accessibilityLabel: string;
  /** Something is left to cancel: the sheet shows the × "Cancel all". */
  readonly cancellable: boolean;
}

export interface DoneRowView {
  readonly batchId: string;
  /** "4 items · Saved 2 min ago", or "1 failed". */
  readonly text: string;
  /** "at nasa, 4 items, Saved 2 minutes ago": the avatar alone doesn't say which post it was. */
  readonly accessibilityLabel: string;
  /** "1 failed · Retry": retries the batch's failed items. */
  readonly retry?: { readonly label: string };
  /** Share, while the batch keeps a saved file: the share sheet with it (6.17). */
  readonly share?: { readonly label: string };
}

export interface TransfersSections {
  /** Batches with an item in progress, then relaunch rows (Paused, Ready to save, Interrupted), newest first. */
  readonly inProgress: readonly string[];
  /** The last 10 finished batches, newest first. */
  readonly done: readonly string[];
  /** "Clear finished" has something to clear: finished batches, or relaunch rows (9.7). */
  readonly clearable: boolean;
}

const DONE_LIMIT = 10;

/**
 * The type word inside a sentence: "video", "GIF", "photo" ("Retry photo 4", "Transfers: saving video, …"). The copy
 * has the words capitalized (`transfers.type`); a capital followed by lower case is lowered, an acronym kept.
 */
export function typeWord(type: MediaType, side: Side): string {
  const word = copyFor(side).t(type === 'video' ? 'transfers.type.video' : type === 'gif' ? 'transfers.type.gif' : 'transfers.type.photo');
  const second = word.charAt(1);
  return second && second === second.toLocaleLowerCase() && second !== second.toLocaleUpperCase()
    ? word.charAt(0).toLocaleLowerCase() + word.slice(1)
    : word;
}

/** A job's label: "Video 1 · 1080p" in a batch, "Video · 1080p" alone, "GIF", "Photo". */
export function rowLabel(job: DownloadJob, items: number, side: Side): string {
  const { t } = copyFor(side);
  const { media } = job;
  if (media.type === 'gif') return t('transfers.row.gif');
  if (media.type === 'photo') return t('transfers.row.photo');
  const quality = job.variant?.label ?? media.variants[0]?.label ?? '';
  return items > 1 ? t('transfers.row.video', { index: formatInteger(media.index), quality }) : t('transfers.row.videoSingle', { quality });
}

/** The row of a job in a DownloadCard: its trailing status, its action and what a screen reader says (6.16). */
export function transferRow(job: DownloadJob, state: RowState, items: number, side: Side): TransferRowView {
  const { t } = copyFor(side);
  const label = rowLabel(job, items, side);
  let status: RowStatus;
  // What a screen reader hears for the status, when it isn't the shown text as spoken.
  let heard: string | undefined;
  let action: RowAction | undefined;
  let ring: TransferRowView['ring'];

  const actionOf = (kind: RowActionKind, text: string, accessibilityLabel = text): RowAction => ({ kind, label: text, accessibilityLabel });

  switch (state) {
    case 'waiting':
      status = {
        text: t('transfers.status.waiting'),
        color: 'text.tertiary',
        icon: { name: 'clock', size: 14, color: 'text.tertiary' },
      };
      break;
    case 'downloading': {
      const size = job.totalBytes ?? job.expectedBytes;
      const approximate = job.totalBytes === undefined;
      status = {
        text: size ? formatBytePair(job.bytesWritten, size, { approximate }) : formatBytes(job.bytesWritten),
        color: 'text.secondary',
      };
      heard = size ? spokenBytePair(job.bytesWritten, size, { approximate }) : spokenBytes(job.bytesWritten);
      ring = { progress: progressOf(job) };
      break;
    }
    case 'stalled':
      status = { text: t('progress.waitingX'), color: 'text.secondary' };
      ring = { progress: progressOf(job) };
      break;
    case 'paused':
      if (job.pauseReason === 'offline') {
        // An offline pause waits for the connection; it isn't something the user paused (9.6).
        status = { text: t('progress.waitingConnection'), color: 'text.secondary' };
        break;
      }
      status = {
        text: t('transfers.status.paused'),
        color: 'text.secondary',
        icon: { name: 'pause', size: 14, color: 'text.secondary' },
      };
      // A partial file that survived a relaunch (Android): the tap rebuilds the task (9.7).
      if (job.pauseReason === 'relaunch') action = actionOf('resume', t('transfers.action.resume'));
      break;
    case 'saving':
      status = { text: t('transfers.status.saving'), color: 'text.secondary' };
      break;
    case 'saved':
      status = {
        text: t('transfers.status.saved'),
        color: 'text.secondary',
        icon: { name: 'circle-check', size: 16, color: 'status.success' },
      };
      break;
    case 'failed':
      status = { text: t('transfers.status.failed'), color: 'status.danger' };
      action = actionOf(
        'retry',
        t('transfers.action.retry'),
        t('a11y.card.retry', { type: typeWord(job.media.type, side), index: formatInteger(job.media.index) }),
      );
      break;
    case 'canceled':
      status = { text: t('transfers.status.canceled'), color: 'text.tertiary' };
      break;
    case 'unavailable':
      status = { text: t('transfers.status.unavailable'), color: 'text.tertiary' };
      break;
    case 'readyToSave':
      // The row shows only its Save (6.16); a screen reader still hears the state.
      status = { color: 'text.secondary' };
      heard = t('transfers.status.readyToSave');
      action = actionOf('save', t('transfers.action.save'));
      break;
    case 'interrupted':
      status = { text: t('transfers.status.interrupted'), color: 'text.secondary' };
      action = actionOf('downloadAgain', t('transfers.action.downloadAgain'));
      break;
  }

  return {
    jobId: job.id,
    state,
    label,
    status,
    action,
    ring,
    accessibilityLabel: t('a11y.card.row', { label: spoken(label), status: heard ?? spoken(status.text ?? '') }),
  };
}

/** A downloading job's share, for its ring; undefined while no size is known. */
function progressOf(job: DownloadJob): number | undefined {
  const size = job.totalBytes ?? job.expectedBytes;
  if (!size) return undefined;
  return Math.min(job.totalBytes ? 1 : 0.95, job.bytesWritten / size);
}

/** The card's header: "@nasa · 4 items", the overall percentage and what the × can do. */
export function cardHeader(batch: Batch, jobs: readonly DownloadJob[], progress: number, side: Side): CardHeaderView {
  const { tp } = copyFor(side);
  const count = jobs.length;
  const percent = displayPercent(progress);
  const handle = batch.post.author.handle;
  const unfinished = jobs.filter((job) => job.status !== 'done' && job.status !== 'cancelled' && job.status !== 'failed');
  return {
    text: tp('transfers.card.header', count, { handle }),
    percent: `${percent}%`,
    progress,
    frozen: unfinished.length > 0 && unfinished.every((job) => job.status === 'paused' && job.pauseReason === 'offline'),
    accessibilityLabel: tp('a11y.card.header', count, { handle, percent: String(percent) }),
    // What pauseBatch() can hold: a save to Photos that started finishes, and finished items stay (8.10).
    cancellable: jobs.some(
      (job) => job.status === 'queued' || job.status === 'downloading' || (job.status === 'paused' && job.pauseReason !== 'cancel'),
    ),
  };
}

/**
 * A finished batch's compact row (7.9): "4 items · Saved 2 min ago", with Share while `shareable` (the batch keeps a
 * saved file, `shareJob()` in src/core/downloads.ts), or "1 failed" with Retry.
 */
export function doneRow(batch: Batch, jobs: readonly DownloadJob[], now: number, side: Side, shareable: boolean): DoneRowView {
  const { t, tp } = copyFor(side);
  const heard = (text: string) => t('a11y.card.row', { label: spokenHandle(batch.post.author.handle), status: spoken(text) });
  const failed = jobs.filter((job) => job.status === 'failed').length;
  if (failed > 0) {
    const text = t('transfers.failedRow', { count: formatInteger(failed) });
    return { batchId: batch.id, text, accessibilityLabel: heard(text), retry: { label: t('transfers.action.retry') } };
  }
  const saved = jobs.filter((job) => job.status === 'done');
  const finishedAt = Math.max(0, ...saved.map((job) => job.finishedAt ?? 0));
  return {
    batchId: batch.id,
    text: tp('transfers.doneRow', saved.length, { savedAgo: formatSavedAgo(finishedAt, now) }),
    accessibilityLabel: heard(tp('transfers.doneRow', saved.length, { savedAgo: spokenSavedAgo(finishedAt, now) })),
    share: shareable ? { label: t('transfers.action.share') } : undefined,
  };
}

/**
 * Where each batch shows in the sheet (7.9), from the store's lists: `inProgressBatchIds()`, `relaunchBatchIds()` and
 * `finishedBatchIds()`. Relaunch rows join "In progress" as cards, since each has an action of its own (9.7).
 */
export function transfersSections(
  order: readonly string[],
  ids: { readonly inProgress: readonly string[]; readonly relaunch: readonly string[]; readonly finished: readonly string[] },
): TransfersSections {
  const live = new Set([...ids.inProgress, ...ids.relaunch]);
  const done = ids.finished.slice(0, DONE_LIMIT);
  return {
    inProgress: order.filter((batchId) => live.has(batchId)),
    done,
    clearable: done.length > 0 || ids.relaunch.length > 0,
  };
}

/** The Undo bar after Cancel all (8.10): "Download canceled", "Canceled 3 items" or "Canceled 2 items · 2 saved". */
export function cancelMessage(counts: CancelCounts, items: number, side: Side): string {
  const { t, tp } = copyFor(side);
  if (items <= 1) return t('toast.downloadCanceled');
  if (counts.saved > 0) return tp('toast.canceledItemsSaved', counts.canceled, { saved: formatInteger(counts.saved) });
  return tp('toast.canceledItems', counts.canceled);
}
