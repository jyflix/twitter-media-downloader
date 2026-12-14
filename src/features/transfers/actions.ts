/**
 * What the TransferPill's and the Transfers sheet's controls do (docs/DESIGN.md 6.16, 6.20, 7.9, 8.7, 8.10, 9.6, 9.7).
 * The downloads store does the work; these add the section 5 haptics, the Undo bar of Cancel all, the recovery that a
 * failed row's Retry runs off screen (the Dock primary's, or the 8.9 toast when it needs a decision, 8.7), and Share,
 * which the Save screen's done state and failed Photos saves use too.
 */
import { router } from 'expo-router';
import { Keyboard } from 'react-native';

import { copyFor, type Side } from '@/copy';
import { batchJobs, type DownloadJob, isHeld, jobProgress, keptShare, shareJob, useDownloads } from '@/core/downloads';
import { haptics } from '@/core/haptics';
import { openAppSettings } from '@/core/saver';
import { shareFile } from '@/core/share';
import { type ErrorAction, type ErrorView, errorView } from '@/features/errors';
import { showToast } from '@/features/toast/store';
import { type FocusTarget, rememberOpener } from '@/ui';

import type { PillContent } from './pill';
import { cancelMessage, type RowActionKind } from './rows';

/**
 * A pill tap (6.20): opens /transfers, resumes the relaunch pauses, or saves the downloads ready. Failures and
 * interruptions count as seen once tapped, so the pill lets them go.
 */
export function runPillTap(content: PillContent, opener?: FocusTarget): void {
  const downloads = useDownloads.getState();
  if (content.review) downloads.markReviewed();
  switch (content.tap) {
    case 'open':
      // No sheet opens over a raised keyboard (11.3). Opening a sheet plays nothing (section 5); focus comes back to
      // the pill when it closes (12.2).
      Keyboard.dismiss();
      if (opener) rememberOpener(opener);
      router.push('/transfers');
      break;
    case 'resume':
      haptics.start();
      downloads.resumePaused();
      break;
    case 'saveAll':
      haptics.start();
      downloads.saveAllReady();
      break;
  }
}

/** A row's trailing action (6.16, 9.7). Each starts a transfer, so each plays `start`. */
export function runRowAction(job: DownloadJob, kind: RowActionKind, side: Side): void {
  const downloads = useDownloads.getState();
  switch (kind) {
    case 'retry':
      retryJob(job, side);
      break;
    case 'save':
      haptics.start();
      downloads.saveReady(job.id);
      break;
    case 'downloadAgain':
      haptics.start();
      downloads.downloadAgain(job.id);
      break;
    case 'resume':
      haptics.start();
      downloads.resume(job.id);
      break;
  }
}

/** "1 failed · Retry" on a Done row: the batch's failed items, or the decision their failure needs first. */
export function retryFailedBatch(batchId: string, side: Side): void {
  const failed = batchJobs(batchId).find((job) => job.status === 'failed');
  if (!failed) return;
  const view = offScreenView(failed, side);
  if (view?.primary?.id === 'showToast' && view.toast) {
    showErrorToast(view.toast, failed);
    return;
  }
  haptics.start();
  useDownloads.getState().retryBatch(batchId);
}

/**
 * Share (6.17, 7.9, 8.7): the share sheet with the batch's kept file, which the downloads store keeps while the batch
 * is on the Save screen or in "Done". The sheet takes one file: a batch shares its first saved item. Opening it plays
 * nothing (section 5).
 */
export function shareBatch(batchId: string): void {
  const job = shareJob(batchJobs(batchId));
  if (job?.fileUri) shareFile(job.fileUri, job.media.type).catch(() => undefined);
}

/**
 * Cancel all (8.10, 9.6): every unfinished item is held, with the Undo bar ("Canceled 3 items", 8 s for a batch).
 * Undo continues them from their kept bytes; the commit cancels what is still held, so items that pressing Save again
 * already continued are left alone.
 */
