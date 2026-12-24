/** Jobs, batches and posts for the tests of the transfers and downloads features: plain data, no store. */
import type { Batch, DownloadJob } from '@/core/downloads';
import type { GifMedia, Media, PhotoMedia, Post, VideoMedia, VideoVariant } from '@/engine/types';

const THUMBNAIL = { small: '', medium: '', large: '' };

export function variant(label: string, shortSide: number, estimatedBytes?: number): VideoVariant {
  return {
    url: `https://video.twimg.com/v/${label}.mp4`,
    bitrate: shortSide * 2000,
    width: Math.round((shortSide * 16) / 9),
    height: shortSide,
    shortSide,
    label,
    estimatedBytes,
  };
}

export function video(index: number, variants: VideoVariant[] = [variant('1080p', 1080), variant('720p', 720)]): VideoMedia {
  return {
    type: 'video',
    key: `100:${index}`,
    index,
    mediaId: `video-${index}`,
    aspectRatio: 16 / 9,
    thumbnail: THUMBNAIL,
    available: true,
    durationMs: 87_000,
    variants,
  };
}

export function gif(index: number): GifMedia {
  return {
    type: 'gif',
    key: `100:${index}`,
    index,
    mediaId: `gif-${index}`,
    aspectRatio: 1,
    thumbnail: THUMBNAIL,
    available: true,
    variant: { url: `https://video.twimg.com/gif-${index}.mp4`, bitrate: 0, label: 'GIF' },
  };
}

export function photo(index: number): PhotoMedia {
  return {
    type: 'photo',
    key: `100:${index}`,
    index,
    mediaId: `photo-${index}`,
    aspectRatio: 4 / 3,
    thumbnail: THUMBNAIL,
    available: true,
    url: `https://pbs.twimg.com/media/photo-${index}.jpg`,
    format: 'jpg',
  };
}

export function post(media: Media[], handle = 'nasa'): Post {
  return {
    id: '100',
    url: `https://x.com/${handle}/status/100`,
    author: { name: 'NASA', handle, avatarShape: 'circle', profileUrl: `https://x.com/${handle}` },
    text: 'Liftoff',
    segments: [{ kind: 'text', text: 'Liftoff' }],
    sensitive: false,
    stats: {},
    media,
  };
}

/** A job for `media`, queued, at the media's best quality. */
export function job(media: Media, fields: Partial<DownloadJob> = {}): DownloadJob {
  return {
    id: `job-${media.index}`,
    batchId: 'batch-1',
    postId: '100',
    media,
    variant: media.type === 'video' ? media.variants[0] : media.type === 'gif' ? media.variant : undefined,
    url: media.type === 'photo' ? media.url : media.type === 'gif' ? media.variant.url : (media.variants[0]?.url ?? ''),
    fileName: `file-${media.index}`,
    status: 'queued',
    stage: 'download',
    bytesWritten: 0,
    keptBytes: 0,
    savedToPhotos: false,
    attempts: 0,
    createdAt: 0,
    ...fields,
  };
}

export function batch(jobs: readonly DownloadJob[], handle = 'nasa'): Batch {
  return {
    id: jobs[0]?.batchId ?? 'batch-1',
    post: post(
      jobs.map((item) => item.media),
      handle,
    ),
    jobIds: jobs.map((item) => item.id),
    origin: 'share',
    createdAt: 0,
  };
}
