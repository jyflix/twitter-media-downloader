/**
 * The downloads list's model (docs/DESIGN.md 7.1): from the moment Save is tapped, the Save canvas lists every item
 * saving and saved while the app runs, newest first, one row each. Plain TypeScript over the downloads store's types,
 * so the components draw what these return and the unit tests read the same values.
 *
 * - **Rows** are the downloads store's jobs, which live in memory only: each link saved adds its rows on top, they
 *   stay until they're removed or cleared or the app is killed, and a cold start opens on an empty list. Jobs held
 *   for a cancel's Undo window, and cancelled ones, have no row. Rows taken off the list are `hidden`.
 * - **Order.** Newest save first; the items of one post in their order in it.
 * - **Each row** names the author ("Kai Moreno", "@kai"), with no profile picture or item line, the
 *   post's link shortened ("x.com/kai/status/123…") and the state: a thin bar with the percent (or the size so far)
 *   while it downloads, "Saved to Photos · 23 MB" once saved, else the transfers row's words ("Waiting", "Failed").
 * - **Actions.** Cancel while it runs, Retry once it failed, Save once iOS downloaded it in the background (9.7),
 *   Share once saved, and also when Photos refused the finished file (8.7). Finished rows are `removable`: one by one,
 *   or all at once with Clear.
 * - **Spoken** as one element: "Video from Kai Moreno, 46 percent", "Video 2 of 3 from Kai Moreno, Saved, 23 megabytes".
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
  readonly post: Pick<Post, 'url' | 'author' | 'media'> & { readonly text?: string };
}

export type ListActionKind = 'cancel' | 'retry' | 'share' | 'save' | 'downloadAgain' | 'resume';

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
  readonly status: ListStatus;
  readonly action?: ListAction;
  /** Finished: it can leave the list (one by one, or with Clear). */
  readonly removable: boolean;
  readonly startedAt: number;
  /** "Video from Kai Moreno, 46 percent". */
  readonly accessibilityLabel: string;
}

/**
 * The list: the store's jobs less the `hidden` ones, newest first. A job held for a cancel's Undo window, or
 * cancelled, has no row.
 */
export function listRows(jobs: readonly ListJob[], hidden: ReadonlySet<string>, side: Side): ListRow[] {
  const rows: ListRow[] = [];
  for (const entry of jobs) {
    const row = jobRow(entry, side);
    if (row && !hidden.has(row.id)) rows.push(row);
  }
  return rows.sort(newestFirst);
}

/** The list has a row: a job that isn't cancelled or held, and wasn't taken off it. */
export function hasRows(jobs: readonly Pick<DownloadJob, 'id' | 'status' | 'pauseReason'>[], hidden: readonly string[]): boolean {
  const gone = new Set(hidden);
  return jobs.some((job) => job.status !== 'cancelled' && !(job.status === 'paused' && job.pauseReason === 'cancel') && !gone.has(job.id));
}

/** Clear has something to clear: a finished row. */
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

function jobRow({ job, state, progress, post }: ListJob, side: Side): ListRow | undefined {
  if (state === 'canceled' || (job.status === 'paused' && job.pauseReason === 'cancel')) return undefined;
  const { t, tp } = copyFor(side);
  const total = post.media.length;
  const base = transferRow(job, state, total, side);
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
  const offline = state === 'paused' && job.pauseReason === 'offline';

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
      status = { kind: 'progress', progress, text: base.status.text ?? '' };
      heard = spoken(status.text);
      action = cancel;
      break;
    case 'saving':
      status = { kind: 'progress', progress: 1, text: base.status.text ?? '' };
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
      const text = base.status.text ?? t('transfers.status.readyToSave');
      status = {
        kind: 'note',
        text,
        color: base.status.color,
        icon: base.status.icon ? { name: base.status.icon.name, color: base.status.icon.color } : undefined,
      };
      heard = spoken(text);
      if (state === 'waiting' || offline) action = cancel;
      // Trying again would only be refused again. The file is there, so it can still go elsewhere.
      else if (state === 'failed' && job.error?.code === 'save_failed' && job.fileUri) action = share;
      else if (base.action) action = rowAction(base.action.kind, base.action.accessibilityLabel);
      removable = state !== 'waiting' && !offline;
      break;
    }
  }

  // Only the spoken label names the item ("Video 2 of 3"); the row doesn't show it.
  const kind = kindLabel(job.media, total, side);
  return {
    id: job.id,
    media: listMedia(job.media),
    name: post.author.name,
    handle: `@${post.author.handle}`,
    link: shortLink(post.url),
    url: post.url,
    text: post.text?.trim() ?? '',
    status,
    action,
    removable,
    startedAt: job.createdAt,
    accessibilityLabel: t('a11y.list.row', { kind, name: post.author.name, status: heard }),
  };
}

/** "Share video", "Share GIF", "Share photo". */
const SHARE_LABEL = {
  video: 'success.shareTitle.video',
  gif: 'success.shareTitle.gif',
  photo: 'success.shareTitle.photo',
} as const satisfies Record<MediaType, string>;

const ACTION_ICONS: Record<Exclude<ListActionKind, 'cancel' | 'share'>, IconName> = {
  retry: 'rotate-ccw',
  save: 'image-down',
  downloadAgain: 'rotate-ccw',
  resume: 'play',
};

function rowAction(kind: Exclude<ListActionKind, 'cancel' | 'share'>, accessibilityLabel: string): ListAction {
  return { kind, icon: ACTION_ICONS[kind], accessibilityLabel };
}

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
