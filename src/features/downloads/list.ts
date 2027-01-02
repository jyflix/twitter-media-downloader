/**
 * The rows of the downloads list (docs/DESIGN.md 7.1): what each says, shows and offers. Plain functions of the
 * downloads store's types.
 *
 * - There is one row for every item saving, or saved in this visit (./visit.ts), the newest save on top and the items of
 *   one post in their order. What was saved before is the History's (./history.ts).
 * - The button is Cancel until the file goes to Photos, Share once it is saved, Retry once it failed, and Save for a file
 *   that iOS finished in the background (9.7).
 * - A row that has stopped is `removable`: one by one, or all of them with Clear.
 * - Screen readers hear a row as one: "Video from Kai Moreno, 46 percent", "Video 2 of 3 from Kai Moreno, Saved, 23
 *   megabytes".
 */
import { copyFor, type Side } from '@/copy';
import type { DownloadJob, RowState } from '@/core/downloads';
import { formatBytes, formatInteger, spokenBytes } from '@/engine/format';
import type { Media, MediaType, Post } from '@/engine/types';
import { spoken } from '@/features/toast/spoken';
import { transferRow } from '@/features/transfers/rows';
import type { ColorToken, IconName } from '@/ui';
import { displayPercent } from '@/ui/progress';

/** The longest status id the shortened link shows in full; a longer one keeps its first digits. */
const LINK_ID_MAX = 6;
const LINK_ID_KEPT = 3;

/** The item, as its thumbnail and badge draw it. */
export interface ListMedia {
  readonly key: string;
  readonly type: MediaType;
  /** 1-based position in the post. */
  readonly index: number;
  readonly durationMs?: number;
  readonly thumbnail: Media['thumbnail'];
}

/** A job of the downloads store, with what the screen reads for it now. */
export interface ListJob {
  readonly job: DownloadJob;
  /** `rowState()` in src/core/downloads.ts. */
  readonly state: RowState;
  /** `jobProgress()`: undefined while no size is known. */
  readonly progress: number | undefined;
  readonly post: Pick<Post, 'url' | 'author' | 'media' | 'sensitive'> & { readonly text?: string };
}

export type ListActionKind = 'cancel' | 'retry' | 'share' | 'save';

export interface ListAction {
  readonly kind: ListActionKind;
  readonly icon: IconName;
  readonly accessibilityLabel: string;
}

export type ListStatus =
  /** The thin bar: `progress` undefined sweeps (no size yet); `text` is the percent, the size so far or the step. */
  | { readonly kind: 'progress'; readonly progress?: number; readonly text: string }
  | { readonly kind: 'saved'; readonly text: string }
  | {
      readonly kind: 'note';
      readonly text: string;
      readonly color: ColorToken;
      readonly icon?: { readonly name: IconName; readonly color: ColorToken };
    };

export interface ListRow {
  /** The job's id. */
  readonly id: string;
  readonly media: ListMedia;
  readonly name: string;
  /** "@kai". */
  readonly handle: string;
  /** "x.com/kai/status/123…". */
  readonly link: string;
  readonly url: string;
  /** The post's text, trimmed: '' without any. Share then asks whether to send it with the file. */
  readonly text: string;
  /** X marks the post as sensitive: its picture is blurred. */
  readonly sensitive: boolean;
  readonly status: ListStatus;
  readonly action?: ListAction;
  /** Finished: it can leave the list (one by one, or with Clear). */
  readonly removable: boolean;
  readonly startedAt: number;
  readonly accessibilityLabel: string;
}

/** The rows of `jobs`, which are all on the list (`isListed()`). */
export function listRows(jobs: readonly ListJob[], side: Side): ListRow[] {
  const rows: ListRow[] = [];
  for (const entry of jobs) {
    const row = rowOf(entry, side);
    if (row) rows.push(row);
  }
  return rows.sort(newestFirst);
}

/** Whether a job has a row on the list: not once it's canceled, taken off the list (`hidden`), or the History's. */
export function isListed(
  job: Pick<DownloadJob, 'id' | 'status' | 'pauseReason' | 'savedAt'>,
  hidden: readonly string[],
  visitStart: number,
): boolean {
  return job.status !== 'cancelled' && !isCanceling(job) && !hidden.includes(job.id) && !isEarlier(job, visitStart);
}

/** Saved before this visit. */
export function isEarlier({ savedAt }: Pick<DownloadJob, 'savedAt'>, visitStart: number): boolean {
  return savedAt !== undefined && savedAt < visitStart;
}

/** Canceled, but the Undo bar can still bring it back. */
function isCanceling(job: Pick<DownloadJob, 'status' | 'pauseReason'>): boolean {
  return job.status === 'paused' && job.pauseReason === 'cancel';
}

/** Whether Clear has something to clear. */
export function clearable(rows: readonly ListRow[]): boolean {
  return rows.some((row) => row.removable);
}

