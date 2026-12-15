/**
 * File names for saved media: "{handle}_{postId}[_{n}].{ext}" ("{channel}_{post}[_{n}].{ext}" for Telegram).
 * Readable in Files/Gallery, unique per media item, and safe on every filesystem we write to.
 */
import { telegramIdParts } from './telegram';
import type { Media, Post } from './types';

export function fileExtension(media: Media): 'mp4' | 'jpg' | 'png' | 'webp' {
  if (media.type === 'photo') return media.format;
  return 'mp4';
}

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.]+|[_.]+$/g, '');
  return cleaned.slice(0, 120) || 'x-video';
}

export function mediaFileName(post: Pick<Post, 'id' | 'author' | 'media' | 'mediaSource'>, media: Media): string {
  const author = post.mediaSource?.author ?? post.author;
  const source = post.mediaSource?.id ?? post.id;
  // A Telegram post's file is named for its channel and post: "telegram_300.mp4".
  const id = telegramIdParts(source)?.message ?? source;
  const suffix = post.media.length > 1 ? `_${media.index}` : '';
  return `${sanitizeFileName(`${author.handle}_${id}${suffix}`)}.${fileExtension(media)}`;
}
