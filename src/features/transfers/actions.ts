/**
 * What a downloads row's Retry and Save do, and the Dock's Share for a save Photos refused. The downloads store does the
 * work. These add the haptics, and for a failed row pick the recovery that fits the error: the one the Dock's button
 * would run, or a toast when only the user can fix it (docs/DESIGN.md 8.7, 8.9). An item that Photos refused is the
 * exception: the Dock's button shares its file, while a row offers Retry only once that file is gone, and then downloads
 * it again.
 */
import type { Side } from '@/copy';
import { batchJobs, type DownloadJob, jobProgress, keptShare, shareJob, useDownloads } from '@/core/downloads';
import { fileExists } from '@/core/files';
import { haptics } from '@/core/haptics';
import { openAppSettings } from '@/core/saver';
import { shareFile } from '@/core/share';
import { type ErrorAction, type ErrorView, errorView } from '@/features/errors';
import { showToast } from '@/features/toast/store';

import type { RowActionKind } from './rows';

/** A row's button. Each starts a transfer, so each plays `start`. */
export function runRowAction(job: DownloadJob, kind: RowActionKind, side: Side): void {
  switch (kind) {
    case 'retry':
      retryJob(job, side);
      break;
    case 'save':
      haptics.start();
      useDownloads.getState().saveReady(job.id);
      break;
  }
}

/**
 * Opens the share sheet with the file the app kept of a batch. The sheet takes one: the first item that has a file. When the
 * phone has cleared the app's cache there is none, and the items download again.
 */
export function shareBatch(batchId: string): void {
  // Android's share sheet opens for a missing file as well.
  const job = shareJob(batchJobs(batchId).filter(({ fileUri }) => fileExists(fileUri)));
  if (job?.fileUri) {
    shareFile(job.fileUri, job.media.type).catch(() => undefined);
    return;
  }
  haptics.start();
  useDownloads.getState().retryBatch(batchId);
}

/** Shows a toast view of errorView(), whose action recovers `job`. */
function showErrorToast(view: ErrorView, job: DownloadJob): void {
  const primary = view.primary;
  showToast({
    message: view.title ?? '',
    icon: view.icon,
    action: primary && {
      label: primary.label,
      accessibilityLabel: primary.accessibilityLabel,
      haptic: primary.haptic,
      run: () => recover(primary, job),
    },
    announcement: view.announcement,
    haptic: view.haptic,
  });
}

function retryJob(job: DownloadJob, side: Side): void {
  const view = offScreenView(job, side);
  const primary = view?.primary;
  // `shareInstead` is for the file that Photos refused. A row offers Retry only once that file is gone, so the item
  // downloads again.
  if (!view || !primary || primary.id === 'shareInstead') {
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

/** What errorView() gives a failed job's row: its Retry, or the toast it needs. */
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

/** Runs a recovery errorView() chose for a row. Haptics are the caller's. */
function recover(action: ErrorAction, job: DownloadJob): void {
  if (action.id === 'openSettings') openAppSettings().catch(() => undefined);
  // Retry, and Allow access: a save Photos refused asks for access again when it runs again (src/core/saver.ts).
  else useDownloads.getState().retry(job.id);
}