export function cancelAll(batchId: string, side: Side): void {
  haptics.tap();
  const downloads = useDownloads.getState();
  const counts = downloads.pauseBatch(batchId);
  // Nothing could be held: what's left is already saving to Photos, and finishes.
  if (counts.canceled === 0) return;
  const jobs = batchJobs(batchId);
  const held = jobs.filter(isHeld).map((job) => job.id);
  const items = jobs.filter((job) => job.status !== 'cancelled').length;
  showToast({
    message: cancelMessage(counts, items, side),
    undo: {
      accessibilityLabel: copyFor(side).t('a11y.toast.undoCancel'),
      // The Undo of a cancel plays `start` alone (section 5).
      haptic: 'start',
      run: () => useDownloads.getState().resumeBatch(batchId),
    },
    commit: () => {
      const store = useDownloads.getState();
      for (const jobId of held) {
        const job = store.jobs[jobId];
        if (job && isHeld(job)) store.cancel(jobId);
      }
    },
    weight: items > 1 ? 'bulk' : 'single',
  });
}

/**
 * Clear finished (7.9): the finished batches leave the sheet at once, with no dialog, and an Undo bar (0.2, 6.21):
 * Undo brings them back as they were, and their leftover files go only when the window commits.
 */
export function clearFinished(side: Side): void {
  // `tap` is its feedback (section 5).
  haptics.tap();
  const cleared = useDownloads.getState().clearFinished();
  if (!cleared) return;
  const { t } = copyFor(side);
  showToast({
    message: t('toast.transfersCleared'),
    undo: { accessibilityLabel: t('a11y.toast.undoClear'), run: () => useDownloads.getState().undoClear(cleared) },
    commit: () => useDownloads.getState().commitClear(cleared),
    weight: 'bulk',
  });
}

/** An 8.9 toast from errorView(): its icon, text, haptic and one action. */
export function showErrorToast(view: ErrorView, job?: DownloadJob): void {
  const primary = view.primary;
  showToast({
    message: view.title ?? '',
    icon: view.icon,
    action:
      primary && job
        ? {
            label: primary.label,
            accessibilityLabel: primary.accessibilityLabel,
            haptic: primary.haptic ?? 'tap',
            run: () => recover(primary, job),
          }
        : undefined,
    announcement: view.announcement,
    haptic: view.haptic,
  });
}

function retryJob(job: DownloadJob, side: Side): void {
  const view = offScreenView(job, side);
  const primary = view?.primary;
  if (!view || !primary) {
    haptics.start();
    useDownloads.getState().retry(job.id);
    return;
  }
  if (primary.id === 'showToast') {
    if (view.toast) showErrorToast(view.toast, job);
    return;
  }
  if (primary.haptic) haptics[primary.haptic]();
  recover(primary, job);
}

/** The view errorView() gives a failed job that isn't on the Save screen (8.7): its Retry, or the toast it needs. */
function offScreenView(job: DownloadJob, side: Side): ErrorView | null {
  if (!job.error) return null;
  return errorView(job.error, {
    phase: 'transfer',
    platform: side,
    media: job.media.type,
    onScreen: false,
    received: job.bytesWritten,
    progress: jobProgress(job),
    kept: keptShare(job),
  });
}

/** Runs a recovery errorView() chose. Haptics are the caller's. */
function recover(action: ErrorAction, job: DownloadJob): void {
  const downloads = useDownloads.getState();
  switch (action.id) {
    case 'saveSmaller':
      downloads.saveSmaller(job.id);
      break;
    case 'shareInstead':
      if (job.fileUri) shareFile(job.fileUri, job.media.type).catch(() => undefined);
      break;
    case 'openSettings':
      openAppSettings().catch(() => undefined);
      break;
    default:
      // Retry, and Allow access: a save Photos refused asks again when it runs again (src/core/saver.ts).
      downloads.retry(job.id);
      break;
  }
}
