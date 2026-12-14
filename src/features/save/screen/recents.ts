/**
 * The recents on the Save canvas (docs/DESIGN.md 6.25 compact rows, 7.1, 12.1): the newest items of the Library, each
 * as a 64 pt row with a 48 pt thumbnail, "NASA · 2h", and the meta line, read as one element in the Library row's
 * words ("Video, 1 minute 27 seconds, by NASA, 2 hours ago. Liftoff!… 24 megabytes, saved to Photos.").
 *
 * The post's own words (the name and the snippet) go in after the tidying, in one pass, so it never changes them.
 */
import { copyFor, type Side } from '@/copy';
import type { LibraryItem } from '@/core/library';
import { MEDIA_HOSTS } from '@/engine/media';
import { formatBytes, formatInteger, formatRelativeTime, spokenBytes, spokenDuration, spokenRelativeTime } from '@/engine/format';
import { imageUri } from '@/features/post/media';

/** The card shows at most 5 rows, then "See all in Library" (6.25). */
export const RECENTS_MAX = 5;
/** The snippet a row's label reads, at most (the row itself shows none). */
export const SNIPPET_MAX = 80;

/** One compact row, ready to draw. */
export interface RecentRow {
  readonly id: string;
  /** The author's name (line 1). */
  readonly name: string;
  /** " · 2h" after the name (line 1). */
  readonly time: string;
  /** "Video · 1080p · 24 MB", "GIF · 3.1 MB", "Photo · 1.2 MB · 2 of 4" (line 2). */
  readonly meta: string;
  /** The 48 pt thumbnail, from X's media servers (or the web preview's own images); undefined draws the icon. */
  readonly thumbnail?: string;
  readonly type: LibraryItem['type'];
  /** The file was removed: the thumbnail is veiled, and the Player offers Download again (6.26). */
  readonly removed: boolean;
  readonly accessibilityLabel: string;
  readonly accessibilityHint: string;
}

/** Stands for a missing value until `tidy` removes it with its separator. */
const GAP = '\uE000';
/** Stand for the post's own words until `place` puts them in. */
const NAME = '\uE001';
const SNIPPET = '\uE002';
const OWN_WORDS = /[\uE001\uE002]/g;

const orGap = (value: string | undefined) => (value ? value : GAP);

/** Removes each gap with the separator before it (or after it, at the start), and a period left doubled by them. */
function tidy(text: string): string {
  return text
    .replace(/(?:, | · | )\uE000/g, '')
    .replace(/\uE000(?:, | · | )?/g, '')
    .replace(/\.(?:\s*\.)+/g, '.')
    .trim();
}

function place(text: string, words: { name: string; snippet: string }): string {
  return text.replace(OWN_WORDS, (mark) => (mark === NAME ? words.name : words.snippet));
}

/** The post text cut at a word near `max` characters, with an ellipsis; empty when there is none. */
export function snippet(text: string, max: number = SNIPPET_MAX): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?…-]+$/, '')}…`;
}

/** The meta line (6.25 line 3, line 2 of a compact row). */
export function metaLine(item: LibraryItem, side: Side): string {
  const { t } = copyFor(side);
  const size = orGap(formatBytes(item.bytes) || undefined);
  const kind =
    item.type === 'video'
      ? t('library.row.meta.video', { quality: orGap(item.quality), size })
      : item.type === 'gif'
        ? t('library.row.meta.gif', { size })
        : t('library.row.meta.photo', { size });
  const position =
    item.mediaCount > 1
      ? t('library.row.meta.position', { index: formatInteger(item.mediaIndex), total: formatInteger(item.mediaCount) })
      : '';
  return tidy(kind) + position;
}

/** The row's label (`a11y.library.row`, 12.1). */
export function rowLabel(item: LibraryItem, now: number, side: Side): string {
  const { t } = copyFor(side);
  const duration = spokenDuration(item.durationMs);
  const media =
    item.type === 'video'
      ? tidy(t('a11y.media.video', { duration: orGap(duration) }))
      : item.type === 'gif'
        ? t('a11y.media.gif')
        : t('a11y.media.photo');
  const said = snippet(item.text);
  const label = t('a11y.library.row', {
    media,
    name: NAME,
    time: orGap(spokenRelativeTime(item.savedAt, now)),
    snippet: said ? SNIPPET : GAP,
    size: orGap(spokenBytes(item.bytes)),
    inPhotos: item.savedToPhotos ? t('a11y.library.inPhotos') : '',
  });
  const name = item.author.name.trim() || item.author.handle;
  const tidied = tidy(label);
  // Without a size the sentence ends with the snippet, which may already end with its own punctuation.
  const sentence = /[.!?…]$/.test(said) ? tidied.replace(`${SNIPPET}.`, SNIPPET) : tidied;
  return place(sentence, { name, snippet: said });
}

/** The newest `RECENTS_MAX` items as rows; `local` are the web preview's own images. */
export function recentRows(items: readonly LibraryItem[], now: number, side: Side, local: readonly string[] = []): RecentRow[] {
  const { t } = copyFor(side);
  return items.slice(0, RECENTS_MAX).map((item) => {
    const time = formatRelativeTime(item.savedAt, now);
    const removed = item.fileUri === undefined;
    return {
      id: item.id,
      name: item.author.name.trim() || item.author.handle,
      time: time ? t('library.row.time', { time }) : '',
      meta: metaLine(item, side),
      thumbnail: imageUri(item.thumbnailUrl, MEDIA_HOSTS, local),
      type: item.type,
      removed,
      accessibilityLabel: rowLabel(item, now, side),
      // A tap opens the Player, which offers Download again for a removed file (6.26).
      accessibilityHint: t('a11y.library.rowHint'),
    };
  });
}
