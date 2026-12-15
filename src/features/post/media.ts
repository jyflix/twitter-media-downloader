/**
 * Which media of a post can be picked, where each image comes from, and the per-item transfer state the tiles and
 * list rows draw (docs/DESIGN.md 6.9, 6.12, 6.13, 9.8). Pure, so the rules are unit-tested.
 */
import { AVATAR_HOSTS, isOnHosts, MEDIA_HOSTS } from '@/engine/media';
import { isTelegramMediaUrl } from '@/engine/telegram';
import type { Author, Media, Post } from '@/engine/types';

// --- Selection (6.12) -------------------------------------------------------------------------------

/** Whether an item can be picked: X withholds unavailable ones, which are never selectable. */
export function isSelectable(media: Media): boolean {
  return media.available;
}

/** The 0-based positions in `post.media` that can be picked. */
export function selectablePositions(post: Pick<Post, 'media'>): number[] {
  return post.media.flatMap((media, position) => (isSelectable(media) ? [position] : []));
}

/**
 * Whether a tile or list row toggles: only in a grid or list of two or more items (6.10), for an item X still
 * serves, and only while the card is in its selecting state (`ready`, before a save).
 */
export function canToggle(post: Pick<Post, 'media'>, position: number, selecting: boolean): boolean {
  const media = post.media[position];
  return selecting && post.media.length >= 2 && media !== undefined && isSelectable(media);
}

// --- Transfers (6.12) ---------------------------------------------------------------------------------

/**
 * One item's part in a running or finished save, as the tile and list row draw it. `progress` is 0–1. The screen maps
 * its download jobs onto these; an item without one shows its selection instead.
 */
export type ItemTransfer =
  | { readonly status: 'queued' }
  | { readonly status: 'downloading'; readonly progress: number }
  | { readonly status: 'paused'; readonly progress: number }
  | { readonly status: 'saved' }
  | { readonly status: 'failed' };

// --- Images (6.9, 9.8) --------------------------------------------------------------------------------

/**
 * The image to request for `url`, or undefined for none. Images load only from X's media servers (https on
 * `hosts`) and Telegram's (`cdnN.telesco.pe`, `cdnN.cdn-telegram.org`), plus `local`: the web preview's own
 * placeholder images, which its mock engine puts in their place. An empty or foreign URL gives undefined, so
 * expo-image is never handed an empty source.
 */
export function imageUri(url: string | undefined, hosts: readonly string[], local: readonly string[] = []): string | undefined {
  if (isOnHosts(url, hosts) || isTelegramMediaUrl(url)) return url;
  return url && local.includes(url) ? url : undefined;
}

/** The first usable image of `urls`, in order. */
function firstImage(urls: readonly (string | undefined)[], hosts: readonly string[], local: readonly string[]): string | undefined {
  for (const url of urls) {
    const uri = imageUri(url, hosts, local);
    if (uri) return uri;
  }
  return undefined;
}

/** An image and the low-resolution placeholder shown while it loads. Either can be missing. */
export type ImagePair = { source?: string; placeholder?: string };

function pair(source: string | undefined, placeholder: string | undefined): ImagePair {
  // With only the small image left, it is the image itself: a placeholder with no source never resolves.
  if (!source) return { source: placeholder };
  return { source, placeholder: placeholder === source ? undefined : placeholder };
}

/** The hero's images (6.9): `thumbnail.large`, falling back to medium, over `thumbnail.small`. */
export function heroImages(media: Media, local: readonly string[] = []): ImagePair {
  const { small, medium, large } = media.thumbnail;
  return pair(firstImage([large, medium], MEDIA_HOSTS, local), imageUri(small, MEDIA_HOSTS, local));
}

/** A grid tile's images: `thumbnail.medium` (then large) over `thumbnail.small` (9.8). */
export function tileImages(media: Media, local: readonly string[] = []): ImagePair {
  const { small, medium, large } = media.thumbnail;
  return pair(firstImage([medium, large], MEDIA_HOSTS, local), imageUri(small, MEDIA_HOSTS, local));
}

/** The 56 pt list thumbnail: the smallest image there is. */
export function thumbImage(media: Pick<Media, 'thumbnail'>, local: readonly string[] = []): string | undefined {
  const { small, medium, large } = media.thumbnail;
  return firstImage([small, medium, large], MEDIA_HOSTS, local);
}

/** The 40 pt avatar: `avatarUrl`, which the engine only fills from `pbs.twimg.com`, or Telegram's servers (6.7). */
export function avatarImage(author: Pick<Author, 'avatarUrl'>, local: readonly string[] = []): string | undefined {
  return imageUri(author.avatarUrl, AVATAR_HOSTS, local);
}
