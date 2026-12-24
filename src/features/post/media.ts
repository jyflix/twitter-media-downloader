/** Which media of a post can be picked, and where each image comes from. Pure, so the rules are unit-tested. */
import { AVATAR_HOSTS, isOnHosts, MEDIA_HOSTS } from '@/engine/media';
import type { Author, Media } from '@/engine/types';

/** Whether an item can be picked. X withholds the ones that aren't available. */
export function isSelectable(media: Media): boolean {
  return media.available;
}

/** One item's part in a save. Only src/features/save/screen/canvas.ts names it; the card draws no saves. */
export type ItemTransfer =
  | { readonly status: 'queued' }
  | { readonly status: 'downloading'; readonly progress: number }
  | { readonly status: 'paused'; readonly progress: number }
  | { readonly status: 'saved' }
  | { readonly status: 'failed' };

// --- Images (docs/DESIGN.md 9.8) ---------------------------------------------------------------------

/**
 * `url` if the app may request it, else undefined: https on `hosts` (X's media servers), or one of `local`, the web
 * preview's own images. The engine gives '' for an image X left out, and expo-image must not be handed an empty source.
 */
export function imageUri(url: string | undefined, hosts: readonly string[], local: readonly string[] = []): string | undefined {
  if (isOnHosts(url, hosts)) return url;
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

/** The hero's images: the large thumbnail, else the medium one, over the small one. */
export function heroImages(media: Media, local: readonly string[] = []): ImagePair {
  const { small, medium, large } = media.thumbnail;
  return pair(firstImage([large, medium], MEDIA_HOSTS, local), imageUri(small, MEDIA_HOSTS, local));
}

/** A grid tile's images: the medium thumbnail, else the large one, over the small one. */
export function tileImages(media: Media, local: readonly string[] = []): ImagePair {
  const { small, medium, large } = media.thumbnail;
  return pair(firstImage([medium, large], MEDIA_HOSTS, local), imageUri(small, MEDIA_HOSTS, local));
}

/** The image of a small list thumbnail: the smallest there is. */
export function thumbImage(media: Pick<Media, 'thumbnail'>, local: readonly string[] = []): string | undefined {
  const { small, medium, large } = media.thumbnail;
  return firstImage([small, medium, large], MEDIA_HOSTS, local);
}

export function avatarImage(author: Pick<Author, 'avatarUrl'>, local: readonly string[] = []): string | undefined {
  return imageUri(author.avatarUrl, AVATAR_HOSTS, local);
}
