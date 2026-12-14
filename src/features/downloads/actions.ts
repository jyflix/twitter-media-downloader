/**
 * What the downloads list's controls do (docs/DESIGN.md 7.1): Share, Cancel, the transfers row actions, opening the
 * post in X, and taking rows off the list. Removing and Clear show the Undo bar (0.2, 6.21); neither ever deletes
 * anything from Photos or the Gallery.
 */
import { Keyboard, Linking } from 'react-native';

import { copyFor, type Side } from '@/copy';
import { isHeld, shareJob, useDownloads } from '@/core/downloads';
import { haptics } from '@/core/haptics';
import { savedFileUri } from '@/core/saver';
import { shareFile } from '@/core/share';
import { showToast } from '@/features/toast/store';
import { runRowAction } from '@/features/transfers/actions';
import { cancelMessage } from '@/features/transfers/rows';

import { savedItem, useHistory } from './history';
import { addSaved, type ListActionKind, type ListRow } from './list';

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
 * Share (6.17): the file the downloads store still keeps, else the saved asset's file from Photos (Gallery). When
 * neither is there, a short toast says so. Opening the share sheet plays nothing (section 5).
 */
export async function shareRow(row: ListRow, side: Side): Promise<void> {
  // The share sheet never opens over the keyboard (11.10).
  Keyboard.dismiss();
  const job = useDownloads.getState().jobs[row.id];
  const kept = job ? shareJob([job]) : undefined;
  if (kept?.fileUri && (await shared(kept.fileUri, row))) return;
  const assetId = job?.assetId ?? savedItem(row.id)?.assetId;
  const uri = assetId ? await savedFileUri(assetId) : undefined;
  if (uri && (await shared(uri, row))) return;
  showToast({ message: copyFor(side).t('toast.fileGone'), icon: 'image-off' });
}

function shared(uri: string, row: ListRow): Promise<boolean> {
  return shareFile(uri, row.media.type).then(
    () => true,
    () => false,
  );
}

/** Cancel × on a running row (9.6): held for the Undo window with its bytes kept; the commit cancels it. */
export function cancelRow(jobId: string, side: Side): void {
  haptics.tap();
  if (!useDownloads.getState().pause(jobId)) return;
  showToast({
    message: cancelMessage({ canceled: 1, saved: 0 }, 1, side),
    undo: {
      accessibilityLabel: copyFor(side).t('a11y.toast.undoCancel'),
      // The Undo of a cancel plays `start` alone (section 5).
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
 * Takes rows off the list at once, with the Undo bar: one ("Removed from the list") or every finished row with Clear
 * ("List cleared", a bulk action). Saved items leave the history; rows whose job is still running stay. Undo puts
 * them back. The files stay in Photos (Gallery).
 */
export function removeRows(rows: readonly ListRow[], side: Side, clear: boolean): void {
  const ids = new Set(rows.filter((row) => row.removable).map((row) => row.id));
  if (ids.size === 0) return;
  // `tap` is its feedback (section 5).
  haptics.tap();
  const removed = useHistory.getState().items.filter((item) => ids.has(item.id));
  useHistory.setState((state) => ({
    items: state.items.filter((item) => !ids.has(item.id)),
    hidden: [...state.hidden.filter((id) => !ids.has(id)), ...ids],
  }));
  const { t } = copyFor(side);
  showToast({
    message: clear ? t('toast.listCleared') : t('toast.rowRemoved'),
    undo: {
      accessibilityLabel: clear ? t('a11y.toast.undoClear') : t('a11y.toast.undoRemove'),
      run: () =>
        useHistory.setState((state) => ({
          items: addSaved(state.items, removed),
          hidden: state.hidden.filter((id) => !ids.has(id)),
        })),
    },
    weight: clear ? 'bulk' : 'single',
  });
}
