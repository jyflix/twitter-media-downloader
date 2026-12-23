/**
 * Media parsing: MP4 variants, quality labels, size estimates and pbs.twimg.com URL helpers.
 *
 * Every video and image URL here is one the app loads on its own, so only X's media servers get through: the app
 * promises to contact no other hosts (README and SECURITY.md).
 */
import type { GifMedia, Media, PhotoMedia, VideoMedia, VideoVariant } from './types';

/** X's media servers: the only hosts videos, photos and thumbnails are loaded from. */
export const MEDIA_HOSTS: readonly string[] = ['video.twimg.com', 'pbs.twimg.com'];
/** Avatars come from pbs.twimg.com only. X's default avatar is on abs.twimg.com: it's dropped and the UI draws its own. */
export const AVATAR_HOSTS: readonly string[] = ['pbs.twimg.com'];

/**
 * True when `url` is https on one of `hosts`. The host is everything between "https://" and the first "/", so a port,
 * user info ("pbs.twimg.com@evil.example") or a lookalike ("pbs.twimg.com.evil.example") never matches.
 */
export function isOnHosts(url: unknown, hosts: readonly string[]): url is string {
  if (typeof url !== 'string') return false;
  const host = /^https:\/\/([^/]*)\//i.exec(url)?.[1]?.toLowerCase();
  return host !== undefined && hosts.includes(host);
}

/** Scheme and host of a URL we refused, for error details ("https://abs.twimg.com"). */
function originOf(url: string): string {
  return /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i.exec(url)?.[0] ?? (url.slice(0, 40) || 'an empty URL');
}

export interface RawVariant {
  bitrate?: number;
  content_type?: string;
  url?: string;
}

export interface RawMediaDetail {
  id_str?: string;
  media_key?: string;
  type?: string;
  url?: string;
  expanded_url?: string;
  display_url?: string;
  media_url_https?: string;
  indices?: number[];
  original_info?: { width?: number; height?: number };
  ext_media_availability?: { status?: string; reason?: string };
  video_info?: {
    aspect_ratio?: number[];
    duration_millis?: number;
    variants?: RawVariant[];
  };
}

const DIMENSIONS = /\/(\d{2,5})x(\d{2,5})\//;

/** Reads "1280x720" from X's variant URL path (…/vid/avc1/1280x720/… or …/vid/1280x720/…). */
export function variantDimensions(url: string): { width: number; height: number } | undefined {
  const match = DIMENSIONS.exec(url.split('?')[0] ?? url);
  if (!match) return undefined;
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!width || !height) return undefined;
  return { width, height };
}

/** Bytes ≈ bitrate × seconds / 8 (the same estimate yt-dlp reports as filesize_approx). */
export function estimateBytes(bitrate: number, durationMs?: number): number | undefined {
  if (!bitrate || !durationMs || bitrate <= 0 || durationMs <= 0) return undefined;
  return Math.round((bitrate * durationMs) / 1000 / 8);
}

/** An MP4 variant, wherever it is (an empty URL isn't one). */
function isAnyMp4(variant: RawVariant): variant is RawVariant & { url: string } {
  if (typeof variant.url !== 'string' || !variant.url) return false;
  const type = (variant.content_type ?? '').toLowerCase();
  if (type) return type === 'video/mp4';
  return /\.mp4(?:$|\?)/i.test(variant.url);
}

/** An MP4 variant the app may download: https on X's media servers. */
function isMp4(variant: RawVariant): variant is RawVariant & { url: string } {
  return isAnyMp4(variant) && isOnHosts(variant.url, MEDIA_HOSTS);
}

function isHls(variant: RawVariant): variant is RawVariant & { url: string } {
  if (typeof variant.url !== 'string') return false;
  const type = (variant.content_type ?? '').toLowerCase();
  return type === 'application/x-mpegurl' || /\.m3u8(?:$|\?)/i.test(variant.url);
}

const RANK_LABELS = ['High', 'Medium', 'Low'];

/**
 * Builds the quality list for a video: MP4s only, one entry per resolution (highest bitrate wins),
 * sorted best first. Labels are "1080p"-style when X encodes the size in the URL, else High/Medium/Low.
 */