/** "x.com/kai/status/123…": the post's link without its scheme, a long status id cut to its first digits. */
export function shortLink(url: string): string {
  const bare = url.replace(/^https?:\/\/(?:www\.)?/i, '').replace(/[?#].*$/, '');
  const match = /^([^/]+\/[^/]+\/status\/)(\d+)/.exec(bare);
  if (!match) return bare;
  const [, path, id] = match;
  return id.length > LINK_ID_MAX ? `${path}${id.slice(0, LINK_ID_KEPT)}…` : `${path}${id}`;
}

/** "Video 2 of 3" when the post has several items, else "Video". */
export function kindLabel(media: Pick<ListMedia, 'type' | 'index'>, total: number, side: Side): string {
  const { t } = copyFor(side);
  if (total <= 1)
    return t(media.type === 'video' ? 'transfers.type.video' : media.type === 'gif' ? 'transfers.type.gif' : 'transfers.type.photo');
  const values = { index: formatInteger(media.index), total: formatInteger(total) };
  return t(media.type === 'video' ? 'transfers.kind.video' : media.type === 'gif' ? 'transfers.kind.gif' : 'transfers.kind.photo', values);
}

// --- Rows ----------------------------------------------------------------------------------------------------------

/** The last row built for each job. */
const built = new WeakMap<DownloadJob, ListJob & { readonly side: Side; readonly row: ListRow | undefined }>();

/**
 * A job's row, the same object for as long as nothing about it changed. The store puts a new job in place of one that
 * changed, several times a second while it downloads, and the other rows then needn't render again.
 */
function rowOf(entry: ListJob, side: Side): ListRow | undefined {
  const last = built.get(entry.job);
  if (last && last.state === entry.state && last.progress === entry.progress && last.post === entry.post && last.side === side)
    return last.row;
  const row = jobRow(entry, side);
  built.set(entry.job, { ...entry, side, row });
  return row;
}

function jobRow({ job, state, progress, post }: ListJob, side: Side): ListRow | undefined {
  if (state === 'canceled' || isCanceling(job)) return undefined;
  const { t, tp } = copyFor(side);
  let status: ListStatus;
  let heard: string;
  let action: ListAction | undefined;
  let removable = false;

  const cancel: ListAction = { kind: 'cancel', icon: 'x', accessibilityLabel: tp('a11y.dock.cancel', 1) };
  const share: ListAction = {
    kind: 'share',
    icon: side === 'ios' ? 'share' : 'share-2',
    accessibilityLabel: t(SHARE_LABEL[job.media.type]),
  };

  switch (state) {
    case 'downloading': {
      const percent = progress === undefined ? undefined : displayPercent(progress);
      status = {
        kind: 'progress',
        progress,
        text: percent === undefined ? formatBytes(job.bytesWritten) : `${percent}%`,
      };
      heard = percent === undefined ? spokenBytes(job.bytesWritten) : t('a11y.tile.percent', { percent: String(percent) });
      action = cancel;
      break;
    }
    case 'stalled':
      status = { kind: 'progress', progress, text: transferRow(job, state, side).text };
      heard = spoken(status.text);
      action = cancel;
      break;
    case 'saving':
      status = { kind: 'progress', progress: 1, text: transferRow(job, state, side).text };
      heard = spoken(status.text);
      break;
    case 'saved': {
      const bytes = job.totalBytes ?? job.bytesWritten;
      const size = bytes > 0 ? bytes : undefined;
      status = { kind: 'saved', text: size === undefined ? t('success.saved') : t('success.savedSize', { size: formatBytes(size) }) };
      heard = size === undefined ? t('a11y.tile.saved') : t('a11y.list.savedSize', { size: spokenBytes(size) });
      action = share;
      removable = true;
      break;
    }
    default: {
      const words = transferRow(job, state, side);
      status = { kind: 'note', text: words.text, color: words.color, icon: words.icon };
      heard = spoken(words.text);
      // For its turn, or for the connection.
      const waits = state === 'waiting' || state === 'paused';
      if (waits) action = cancel;
      // Photos would refuse it again. The file is there, so it can still go elsewhere.
      else if (state === 'failed' && job.error?.code === 'save_failed' && job.fileUri) action = share;
      else if (words.action) action = { ...words.action, icon: ACTION_ICONS[words.action.kind] };
      removable = !waits;
      break;
    }
  }

  // Only the spoken label says which item it is ("Video 2 of 3").
  const kind = kindLabel(job.media, post.media.length, side);
  return {
    id: job.id,
    media: listMedia(job.media),
    name: post.author.name,
    handle: `@${post.author.handle}`,
    link: shortLink(post.url),
    url: post.url,
    text: post.text?.trim() ?? '',
    sensitive: post.sensitive,
    status,
    action,
    removable,
    startedAt: job.createdAt,
    accessibilityLabel: t('a11y.list.row', { kind, name: post.author.name, status: heard }),
  };
}

/** "Share video", "Share GIF", "Share photo". */
export const SHARE_LABEL = {
  video: 'success.shareTitle.video',
  gif: 'success.shareTitle.gif',
  photo: 'success.shareTitle.photo',
} as const satisfies Record<MediaType, string>;

const ACTION_ICONS: Record<Exclude<ListActionKind, 'cancel' | 'share'>, IconName> = {
  retry: 'rotate-ccw',
  save: 'image-down',
};

function listMedia(media: Media): ListMedia {
  return {
    key: media.key,
    type: media.type,
    index: media.index,
    ...(media.type === 'video' && media.durationMs !== undefined ? { durationMs: media.durationMs } : {}),
    thumbnail: media.thumbnail,
  };
}

/** Newest save first; within one, the post's order. */
function newestFirst(a: { startedAt: number; media: { index: number }; id: string }, b: typeof a): number {
  return b.startedAt - a.startedAt || a.media.index - b.media.index || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
