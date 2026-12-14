/**
 * What a download row's controls do (docs/DESIGN.md 6.16, 8.7, 9.7): the downloads list's Retry, Save, Download again
 * and Resume. The downloads store does the work; these add the section 5 haptics and the recovery that a failed row's
 * Retry runs off screen (the Dock primary's, or the 8.9 toast when it needs a decision, 8.7), and Share, which the
 * Save screen's done state and failed Photos saves use too.
 */
import type { Side } from '@/copy';
import { batchJobs, type DownloadJob, jobProgress, keptShare, shareJob, useDownloads } from '@/core/downloads';
import { haptics } from '@/core/haptics';
import { openAppSettings } from '@/core/saver';
import { shareFile } from '@/core/share';
import { type ErrorAction, type ErrorView, errorView } from '@/features/errors';
import { showToast } from '@/features/toast/store';

import type { RowActionKind } from './rows';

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

/**
 * Share (6.17, 7.9, 8.7): the share sheet with the batch's kept file, which the downloads store keeps while the batch
 * is on the Save screen or in "Done". The sheet takes one file: a batch shares its first saved item. Opening it plays
 * nothing (section 5).
 */
export function shareBatch(batchId: string): void {
  const job = shareJob(batchJobs(batchId));
  if (job?.fileUri) shareFile(job.fileUri, job.media.type).catch(() => undefined);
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