export function buildVariants(raw: RawVariant[] | undefined, durationMs?: number): VideoVariant[] {
  const mp4 = (raw ?? []).filter(isMp4);
  const byKey = new Map<string, VideoVariant>();
  for (const variant of mp4) {
    const size = variantDimensions(variant.url);
    const bitrate = typeof variant.bitrate === 'number' && Number.isFinite(variant.bitrate) ? Math.max(0, variant.bitrate) : 0;
    const shortSide = size ? Math.min(size.width, size.height) : undefined;
    const key = shortSide ? `p${shortSide}` : `u${variant.url}`;
    const candidate: VideoVariant = {
      url: variant.url,
      bitrate,
      width: size?.width,
      height: size?.height,
      shortSide,
      label: shortSide ? `${shortSide}p` : '',
      estimatedBytes: estimateBytes(bitrate, durationMs),
    };
    const existing = byKey.get(key);
    if (!existing || candidate.bitrate > existing.bitrate) byKey.set(key, candidate);
  }
  const sorted = [...byKey.values()].sort((a, b) => (b.shortSide ?? 0) - (a.shortSide ?? 0) || b.bitrate - a.bitrate);
  const unlabeled = sorted.filter((variant) => !variant.label);
  unlabeled.forEach((variant, i) => {
    if (unlabeled.length === 1) variant.label = 'Original';
    else if (i === 0) variant.label = RANK_LABELS[0] as string;
    else if (i === unlabeled.length - 1) variant.label = RANK_LABELS[2] as string;
    else variant.label = RANK_LABELS[1] as string;
  });
  return sorted;
}

/** Returns the extension of a pbs.twimg.com image, defaulting to jpg. */
export function imageFormat(url: string): 'jpg' | 'png' | 'webp' {
  const query = /[?&]format=(jpg|jpeg|png|webp)/i.exec(url);
  const fromQuery = query?.[1]?.toLowerCase();
  const path = url.split('?')[0] ?? url;
  const fromPath = /\.(jpg|jpeg|png|webp)$/i.exec(path)?.[1]?.toLowerCase();
  const format = fromQuery ?? fromPath ?? 'jpg';
  if (format === 'png') return 'png';
  if (format === 'webp') return 'webp';
  return 'jpg';
}

const SIZEABLE = /^https:\/\/pbs\.twimg\.com\/(?:media|ext_tw_video_thumb|amplify_video_thumb|tweet_video_thumb|card_img)\//i;

/**
 * Rewrites a pbs.twimg.com image URL to a named size: small (~680px), medium (~1200px),
 * large (~2048px) or orig. Unknown hosts are returned unchanged.
 */
export function sizedImageUrl(url: string, name: 'small' | 'medium' | 'large' | 'orig' | 'thumb'): string {
  if (!SIZEABLE.test(url)) return url;
  const format = imageFormat(url);
  const base = (url.split('?')[0] ?? url).replace(/\.(jpg|jpeg|png|webp)$/i, '');
  return `${base}?format=${format}&name=${name}`;
}

/**
 * Profile image at a larger size: "_normal" (48px) → "_200x200" or "_400x400". Undefined unless it's on pbs.twimg.com
 * (users without a picture have X's default avatar on abs.twimg.com), so the UI shows its own placeholder instead.
 */
export function avatarUrl(url: string | undefined, size: '200x200' | '400x400'): string | undefined {
  if (!isOnHosts(url, AVATAR_HOSTS)) return undefined;
  return url.replace(/_(normal|bigger|mini|200x200|400x400)(\.[a-z]+)?$/i, (_, __, ext: string | undefined) => `_${size}${ext ?? ''}`);
}

const MEDIA_ID_PATTERNS: RegExp[] = [
  /\/(?:ext_tw_video_thumb|amplify_video_thumb|ext_tw_video|amplify_video)\/(\d+)\//,
  /\/(?:tweet_video_thumb|tweet_video)\/([A-Za-z0-9_-]+)\./,
  /\/media\/([A-Za-z0-9_-]+)/,
];

/**
 * The answers have no media ids, or each source its own, so derive a stable one from the CDN path. It has to come out
 * the same from every source: a download that starts over finds its file by it (src/core/downloads.ts).
 */
