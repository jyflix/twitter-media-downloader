/** Posts, media and states shared by the Save logic tests. */
import { EngineError, type EngineErrorCode, type EngineErrorOptions } from '@/engine/errors';
import type { GifMedia, Media, PhotoMedia, Post, VideoMedia, VideoVariant } from '@/engine/types';

import type { SaveState } from '../machine';

export const MB = 1_000_000;
export const POST_ID = '1867000000000004512';
export const LINK = `https://x.com/nasa/status/${POST_ID}`;
export const VIDEO_2_LINK = `x.com/nasa/status/${POST_ID}/video/2`;
export const SHORT_LINK = 'https://t.co/abc123';

/** The 6.14 reference video: 1080p ~24 MB, 720p ~12 MB, 480p (Data saver) ~6 MB, 320p ~3 MB. */
export function variants(scale = 1): VideoVariant[] {
  return [
    {
      url: `https://video.twimg.com/1080-${scale}.mp4`,
      bitrate: 2_200_000,
      shortSide: 1080,
      label: '1080p',
      estimatedBytes: 24 * MB * scale,
    },
    { url: `https://video.twimg.com/720-${scale}.mp4`, bitrate: 1_100_000, shortSide: 720, label: '720p', estimatedBytes: 12 * MB * scale },
    { url: `https://video.twimg.com/480-${scale}.mp4`, bitrate: 550_000, shortSide: 480, label: '480p', estimatedBytes: 6 * MB * scale },
    { url: `https://video.twimg.com/320-${scale}.mp4`, bitrate: 280_000, shortSide: 320, label: '320p', estimatedBytes: 3 * MB * scale },
  ];
}

const base = (index: number) => ({
  key: `${POST_ID}:${index}`,
  index,
  mediaId: `m${index}`,
  aspectRatio: 16 / 9,
  thumbnail: { small: '', medium: '', large: '' },
  available: true,
});

export function video(index = 1, options: { scale?: number; available?: boolean; variants?: VideoVariant[] } = {}): VideoMedia {
  return {
    ...base(index),
    type: 'video',
    durationMs: 87_000,
    variants: options.variants ?? variants(options.scale ?? index),
    available: options.available ?? true,
  };
}

export function gif(index = 1): GifMedia {
  // X's GIF variants carry bitrate 0, so there is no estimate (9.4).
  return { ...base(index), type: 'gif', variant: { url: `https://video.twimg.com/gif-${index}.mp4`, bitrate: 0, label: 'GIF' } };
}

export function photo(index = 1): PhotoMedia {
  return { ...base(index), type: 'photo', url: `https://pbs.twimg.com/media/p${index}.jpg`, format: 'jpg' };
}

export function makePost(media: Media[], options: { quoted?: boolean } = {}): Post {
  const author = { name: 'NASA', handle: 'nasa', avatarShape: 'circle' as const, profileUrl: 'https://x.com/nasa' };
  return {
    id: POST_ID,
    url: LINK,
    author,
    text: 'Liftoff!',
    segments: [{ kind: 'text', text: 'Liftoff!' }],
    sensitive: false,
    stats: {},
    media,
    ...(options.quoted
      ? {
          mediaSource: {
            id: '42',
            url: 'https://x.com/esa/status/42',
            author: { ...author, name: 'ESA', handle: 'esa', profileUrl: 'https://x.com/esa' },
          },
        }
      : {}),
  };
}

export function engineError(code: EngineErrorCode, options: EngineErrorOptions = {}): EngineError {
  return new EngineError(code, 'Never shown', options);
}

const BEST = { all: 'best' as const, overrides: {} };

/** `ready` for `post` with everything available selected. */
export function readyState(post: Post, extra: Partial<Extract<SaveState, { tag: 'ready' }>> = {}): Extract<SaveState, { tag: 'ready' }> {
  return {
    tag: 'ready',
    post,
    via: 'input',
    input: LINK,
    selected: post.media.flatMap((media, position) => (media.available ? [position] : [])),
    quality: BEST,
    asking: false,
    ...extra,
  };
}

export function activeState(post: Post, extra: Partial<Extract<SaveState, { tag: 'active' }>> = {}): Extract<SaveState, { tag: 'active' }> {
  const { tag: _tag, asking: _asking, batch: _batch, ...context } = readyState(post);
  return { tag: 'active', ...context, phase: 'downloading', batchId: 'b1', since: 1000, auto: false, autoSaveNotice: false, ...extra };
}

export function doneState(post: Post, extra: Partial<Extract<SaveState, { tag: 'done' }>> = {}): Extract<SaveState, { tag: 'done' }> {
  const { tag: _tag, asking: _asking, batch: _batch, ...context } = readyState(post);
  return { tag: 'done', ...context, batchId: 'b1', at: 20_000, line: null, ...extra };
}
