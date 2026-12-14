/**
 * The PostCard family's words (docs/DESIGN.md 6.7 to 6.13, 12.1): the handle line, the stats row, the badges and
 * list rows, and the accessibility labels. Everything comes from the copy deck and the 9.4 formatters; a value that
 * is missing (no date, no duration) takes its separator with it, so nothing reads "Video, " or "@nasa · ".
 *
 * The post's own text, name and handle are placed after the tidying, in one pass, so it never changes them.
 */
import { t, tp } from '@/copy';
import {
  formatBytes,
  formatCount,
  formatDuration,
  formatInteger,
  formatRelativeTime,
  formatShortDate,
  spokenDuration,
  spokenRelativeTime,
  spokenShortDate,
} from '@/engine/format';
import type { Media, Post, VerificationKind, VideoVariant } from '@/engine/types';
import { displayPercent } from '@/ui/progress';

import { statsShowDate } from './layout';
import type { ItemTransfer } from './media';

// --- Templates with missing values and the post's own words -----------------------------------------------

/** Stands for a missing value until `tidy` removes it with its separator. */
const GAP = '\uE000';
/** Stand for the post's own words (name, handle, text) until `place` puts them in. */
const NAME = '\uE001';
const HANDLE = '\uE002';
const TEXT = '\uE003';
const OWN_WORDS = /[\uE001-\uE003]/g;

/** A value, or the gap mark when there is none. */
const orGap = (value: string | undefined) => (value ? value : GAP);

/** Removes each gap with the separator before it (or after it, at the start), then the spaces left at the ends. */
function tidy(text: string): string {
  return text
    .replace(/(?:, | · )\uE000/g, '')
    .replace(/\uE000(?:, | · )?/g, '')
    .trim();
}

/** Puts the post's own words in place of their marks, in one pass: what is inserted is never read again. */
function place(text: string, words: { name?: string; handle?: string; text?: string }): string {
  return text.replace(OWN_WORDS, (mark) => (mark === NAME ? words.name : mark === HANDLE ? words.handle : words.text) ?? '');
}

/** A count to show or speak: a finite amount, rounded down. */
function amount(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value >= 0 ? Math.floor(value) : undefined;
}

// --- Header (6.7) ----------------------------------------------------------------------------------

/** ", verified", ", verified organization" or ", government", appended to the name (6.8); '' when unverified. */
export function badgeLabel(kind: VerificationKind | undefined): string {
  switch (kind) {
    case 'blue':
    case 'legacy':
      return t('a11y.post.badgeVerified');
    case 'business':
      return t('a11y.post.badgeOrganization');
    case 'government':
      return t('a11y.post.badgeGovernment');
    default:
      return '';
  }
}

/** "@nasa · 2h", or "@nasa" when the post's time is unknown. */
export function handleLine(handle: string, createdAt: string | undefined, now: number): string {
  return place(tidy(t('post.handleTime', { handle: HANDLE, time: orGap(formatRelativeTime(createdAt, now)) })), { handle });
}

/** "Replying to @esa". */
export function replyingLine(handle: string): string {
  return place(t('post.replyingTo', { handle: HANDLE }), { handle });
}

/**
 * The header and text as one element (6.7, 12.1): "NASA, verified, at nasa, 2 hours ago. {text}". "Replying to"
 * sits between the header and the text on screen, so it is read there too when it shows.
 */
export function headerLabel(post: Post, now: number, options: { replying?: boolean } = {}): string {
  const author = post.author;
  const time = spokenRelativeTime(post.createdAt, now);
  const reply = options.replying && post.replyingTo ? replyingLine(post.replyingTo) : '';
  const text = post.text.trim();
  // The reply line and the text are two sentences of the {text} part.
  const body = reply && text ? `${reply}. ${text}` : reply || text;
  const label = t('a11y.post.header', {
    name: NAME,
    badge: badgeLabel(author.verified),
    handle: HANDLE,
    time: orGap(time),
    text: body ? TEXT : GAP,
  });
  return place(tidy(label), { name: author.name.trim() || author.handle, handle: author.handle, text: body });
}