export function mediaIdOf(detail: RawMediaDetail, fallback: string): string {
  if (detail.id_str && /^\d+$/.test(detail.id_str)) return detail.id_str;
  const candidates = [detail.media_url_https, ...variantsOf(detail).map((v) => v.url)];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue;
    for (const pattern of MEDIA_ID_PATTERNS) {
      const match = pattern.exec(candidate);
      if (match?.[1]) return match[1];
    }
  }
  return fallback;
}

function positive(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

/** The variant objects of a video (anything else X might put in the list is ignored). */
function variantsOf(detail: RawMediaDetail): RawVariant[] {
  const listed: unknown = detail.video_info?.variants;
  return Array.isArray(listed) ? listed.filter((variant): variant is RawVariant => typeof variant === 'object' && variant !== null) : [];
}

export type MediaParseResult =
  | { media: Media }
  | { skipped: 'stream_only' | 'unknown_type' | 'no_url' }
  /** It has media, but not on X's media servers (`origin` is where it is, for error details). */
  | { skipped: 'foreign_host'; origin: string };

/**
 * Converts one raw media item. `index` is 1-based. URLs off X's media servers are never used: a thumbnail elsewhere is
 * left empty (the item stays downloadable), and an item with nothing to download from them is skipped.
 */
export function parseMediaDetail(detail: RawMediaDetail, postId: string, index: number): MediaParseResult {
  const type = detail.type;
  const rawImage = typeof detail.media_url_https === 'string' ? detail.media_url_https : '';
  const thumbSource = isOnHosts(rawImage, MEDIA_HOSTS) ? rawImage : '';
  const width = positive(detail.original_info?.width);
  const height = positive(detail.original_info?.height);
  const ratioFromInfo = width && height ? width / height : undefined;
  const ratioPair = detail.video_info?.aspect_ratio;
  const ratioFromVideo =
    Array.isArray(ratioPair) && positive(ratioPair[0]) && positive(ratioPair[1])
      ? (ratioPair[0] as number) / (ratioPair[1] as number)
      : undefined;
  const status = (detail.ext_media_availability?.status ?? 'Available').toLowerCase();
  const available = status !== 'unavailable';
  const base = {
    key: `${postId}:${index}`,
    index,
    mediaId: mediaIdOf(detail, `${postId}-${index}`),
    width,
    height,
    aspectRatio: ratioFromInfo ?? ratioFromVideo ?? 16 / 9,
    thumbnail: {
      small: sizedImageUrl(thumbSource, 'small'),
      medium: sizedImageUrl(thumbSource, 'medium'),
      large: sizedImageUrl(thumbSource, 'large'),
    },
    available,
    unavailableReason: available ? undefined : (detail.ext_media_availability?.reason ?? 'Unavailable'),
  };

  if (type === 'photo') {
    if (!thumbSource) return rawImage ? { skipped: 'foreign_host', origin: originOf(rawImage) } : { skipped: 'no_url' };
    const photo: PhotoMedia = { ...base, type: 'photo', url: sizedImageUrl(thumbSource, 'orig'), format: imageFormat(thumbSource) };
    return { media: photo };
  }

  if (type === 'video' || type === 'animated_gif') {
    const durationMs = positive(detail.video_info?.duration_millis);
    const rawVariants = variantsOf(detail);
    const variants = buildVariants(rawVariants, durationMs);
    if (variants.length === 0) {
      const elsewhere = rawVariants.find(isAnyMp4);
      if (elsewhere) return { skipped: 'foreign_host', origin: originOf(elsewhere.url) };
      // A stream (HLS) is only noted, never handed on, so its host doesn't matter here.
      return { skipped: rawVariants.some(isHls) ? 'stream_only' : 'no_url' };
    }
    if (type === 'animated_gif') {
      const best = variants[0] as VideoVariant;
      const gif: GifMedia = {
        ...base,
        type: 'gif',
        variant: {
          ...best,
          width: best.width ?? width,
          height: best.height ?? height,
          shortSide: best.shortSide ?? (width && height ? Math.min(width, height) : undefined),
          label: 'GIF',
        },
      };
      return { media: gif };
    }
    const hls = rawVariants.find((variant) => isHls(variant) && isOnHosts(variant.url, MEDIA_HOSTS));
    const video: VideoMedia = { ...base, type: 'video', durationMs, variants, hlsUrl: hls?.url };
    return { media: video };
  }

  return { skipped: 'unknown_type' };
}
