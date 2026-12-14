/**
 * The downloads list's model (docs/DESIGN.md 7.1): from the moment Save is tapped, the Save canvas lists every item
 * saving and saved, newest first, one row each. Plain TypeScript over the downloads store's types, so the components
 * draw what these return and the unit tests read the same values.
 *
 * - **Rows** come from the downloads store's jobs while it has them (progress, the kept file), else from the saved
 *   history: what a row and Share need once the job is gone (after a relaunch), capped at `HISTORY_CAP` items.
 *   Jobs held for a cancel's Undo window, and cancelled ones, have no row. Rows taken off the list are `hidden`.
 * - **Order.** Newest save first; the items of one post in their order in it.
 * - **Each row** names the author ("Kai Moreno", "@kai"), the item when the post has several ("Video 2 of 3"), the
 *   post's link shortened ("x.com/kai/status/123…") and the state: a thin bar with the percent (or the size so far)
 *   while it downloads, "Saved to Photos · 23 MB" once saved, else the transfers row's words ("Waiting", "Failed").
 * - **Actions.** Cancel while it runs, Retry once it failed, Share once saved; Resume, Save and Download again for
 *   what a relaunch left (9.7). Finished rows are `removable`: one by one, or all at once with Clear.
 * - **Spoken** as one element: "Video from Kai Moreno, 46 percent", "Video 2 of 3 from Kai Moreno, Saved, 23 megabytes".
 */
import { copyFor, type Side } from '@/copy';
import type { DownloadJob, RowState } from '@/core/downloads';
import { formatBytes, formatInteger, spokenBytes } from '@/engine/format';
import type { Author, Media, MediaType, Post } from '@/engine/types';
import { spoken } from '@/features/toast/spoken';
import { transferRow } from '@/features/transfers/rows';
import type { ColorToken, IconName } from '@/ui';
import { displayPercent } from '@/ui/progress';

/** The saved items the list keeps: about the last 50. */
export const HISTORY_CAP = 50;

/** The longest status id the shortened link shows in full; a longer one keeps its first digits. */
const LINK_ID_MAX = 6;
const LINK_ID_KEPT = 3;

/** The author, as a row draws it. */
export type ListAuthor = Pick<Author, 'name' | 'handle' | 'avatarUrl' | 'avatarShape'>;

/** The item, as its thumbnail and badge draw it. */
export interface ListMedia {
  readonly key: string;
  readonly type: MediaType;
  /** 1-based position in the post. */
  readonly index: number;
  readonly durationMs?: number;
  readonly thumbnail: Media['thumbnail'];
}

/** A saved item, kept once its job is gone: what its row and Share need. */
export interface SavedItem {
  /** The job's id: one item per saved file. */
  readonly id: string;
  readonly postUrl: string;
  readonly author: ListAuthor;
  readonly media: ListMedia;
  /** How many items the post has. */
  readonly total: number;
  /** The saved file's size, when measured. */
  readonly bytes?: number;
  /** When its save started: the list's order. */
  readonly startedAt: number;
  readonly savedAt: number;
  /** Its asset in Photos (Gallery), to share the file again (src/core/saver.ts). */
  readonly assetId?: string;
}

/** A job of the downloads store, with what the screen reads for it now. */
export interface ListJob {
  readonly job: DownloadJob;
  /** `rowState()` in src/core/downloads.ts. */
  readonly state: RowState;
  /** `jobProgress()`: undefined while no size is known. */
  readonly progress: number | undefined;
  readonly post: Pick<Post, 'url' | 'author' | 'media'>;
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
  /** The job's id, which the saved item keeps. */
  readonly id: string;
  /** The downloads store still has its job. */
  readonly live: boolean;
  readonly author: ListAuthor;
  readonly media: ListMedia;
  readonly name: string;
  /** "@kai". */
  readonly handle: string;
  /** "Video 2 of 3" when the post has several items. */
  readonly kind?: string;
  /** "x.com/kai/status/123…". */
  readonly link: string;
  readonly url: string;
  readonly status: ListStatus;
  readonly action?: ListAction;
  /** Finished: it can leave the list (one by one, or with Clear). */
  readonly removable: boolean;
  readonly startedAt: number;
  /** "Video from Kai Moreno, 46 percent". */
  readonly accessibilityLabel: string;
}

/** The saved item for a job its save finished; undefined before that. */
export function savedItemOf(job: DownloadJob, post: Pick<Post, 'url' | 'author' | 'media'>): SavedItem | undefined {
  if (job.status !== 'done') return undefined;
  const { media } = job;
  const bytes = job.totalBytes ?? (job.bytesWritten > 0 ? job.bytesWritten : undefined);
  return {
    id: job.id,
    postUrl: post.url,
    author: authorOf(post.author),
    media: listMedia(media),
    total: post.media.length,
    ...(bytes !== undefined ? { bytes } : {}),
    startedAt: job.createdAt,
    savedAt: job.finishedAt ?? job.createdAt,
    ...(job.assetId !== undefined ? { assetId: job.assetId } : {}),
  };
}