/**
 * The language the header element is read in, from `post.lang` (12.1), or undefined when X marks the text as
 * undetermined ("und"), as having no language ("zxx"), or with one of its private codes for posts of only media,
 * hashtags, mentions or a short reply ("qme", "qht", "qam", "qst"…).
 */
export function speechLanguage(lang: string | undefined): string | undefined {
  const tag = lang?.trim();
  if (!tag || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(tag)) return undefined;
  const primary = tag.split('-')[0].toLowerCase();
  if (['und', 'zxx', 'mul', 'mis'].includes(primary) || /^q[a-t][a-z]$/.test(primary)) return undefined;
  // X still writes some retired codes: Indonesian "in", Hebrew "iw", Yiddish "ji".
  const current = ({ in: 'id', iw: 'he', ji: 'yi' } as Record<string, string>)[primary];
  return current ? [current, ...tag.split('-').slice(1)].join('-') : tag;
}

// --- Quoted-source chip (6.7) ---------------------------------------------------------------------------

/** "Video from @spacex's quoted post", "GIF from…" or "Photo from…"; undefined when the media is the post's own. */
export function quotedChipText(post: Pick<Post, 'media' | 'mediaSource'>): string | undefined {
  const source = post.mediaSource;
  if (!source) return undefined;
  const handle = source.author.handle;
  const types = new Set(post.media.map((media) => media.type));
  const text = types.has('video')
    ? t('post.quoted.video', { handle: HANDLE })
    : types.has('gif')
      ? t('post.quoted.gif', { handle: HANDLE })
      : t('post.quoted.photo', { handle: HANDLE });
  return place(text, { handle });
}

// --- Stats row (6.7) ---------------------------------------------------------------------------------

export type StatsRow = { likes?: string; replies?: string; date?: string };

/**
 * The stats row: likes and replies ("33.7K"), and the absolute date ("Mar 3") while the header's time is relative
 * (`statsShowDate`), so the date never shows twice. Reposts and views never show.
 */
export function statsRow(post: Pick<Post, 'stats' | 'createdAt'>, now: number): StatsRow | undefined {
  const likes = amount(post.stats.likes);
  const replies = amount(post.stats.replies);
  const date = statsShowDate(post.createdAt, now) ? formatShortDate(post.createdAt, now) : '';
  const row: StatsRow = {
    likes: likes === undefined ? undefined : formatCount(likes),
    replies: replies === undefined ? undefined : formatCount(replies),
    date: date || undefined,
  };
  return row.likes || row.replies || row.date ? row : undefined;
}

/**
 * "33,700 likes, 1,200 replies, posted March 3", without what is missing (the date too, as in `statsRow`); undefined
 * when nothing shows.
 */
export function statsLabel(post: Pick<Post, 'stats' | 'createdAt'>, now: number): string | undefined {
  const likes = amount(post.stats.likes);
  const replies = amount(post.stats.replies);
  const date = statsShowDate(post.createdAt, now) ? spokenShortDate(post.createdAt, now) : '';
  const label = t('a11y.post.stats', {
    likes: likes === undefined ? GAP : tp('a11y.post.likes', likes),
    replies: replies === undefined ? GAP : tp('a11y.post.replies', replies),
    date: orGap(date),
  });
  // Each clause goes whole: "posted {date}" has no meaning without its date. Counts are written "33,700", with no
  // space after the comma, so they never split; a date's ", 2024" is joined back as it was.
  const kept = label.split(', ').filter((clause) => !clause.includes(GAP));
  const text = kept.join(', ');
  return text ? text : undefined;
}

// --- Media (6.9, 6.12, 6.13) ------------------------------------------------------------------------------

/** The type badge of the hero, a tile or a list thumbnail: a video's play glyph and duration, or "GIF". */
export type TypeBadge = { kind: 'video'; duration?: string } | { kind: 'gif'; text: string };

