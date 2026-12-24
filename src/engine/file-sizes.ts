/**
 * How big a post's files are. X names a bitrate for each quality, but it's a ceiling: bitrate × duration comes out 2 to
 * 12 times bigger than the file. So X's file server is asked for the size of each file, without its contents.
 */
import { type HttpOptions, request } from './http';
import type { Media, Post, VideoVariant } from './types';

/** How long the file server may take over one size. */
const SIZE_TIMEOUT_MS = 8_000;

/** The size of the file at `url`; undefined when the server doesn't say, or can't be reached. */
async function fileSize(options: HttpOptions, url: string, signal: AbortSignal | undefined): Promise<number | undefined> {
  try {
    const { response } = await request({ ...options, timeoutMs: SIZE_TIMEOUT_MS }, url, { method: 'HEAD' }, signal);
    const bytes = Number.parseInt(response.headers.get('content-length') ?? '', 10);
    return response.ok && bytes > 0 ? bytes : undefined;
  } catch {
    return undefined;
  }
}

/**
 * `post` with the size of each video and GIF it doesn't have yet, or the same `post` when nothing was learned. Never
 * fails: a size nobody tells stays unknown.
 */
export async function measureFiles(options: HttpOptions, post: Post, signal?: AbortSignal): Promise<Post> {
  let learned = false;
  const measured = async (variant: VideoVariant): Promise<VideoVariant> => {
    const bytes = variant.bytes ?? (await fileSize(options, variant.url, signal));
    if (bytes === variant.bytes) return variant;
    learned = true;
    return { ...variant, bytes };
  };
  const media = await Promise.all(
    post.media.map(async (item): Promise<Media> => {
      if (item.type === 'photo' || !item.available) return item;
      if (item.type === 'gif') return { ...item, variant: await measured(item.variant) };
      return { ...item, variants: await Promise.all(item.variants.map(measured)) };
    }),
  );
  return learned ? { ...post, media } : post;
}