/** Adds saved items to the history (a newer copy replaces an item), newest first, capped at `cap`. */
export function addSaved(history: readonly SavedItem[], items: readonly SavedItem[], cap: number = HISTORY_CAP): SavedItem[] {
  const fresh = new Set(items.map((item) => item.id));
  return [...items, ...history.filter((item) => !fresh.has(item.id))].sort(newestFirst).slice(0, cap);
}

/** A stored value that is a saved item: what a load keeps of the stored history. */
export function isSavedItem(value: unknown): value is SavedItem {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Partial<Record<keyof SavedItem, unknown>>;
  const author = item.author as Partial<Record<keyof ListAuthor, unknown>> | null | undefined;
  const media = item.media as Partial<Record<keyof ListMedia, unknown>> | null | undefined;
  return (
    typeof item.id === 'string' &&
    typeof item.postUrl === 'string' &&
    typeof item.startedAt === 'number' &&
    typeof item.savedAt === 'number' &&
    typeof item.total === 'number' &&
    typeof author?.name === 'string' &&
    typeof author.handle === 'string' &&
    typeof media?.key === 'string' &&
    (media.type === 'video' || media.type === 'gif' || media.type === 'photo') &&
    typeof media.index === 'number' &&
    typeof media.thumbnail === 'object' &&
    media.thumbnail !== null
  );
}

/**
 * The list: the store's jobs, then the saved items whose job is gone, less the `hidden` ones, newest first. A job
 * held for a cancel's Undo window, or cancelled, has no row.
 */
export function listRows(jobs: readonly ListJob[], history: readonly SavedItem[], hidden: ReadonlySet<string>, side: Side): ListRow[] {
  const rows: ListRow[] = [];
  const seen = new Set<string>();
  for (const entry of jobs) {
    seen.add(entry.job.id);
    const row = jobRow(entry, side);
    if (row && !hidden.has(row.id)) rows.push(row);
  }
  for (const item of history) {
    if (!seen.has(item.id) && !hidden.has(item.id)) rows.push(savedRow(item, side));
  }
  return rows.sort(newestFirst);
}

/** The list has a row: a job that isn't cancelled or held, or a saved item, that wasn't taken off it. */
export function hasRows(
  jobs: readonly Pick<DownloadJob, 'id' | 'status' | 'pauseReason'>[],
  items: readonly Pick<SavedItem, 'id'>[],
  hidden: readonly string[],
): boolean {
  const gone = new Set(hidden);
  const listed = (job: Pick<DownloadJob, 'id' | 'status' | 'pauseReason'>) =>
    job.status !== 'cancelled' && !(job.status === 'paused' && job.pauseReason === 'cancel') && !gone.has(job.id);
  return jobs.some(listed) || items.some((item) => !gone.has(item.id));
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
    case 'saved':
      return savedRow(savedItemOf(job, post) ?? fallbackItem(job, post), side, true);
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
      else if (base.action) action = rowAction(base.action.kind, base.action.accessibilityLabel);
      removable = state !== 'waiting' && !offline;
      break;
    }
  }

  const kind = kindLabel(job.media, total, side);
  return {
    id: job.id,
    live: true,
    author: authorOf(post.author),
    media: listMedia(job.media),
    name: post.author.name,
    handle: `@${post.author.handle}`,
    kind: total > 1 ? kind : undefined,
    link: shortLink(post.url),
    url: post.url,
    status,
    action,
    removable,
    startedAt: job.createdAt,
    accessibilityLabel: t('a11y.list.row', { kind, name: post.author.name, status: heard }),
  };
}

function savedRow(item: SavedItem, side: Side, live = false): ListRow {
  const { t } = copyFor(side);
  const kind = kindLabel(item.media, item.total, side);
  const size = item.bytes !== undefined && item.bytes > 0 ? item.bytes : undefined;
  const text = size === undefined ? t('success.saved') : t('success.savedSize', { size: formatBytes(size) });
  const heard = size === undefined ? t('a11y.tile.saved') : t('a11y.list.savedSize', { size: spokenBytes(size) });
  return {
    id: item.id,
    live,
    author: item.author,
    media: item.media,
    name: item.author.name,
    handle: `@${item.author.handle}`,
    kind: item.total > 1 ? kind : undefined,
    link: shortLink(item.postUrl),
    url: item.postUrl,
    status: { kind: 'saved', text },
    action: { kind: 'share', icon: side === 'ios' ? 'share' : 'share-2', accessibilityLabel: t(SHARE_LABEL[item.media.type]) },
    removable: true,
    startedAt: item.startedAt,
    accessibilityLabel: t('a11y.list.row', { kind, name: item.author.name, status: heard }),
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

/** A saved job's item when savedItemOf() has none (never, for a saved job): its own fields. */
function fallbackItem(job: DownloadJob, post: Pick<Post, 'url' | 'author' | 'media'>): SavedItem {
  return {
    id: job.id,
    postUrl: post.url,
    author: authorOf(post.author),
    media: listMedia(job.media),
    total: post.media.length,
    startedAt: job.createdAt,
    savedAt: job.finishedAt ?? job.createdAt,
  };
}

function authorOf(author: ListAuthor): ListAuthor {
  return {
    name: author.name,
    handle: author.handle,
    ...(author.avatarUrl ? { avatarUrl: author.avatarUrl } : {}),
    avatarShape: author.avatarShape,
  };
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
