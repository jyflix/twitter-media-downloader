/**
 * What the downloads list's controls do (docs/DESIGN.md 7.1): Share, Cancel, opening the post in X, and taking rows off
 * the list. Remove and Clear never delete anything from Photos or the Gallery, only the app's own copies of the files,
 * and that once the Undo bar is gone.
 */
import { Keyboard, Linking } from 'react-native';

import { copyFor, type Side } from '@/copy';
import { isHeld, shareJob, useDownloads } from '@/core/downloads';
import { fileExists } from '@/core/files';
import { haptics } from '@/core/haptics';
import { savedFileUri } from '@/core/saver';
import { shareFile, shareFileWithText } from '@/core/share';
import { showToast } from '@/features/toast/store';
import { runRowAction } from '@/features/transfers/actions';
import { cancelMessage } from '@/features/transfers/rows';

import type { ListActionKind, ListRow } from './list';
import { useHiddenRows } from './use-list';

/** A row's trailing button. */
export function runListAction(row: ListRow, kind: ListActionKind, side: Side): void {
  if (kind === 'share') {
    void shareRow(row, side);
    return;
  }
  if (kind === 'cancel') {
    cancelRow(row.id, side);
    return;
  }
  const job = useDownloads.getState().jobs[row.id];
  if (job) runRowAction(job, kind, side);
}

/** Opens the post in X (or the browser). */
export function openPost(row: ListRow): void {
  Linking.openURL(row.url).catch(() => undefined);
}

/**
 * Shares the file the app still keeps, else on Android the saved one from the Gallery. A toast says so when there's
 * none, and an item that was never saved downloads again. `withText` sends the post's text along as the caption. Where
 * the phone can't send both, the text is copied instead, and a toast says that.
 */
export async function shareRow(row: ListRow, side: Side, withText = false): Promise<void> {
  // Or it would be under the share sheet.
  Keyboard.dismiss();
  const job = useDownloads.getState().jobs[row.id];
  const kept = job ? shareJob([job]) : undefined;
  const text = withText ? row.text : '';
  // The phone may have cleared the app's cache, and Android's share sheet opens for a missing file as well.
  const there = fileExists(kept?.fileUri);
  if (kept?.fileUri && there && (await shared(kept.fileUri, row, text, side))) return;
  if (kept?.status === 'failed' && !there) {
    haptics.start();
    useDownloads.getState().retry(kept.id);
    return;
  }
  const assetId = job?.assetId;
  const uri = assetId ? await savedFileUri(assetId) : undefined;
  if (uri && (await shared(uri, row, text, side))) return;
  showToast({ message: copyFor(side).t('toast.fileGone'), icon: 'image-off' });
}

async function shared(uri: string, row: ListRow, text: string, side: Side): Promise<boolean> {
  try {
    if (!text) {
      await shareFile(uri, row.media.type);
      return true;
    }
    const how = await shareFileWithText(uri, row.media.type, text);
    if (how === 'textCopied') showToast({ message: copyFor(side).t('toast.textCopied') });
    return true;
  } catch {
    return false;
  }
}

/** Cancels a running item. It is only paused while the Undo bar shows, so that Undo can go on from the bytes it has. */
function cancelRow(jobId: string, side: Side): void {
  haptics.tap();
  if (!useDownloads.getState().pause(jobId)) return;
  showToast({
    message: cancelMessage({ canceled: 1, saved: 0 }, 1, side),
    undo: {
      accessibilityLabel: copyFor(side).t('a11y.toast.undoCancel'),
      // The download starts again.
      haptic: 'start',
      run: () => useDownloads.getState().resume(jobId),
    },
    commit: () => {
      const store = useDownloads.getState();
      const job = store.jobs[jobId];
      if (job && isHeld(job)) store.cancel(jobId);
    },
  });
}

/**
 * Takes the finished ones of `rows` off the list, with an Undo bar: one row, or with `clear` every one. Once the bar is
 * gone, the files the app kept for them (for Share, or a retry) are deleted. The saved ones stay in Photos (Gallery).
 */
export function removeRows(rows: readonly ListRow[], side: Side, clear: boolean): void {
  const ids = new Set(rows.filter((row) => row.removable).map((row) => row.id));
  if (ids.size === 0) return;
  haptics.tap();
  useHiddenRows.setState((state) => ({ ids: [...state.ids.filter((id) => !ids.has(id)), ...ids] }));
  const { t } = copyFor(side);
  showToast({
    message: clear ? t('toast.listCleared') : t('toast.rowRemoved'),
    undo: {
      accessibilityLabel: clear ? t('a11y.toast.undoClear') : t('a11y.toast.undoRemove'),
      run: () => useHiddenRows.setState((state) => ({ ids: state.ids.filter((id) => !ids.has(id)) })),
    },
    // Not after an Undo: the rows it brought back keep their files.
    commit: () => useDownloads.getState().releaseFiles([...ids]),
    weight: clear ? 'bulk' : 'single',
  });
}
