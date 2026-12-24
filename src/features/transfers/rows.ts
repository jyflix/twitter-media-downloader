/**
 * A download in words, for the rows of the downloads list (docs/DESIGN.md 6.16) and for what is said when it is canceled
 * or ends. Plain functions of the downloads store's types.
 */
import { copyFor, type Side } from '@/copy';
import type { CancelCounts, DownloadJob, RowState } from '@/core/downloads';
import { formatInteger } from '@/engine/format';
import type { MediaType } from '@/engine/types';
import { spoken } from '@/features/toast/spoken';
import type { ColorToken, IconName } from '@/ui';

/** What a row's button does once the download has stopped (9.7). */
export type RowActionKind = 'retry' | 'save' | 'downloadAgain' | 'resume';

export interface TransferRowView {
  /** "Waiting", "Failed". */
  readonly text: string;
  readonly color: ColorToken;
  readonly icon?: { readonly name: IconName; readonly color: ColorToken };
  readonly action?: { readonly kind: RowActionKind; readonly accessibilityLabel: string };
}

/**
 * The type word inside a sentence: "video", "GIF", "photo" ("Retry photo 4"). The copy has the words capitalized
 * (`transfers.type`); a capital followed by lower case is lowered, an acronym kept.
 */
export function typeWord(type: MediaType, side: Side): string {
  const word = copyFor(side).t(type === 'video' ? 'transfers.type.video' : type === 'gif' ? 'transfers.type.gif' : 'transfers.type.photo');
  const second = word.charAt(1);
  return second && second === second.toLocaleLowerCase() && second !== second.toLocaleUpperCase()
    ? word.charAt(0).toLocaleLowerCase() + word.slice(1)
    : word;
}

/**
 * The words and the button of a job in `state`. The downloads list writes a downloading or saved one itself, with its
 * size and progress, and has no row for a canceled one. `interrupted` and a pause for `relaunch` don't occur any more:
 * earlier versions restored them after a relaunch, and jobs now live in memory only (src/core/downloads.ts).
 */
export function transferRow(job: DownloadJob, state: Exclude<RowState, 'downloading' | 'saved' | 'canceled'>, side: Side): TransferRowView {
  const { t } = copyFor(side);
  switch (state) {
    case 'waiting':
      return { text: t('transfers.status.waiting'), color: 'text.tertiary', icon: { name: 'clock', color: 'text.tertiary' } };
    case 'stalled':
      return { text: t('progress.waitingX'), color: 'text.secondary' };
    case 'paused': {
      // Nobody paused this one: it waits for the connection.
      if (job.pauseReason === 'offline') return { text: t('progress.waitingConnection'), color: 'text.secondary' };
      const paused: TransferRowView = {
        text: t('transfers.status.paused'),
        color: 'text.secondary',
        icon: { name: 'pause', color: 'text.secondary' },
      };
      return job.pauseReason === 'relaunch'
        ? { ...paused, action: { kind: 'resume', accessibilityLabel: t('transfers.action.resume') } }
        : paused;
    }
    case 'saving':
      return { text: t('transfers.status.saving'), color: 'text.secondary' };
    case 'failed': {
      const item = { type: typeWord(job.media.type, side), index: formatInteger(job.media.index) };
      return {
        text: t('transfers.status.failed'),
        color: 'status.danger',
        action: { kind: 'retry', accessibilityLabel: t('a11y.card.retry', item) },
      };
    }
    case 'unavailable':
      return { text: t('transfers.status.unavailable'), color: 'text.tertiary' };
    case 'readyToSave':
      return {
        text: t('transfers.status.readyToSave'),
        color: 'text.secondary',
        action: { kind: 'save', accessibilityLabel: t('transfers.action.save') },
      };
    case 'interrupted':
      return {
        text: t('transfers.status.interrupted'),
        color: 'text.secondary',
        action: { kind: 'downloadAgain', accessibilityLabel: t('transfers.action.downloadAgain') },
      };
  }
}

/** The Undo bar after a cancel: "Download canceled", "Canceled 3 items" or "Canceled 2 items · 2 saved". */
export function cancelMessage(counts: CancelCounts, items: number, side: Side): string {
  const { t, tp } = copyFor(side);
  if (items <= 1) return t('toast.downloadCanceled');
  if (counts.saved > 0) return tp('toast.canceledItemsSaved', counts.canceled, { saved: formatInteger(counts.saved) });
  return tp('toast.canceledItems', counts.canceled);
}

/** Every item of the batch has stopped: saved, failed or canceled. Nothing runs, waits, or is ready to save. */
export function hasEnded(jobs: readonly DownloadJob[]): boolean {
  return jobs.length > 0 && jobs.every((job) => job.status === 'done' || job.status === 'failed' || job.status === 'cancelled');
}

const SAVED = { video: 'transfers.pill.savedVideo', gif: 'transfers.pill.savedGif', photo: 'transfers.pill.savedPhoto' } as const;

/**
 * What a screen reader hears when a batch has ended (./transfer-announcer.ts): "Saved 2 items" or "1 save failed".
 * Nothing for a batch the user canceled, since the Undo bar spoke for it.
 */
export function endedAnnouncement(jobs: readonly DownloadJob[], side: Side): string | undefined {
  const { t, tp } = copyFor(side);
  if (jobs.some((job) => job.status === 'cancelled')) return undefined;
  const failed = jobs.filter((job) => job.status === 'failed').length;
  if (failed > 0) return spoken(tp('transfers.pill.failed', failed));
  const saved = jobs.filter((job) => job.status === 'done');
  const [first] = saved;
  if (!first) return undefined;
  return saved.length === 1 ? t(SAVED[first.media.type]) : t('transfers.pill.savedItems', { count: formatInteger(saved.length) });
}