/** The badge for an item; photos have none. */
export function typeBadge(media: Media): TypeBadge | undefined {
  if (media.type === 'video') return { kind: 'video', duration: formatDuration(media.durationMs) || undefined };
  if (media.type === 'gif') return { kind: 'gif', text: t('post.badge.gif') };
  return undefined;
}

/** The hero's label: "Video, 1 minute 27 seconds", "GIF" or "Photo", with ", saved" after a save (6.9). */
export function mediaLabel(media: Media, options: { saved?: boolean } = {}): string {
  const label =
    media.type === 'video'
      ? tidy(t('a11y.media.video', { duration: orGap(spokenDuration(media.durationMs)) }))
      : media.type === 'gif'
        ? t('a11y.media.gif')
        : t('a11y.media.photo');
  return options.saved ? `${label}${t('a11y.media.saved')}` : label;
}

/**
 * A tile's or list row's label (6.12): "Video 2 of 4, 31 seconds", "GIF 3 of 4", "Photo 4 of 4"; unavailable items
 * read "Video 2 of 4, unavailable". `position` is 0-based in `post.media`.
 */
export function tileLabel(media: Media, position: number, total: number): string {
  const index = formatInteger(position + 1);
  const count = formatInteger(total);
  const duration = media.type === 'video' && media.available ? spokenDuration(media.durationMs) : '';
  const label =
    media.type === 'video'
      ? tidy(t('a11y.tile.video', { index, total: count, duration: orGap(duration) }))
      : media.type === 'gif'
        ? t('a11y.tile.gif', { index, total: count })
        : t('a11y.tile.photo', { index, total: count });
  return media.available ? label : `${label}${t('a11y.tile.unavailable')}`;
}

/**
 * A tile's or list row's value during and after a transfer (6.12): "62 percent", "Saved", or the waiting and failed
 * states of the Transfers sheet (6.16). Undefined outside a transfer.
 */
export function tileValue(transfer: ItemTransfer | undefined): string | undefined {
  switch (transfer?.status) {
    case 'downloading':
    case 'paused':
      return t('a11y.tile.percent', { percent: String(displayPercent(transfer.progress)) });
    case 'saved':
      return t('a11y.tile.saved');
    case 'queued':
      return t('transfers.status.waiting');
    case 'failed':
      return t('transfers.status.failed');
    default:
      return undefined;
  }
}

/**
 * A tile's or list row's label on the web, where its value has nowhere else to go (12.1 rule 10): React Native Web
 * drops `accessibilityValue`, and a checkbox has no value there. So the label carries it, "Video 2 of 4, 31 seconds,
 * 62 percent", as a Transfers row's does (`a11y.card.row`).
 */
export function tileLabelWithValue(label: string, value: string | undefined): string {
  return value ? t('a11y.card.row', { label, status: value }) : label;
}

/** A list row's title (6.13): "Video 1 · 1:27", "GIF 2", "Photo 3". `position` is 0-based. */
export function listLabel(media: Media, position: number): string {
  const index = formatInteger(position + 1);
  if (media.type === 'video') return tidy(t('post.list.video', { index, duration: orGap(formatDuration(media.durationMs)) }));
  return media.type === 'gif' ? t('post.list.gif', { index }) : t('post.list.photo', { index });
}

/**
 * A list row's detail line (6.13): "1080p · ~24 MB" for the variant that will be saved (the best one unless
 * `variant` says otherwise), "~3 MB" for a GIF. Undefined when there is nothing to say, as for photos.
 */
export function listDetail(media: Media, variant?: VideoVariant): string | undefined {
  if (media.type === 'photo') return undefined;
  const chosen = media.type === 'video' ? (variant ?? media.variants[0]) : media.variant;
  const size = formatBytes(chosen?.estimatedBytes, { approximate: true });
  const quality = media.type === 'video' ? (chosen?.label ?? '') : '';
  const detail = tidy(t('post.list.detail', { quality: orGap(quality), size: orGap(size) }));
  return detail ? detail : undefined;
}
