/**
 * What the controls of the downloads list and the History do (docs/DESIGN.md 7.1): Share, Cancel, opening the post in X,
 * and taking rows off. Remove and Clear never delete anything from Photos or the Gallery. They delete what the app
 * remembers of an item, at once, and its own copy of the file, once the Undo bar is gone. With the last item the pictures
 * go as well that the app has loaded.
 */
import { Image } from 'expo-image';
import { Keyboard, Linking } from 'react-native';

import { copyFor, type Side } from '@/copy';
import { type DownloadJob, isHeld, shareJob, useDownloads } from '@/core/downloads';
import { fileExists } from '@/core/files';
import { haptics } from '@/core/haptics';
import { removeFromHistory, restoreToHistory, type SavedItem, savedItem, useHistory } from '@/core/history';
import { savedFileUri } from '@/core/saver';
import { shareFile, shareFileWithText } from '@/core/share';
import type { MediaType } from '@/engine/types';
import { showToast } from '@/features/toast/store';
import { runRowAction } from '@/features/transfers/actions';
import { cancelMessage } from '@/features/transfers/rows';

import type { ListActionKind, ListRow } from './list';
import { listedSaves, useHiddenRows } from './use-list';
import { useVisit } from './visit';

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
export function openPost(row: Pick<ListRow, 'url'>): void {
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
  if (kept?.fileUri && there && (await shared(kept.fileUri, row.media.type, text, side))) return;
  if (kept?.status === 'failed' && !there) {
    haptics.start();
    useDownloads.getState().retry(kept.id);
    return;
  }
  if (job && (await sharedFromGallery(job, row.media.type, text, side))) return;
  showToast({ message: copyFor(side).t('toast.fileGone'), icon: 'image-off' });
}

/** Share on a row of the History: the file the app still has from this run, else on Android the one in the Gallery. */
export async function shareItem(item: SavedItem, side: Side, withText = false): Promise<void> {
  Keyboard.dismiss();
  const text = withText ? (item.text ?? '') : '';
  const kept = jobsWith([item]).findLast((job) => fileExists(job.fileUri));
  if (kept?.fileUri && (await shared(kept.fileUri, item.type, text, side))) return;
  if (await sharedFromGallery(item, item.type, text, side)) return;
  showToast({ message: copyFor(side).t('toast.fileGone'), icon: 'image-off' });
}

async function sharedFromGallery(
  { assetId, fileName }: Pick<DownloadJob | SavedItem, 'assetId' | 'fileName'>,
  type: MediaType,
  text: string,
  side: Side,
): Promise<boolean> {
  const uri = assetId && fileName ? await savedFileUri(assetId, fileName) : undefined;
  return uri !== undefined && shared(uri, type, text, side);
}

async function shared(uri: string, type: MediaType, text: string, side: Side): Promise<boolean> {
  try {
    if (!text) {
      await shareFile(uri, type);
      return true;
    }
    const how = await shareFileWithText(uri, type, text);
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
 * Takes the finished ones of `rows` off the list, with an Undo bar: one row, or with `clear` every one. The saved ones won't
 * come up in the History either, and stay in Photos (Gallery). Once the bar is gone, the files the app kept for all of them
 * (for Share, or a retry) are deleted.
 */
export function removeRows(rows: readonly ListRow[], side: Side, clear: boolean): void {
  const removed = rows.filter((row) => row.removable);
  const ids = new Set(removed.map((row) => row.id));
  if (ids.size === 0) return;
  haptics.tap();
  const { jobs, batches } = useDownloads.getState();
  // A row that failed may have an older save of the same item in the History, which has nothing to do with it.
  const keys = new Set(removed.filter((row) => jobs[row.id]?.savedToPhotos).map((row) => row.media.key));
  const remembered = useHistory.getState().items.filter((item) => keys.has(item.id));
  const { t } = copyFor(side);
  // First: the bar before it commits now, and must still find what this one takes out.
  showToast({
    message: clear ? t('toast.listCleared') : t('toast.rowRemoved'),
    undo: {
      accessibilityLabel: clear ? t('a11y.toast.undoClear') : t('a11y.toast.undoRemove'),
      run: () => {
        useHiddenRows.setState((state) => ({ ids: state.ids.filter((id) => !ids.has(id)) }));
        restoreToHistory(remembered);
      },
    },
    // Not after an Undo: the rows it brought back keep their files.
    commit: () => {
      useDownloads.getState().releaseFiles([...ids]);
      forgetPictures();
    },
    weight: clear ? 'bulk' : 'single',
  });
  useHiddenRows.setState((state) => ({ ids: [...state.ids.filter((id) => !ids.has(id)), ...ids] }));
  removeFromHistory(keys);
  // Saved twice, an item has two rows and one entry, which stays as long as one of the rows does.
  const left = listedSaves(jobs, useHiddenRows.getState().ids, useVisit.getState().startedAt).filter((job) => keys.has(job.media.key));
  restoreToHistory(left.flatMap((job) => (batches[job.batchId] ? [savedItem(job, batches[job.batchId].post)] : [])));
}

/** Takes items out of the History, with an Undo bar: one, or with `clear` all that it shows. */
export function removeItems(items: readonly SavedItem[], side: Side, clear: boolean): void {
  if (items.length === 0) return;
  haptics.tap();
  const { t } = copyFor(side);
  showToast({
    message: clear ? t('toast.historyCleared') : t('toast.rowRemoved'),
    undo: {
      accessibilityLabel: clear ? t('a11y.toast.undoClear') : t('a11y.toast.undoRemove'),
      run: () => restoreToHistory(items),
    },
    commit: () => {
      useDownloads.getState().releaseFiles(jobsWith(items).map((job) => job.id));
      forgetPictures();
    },
    weight: clear ? 'bulk' : 'single',
  });
  // After the bar: the one before it commits now, and must still find these.
  removeFromHistory(new Set(items.map((item) => item.id)));
}

/** Deletes the pictures of posts from the app's cache, once it remembers nothing any more. They can't be told apart there. */
function forgetPictures(): void {
  if (useHistory.getState().items.length === 0) Image.clearDiskCache().catch(() => undefined);
}

/** The saved jobs of this run that `items` came from. An item saved again since then has a newer job, which stays out. */
function jobsWith(items: readonly SavedItem[]): DownloadJob[] {
  const savedAt = new Map(items.map((item) => [item.id, item.savedAt]));
  return Object.values(useDownloads.getState().jobs).filter((job) => {
    const at = savedAt.get(job.media.key);
    return at !== undefined && job.status === 'done' && job.createdAt <= at;
  });
}
