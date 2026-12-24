/**
 * The words on the post card and what screen readers hear for it (docs/DESIGN.md 6.7 to 6.13, 12.1), from the strings in
 * src/copy and the formatters in src/engine/format.ts.
 *
 * A value that is missing (no date, no duration) takes its separator with it, so nothing reads "Video, " or "@nasa · ".
 * That is why a template is filled with marks first: `tidy` removes the marks of missing values, and `place` puts in the
 * post's own name, handle and text last, so the tidying never changes them.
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

import { isCount, statsShowDate } from './layout';

// --- Templates with missing values and the post's own words -----------------------------------------------

/** Stands for a missing value until `tidy` removes it with its separator. A private-use character, as no text has. */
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

/** A count to show or speak, or undefined when X gave none. */
function amount(value: number | undefined): number | undefined {
  return isCount(value) ? Math.floor(value) : undefined;
}

// --- Header (6.7) ----------------------------------------------------------------------------------

/** ", verified", ", verified organization" or ", government", appended to the name; '' when unverified. */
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
 * The header and the text as one element: "NASA, verified, at nasa, 2 hours ago. {text}". With `replying`, "Replying to"
 * is read between the two, where the card shows it.
 */
export function headerLabel(post: Post, now: number, options: { replying?: boolean } = {}): string {
  const author = post.author;
  const time = spokenRelativeTime(post.createdAt, now);
  const reply = options.replying && post.replyingTo ? replyingLine(post.replyingTo) : '';
  const text = post.text.trim();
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

/** Hebrew, Arabic, Syriac, Thaana and N'Ko, and the presentation forms of the first two. */
const RIGHT_TO_LEFT = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

/** Whether a text runs from right to left, which its first letter decides, as it does for the line it's drawn on. */
export function isRightToLeft(text: string): boolean {
  return RIGHT_TO_LEFT.test(/\p{L}/u.exec(text)?.[0] ?? '');
}

/**
 * The language the header element is read in, from `post.lang`, or undefined when X marks the text as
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

// --- Stats row (6.7) ---------------------------------------------------------------------------------

export type StatsRow = { likes?: string; replies?: string; date?: string };

/**
 * The stats row: likes and replies ("33.7K"), and the date ("Mar 3") unless the header already shows it
 * (`statsShowDate`). Undefined when there is nothing to show.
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

/** The stats row as spoken: "33,700 likes, 1,200 replies, posted March 3", without what the row leaves out. */
export function statsLabel(post: Pick<Post, 'stats' | 'createdAt'>, now: number): string | undefined {
  const likes = amount(post.stats.likes);
  const replies = amount(post.stats.replies);
  const date = statsShowDate(post.createdAt, now) ? spokenShortDate(post.createdAt, now) : '';
  const label = t('a11y.post.stats', {
    likes: likes === undefined ? GAP : tp('a11y.post.likes', likes),
    replies: replies === undefined ? GAP : tp('a11y.post.replies', replies),
    date: orGap(date),
  });
  // Not `tidy`: "posted {date}" has to go whole when there is no date. A count ("33,700") has no space after its comma,
  // so it never splits here, and what does split is joined again as it was.
  const kept = label.split(', ').filter((clause) => !clause.includes(GAP));
  const text = kept.join(', ');
  return text ? text : undefined;
}

// --- Media (6.9, 6.12, 6.13) ------------------------------------------------------------------------------

/** The type badge of the hero, a tile or a list thumbnail: a video's play glyph and duration, or "GIF". */
export type TypeBadge = { kind: 'video'; duration?: string } | { kind: 'gif'; text: string };

/** The badge for an item; photos have none. */
export function typeBadge(media: { readonly type: Media['type']; readonly durationMs?: number }): TypeBadge | undefined {
  if (media.type === 'video') return { kind: 'video', duration: formatDuration(media.durationMs) || undefined };
  if (media.type === 'gif') return { kind: 'gif', text: t('post.badge.gif') };
  return undefined;
}

/** Whether a video's badge on a small thumbnail has room for the play glyph beside its duration. */
export function playFits(duration: string, fontScale: number): boolean {
  return duration.length <= '44:20'.length && fontScale <= 1.1;
}

/** The hero's label: "Video, 1 minute 27 seconds", "GIF" or "Photo". */
export function mediaLabel(media: Media): string {
  if (media.type === 'video') return tidy(t('a11y.media.video', { duration: orGap(spokenDuration(media.durationMs)) }));
  return media.type === 'gif' ? t('a11y.media.gif') : t('a11y.media.photo');
}

/**
 * A tile's or list row's label: "Video 2 of 4, 31 seconds", "GIF 3 of 4", "Photo 4 of 4"; unavailable items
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

/** A list row's title: "Video 1 · 1:27", "GIF 2", "Photo 3". `position` is 0-based. */
export function listLabel(media: Media, position: number): string {
  const index = formatInteger(position + 1);
  if (media.type === 'video') return tidy(t('post.list.video', { index, duration: orGap(formatDuration(media.durationMs)) }));
  return media.type === 'gif' ? t('post.list.gif', { index }) : t('post.list.photo', { index });
}

/**
 * A list row's detail line: "1080p · 24 MB" for the variant that will be saved (the best one unless
 * `variant` says otherwise), "3 MB" for a GIF. Undefined when there is nothing to say, as for photos.
 */
export function listDetail(media: Media, variant?: VideoVariant): string | undefined {
  if (media.type === 'photo') return undefined;
  const chosen = media.type === 'video' ? (variant ?? media.variants[0]) : media.variant;
  const size = formatBytes(chosen?.bytes);
  const quality = media.type === 'video' ? (chosen?.label ?? '') : '';
  const detail = tidy(t('post.list.detail', { quality: orGap(quality), size: orGap(size) }));
  return detail ? detail : undefined;
}
