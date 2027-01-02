/**
 * File names for saved media, "{handle}_{postId}[_{n}].{ext}": readable in Files and Gallery, one per media item, and
 * safe on every file system.
 */
import type { Media, Post } from './types';

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .normalize('NFKD')
    // The accents that NFKD has split off their letters.
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.]+|[_.]+$/g, '');
  return cleaned.slice(0, 120) || 'x-video';
}

/** Named after the post the media belongs to, which can be the quoted one. */
export function mediaFileName(post: Pick<Post, 'id' | 'author' | 'media' | 'mediaSource'>, media: Media): string {
  const author = post.mediaSource?.author ?? post.author;
  const id = post.mediaSource?.id ?? post.id;
  const suffix = post.media.length > 1 ? `_${media.index}` : '';
  return `${sanitizeFileName(`${author.handle}_${id}${suffix}`)}.${media.type === 'photo' ? media.format : 'mp4'}`;
}
