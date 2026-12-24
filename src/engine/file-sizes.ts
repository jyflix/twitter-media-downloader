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

/** `post` with `bytes` as the size of the file at `url`. */
function withSize(post: Post, url: string, bytes: number): Post {
  const sized = (variant: VideoVariant) => (variant.url === url ? { ...variant, bytes } : variant);
  const media = post.media.map((item): Media => {
    if (item.type === 'photo') return item;
    return item.type === 'gif' ? { ...item, variant: sized(item.variant) } : { ...item, variants: item.variants.map(sized) };
  });
  return { ...post, media };
}

/**
 * `post` with the size of each video and GIF it doesn't have yet, or the same `post` when nothing was learned. Never
 * fails: a size nobody tells stays unknown. `learned` gets the post with all sizes so far each time one comes, so that a
 * slow answer doesn't hold back the others.
 */
export async function measureFiles(options: HttpOptions, post: Post, signal?: AbortSignal, learned?: (post: Post) => void): Promise<Post> {
  let sized = post;
  const measure = async ({ url, bytes: known }: VideoVariant) => {
    const bytes = known ?? (await fileSize(options, url, signal));
    if (bytes === known || bytes === undefined) return;
    sized = withSize(sized, url, bytes);
    learned?.(sized);
  };
  const files = post.media.flatMap((item) =>
    item.type === 'photo' || !item.available ? [] : item.type === 'gif' ? [item.variant] : item.variants,
  );
  await Promise.all(files.map(measure));
  return sized;
}
