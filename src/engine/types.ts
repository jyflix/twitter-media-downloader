/**
 * Normalized domain model for X posts and their media.
 *
 * The engine converts X's embed-endpoint response into these types. UI code should only ever
 * depend on this module (never on the raw response shape), so X-side changes stay contained.
 */

export type MediaType = 'video' | 'gif' | 'photo';

export type VerificationKind = 'blue' | 'business' | 'government' | 'legacy';

export interface Author {
  /** Display name, e.g. "SpaceX". */
  name: string;
  /** Handle without the @, e.g. "SpaceX". */
  handle: string;
  /**
   * Avatar at roughly 200px, suitable for 40–56pt avatars. Only ever https on pbs.twimg.com: X's default avatar
   * (abs.twimg.com) and anything else are left out, so the UI shows its own placeholder.
   */
  avatarUrl?: string;
  /** Avatar at roughly 400px (same rule). */
  avatarUrlLarge?: string;
  /** Organizations use rounded squares on X; people use circles. */
  avatarShape: 'circle' | 'square';
  verified?: VerificationKind;
  profileUrl: string;
}

export type TextSegment =
  | { kind: 'text'; text: string }
  | { kind: 'link'; text: string; url: string }
  | { kind: 'mention'; text: string; handle: string; url: string }
  | { kind: 'hashtag'; text: string; tag: string; url: string }
  | { kind: 'cashtag'; text: string; symbol: string; url: string };

export interface PostStats {
  likes?: number;
  replies?: number;
  reposts?: number;
  views?: number;
}

export interface VideoVariant {
  /** Direct MP4 URL, always https on X's media servers (video.twimg.com, or pbs.twimg.com). */
  url: string;
  /** Bits per second (0 for GIFs). */
  bitrate: number;
  width?: number;
  height?: number;
  /** min(width, height); the "p" number users know (720 for 1280x720 and for 720x1280). */
  shortSide?: number;
  /** Human label, e.g. "1080p", or "High" when dimensions are unknown. */
  label: string;
  /** Size estimate from bitrate × duration. Undefined when duration is unknown. */
  estimatedBytes?: number;
}

interface MediaBase {
  /** Stable key within the post, e.g. "1732824684683784516:1". */
  key: string;
  /** 1-based position within the post (matches x.com/.../video/N and /photo/N). */
  index: number;
  /** Native media id (stable across posts that reuse the media). */
  mediaId: string;
  width?: number;
  height?: number;
  /** width / height; 16/9 when unknown. */
  aspectRatio: number;
  /**
   * Poster/preview image URLs, https on X's media servers (pbs.twimg.com, or video.twimg.com). Empty strings when X
   * gave none there: the item can still be downloaded, and the UI shows a placeholder.
   */
  thumbnail: { small: string; medium: string; large: string };
  /** False when X withholds this media (for example after a copyright notice). */
  available: boolean;
  unavailableReason?: string;
}

export interface VideoMedia extends MediaBase {
  type: 'video';
  durationMs?: number;
  /** MP4 variants sorted best first (largest short side, then highest bitrate). Never empty. */
  variants: VideoVariant[];
  /** HLS master playlist on X's media servers, if X provided one there (not used for downloads). */
  hlsUrl?: string;
}

export interface GifMedia extends MediaBase {
  type: 'gif';
  /** X stores GIFs as a single silent, looping MP4. */
  variant: VideoVariant;
}

export interface PhotoMedia extends MediaBase {
  type: 'photo';
  /** Original-resolution image URL, https on X's media servers. */
  url: string;
  format: 'jpg' | 'png' | 'webp';
}

export type Media = VideoMedia | GifMedia | PhotoMedia;

export interface QuotedSource {
  id: string;
  url: string;
  author: Author;
}

/** Where a post comes from. */
export type Platform = 'x' | 'telegram';

export interface Post {
  /** X: the post id (digits). Telegram: `tg:{channel}/{post}` (src/engine/telegram.ts). */
  id: string;
  /** Canonical post URL: https://x.com/{handle}/status/{id}, or https://t.me/{channel}/{post}. */
  url: string;
  /** Absent for X posts. */
  platform?: Platform;
  author: Author;
  /** Display text (HTML entities decoded, trailing media links removed, t.co links expanded). */
  text: string;
  /** The same text split into styled segments for rich rendering. */
  segments: TextSegment[];
  /** ISO 8601 timestamp. */
  createdAt?: string;
  lang?: string;
  /** X marks the post as possibly sensitive. */
  sensitive: boolean;
  stats: PostStats;
  /** Downloadable media in display order. May come from the quoted post (see `mediaSource`). */
  media: Media[];
  /** Set when the media belongs to the post this one quotes. */
  mediaSource?: QuotedSource;
  /** When the post is a reply, the handle it replies to. */
  replyingTo?: string;
  /** Telegram: items its public preview leaves out (videos too large for it). They stay in Telegram's app. */
  mediaInApp?: number;
}

/** Result of parsing whatever the user typed, pasted or shared. Purely local and synchronous. */
export type ParsedInput =
  | { kind: 'empty' }
  | {
      kind: 'post';
      id: string;
      /** Canonical URL. */
      url: string;
      handle?: string;
      /** 1-based media index from a /video/N or /photo/N suffix. */
      mediaIndex?: number;
      /** Where the link came from: an x.com/twitter.com URL, a mirror domain, a bare id, or a t.me link. */
      source: 'x' | 'mirror' | 'id' | 'telegram';
      /** The exact link text we matched (useful for highlighting). */
      matched: string;
    }
  | { kind: 'short_link'; url: string; matched: string }
  | { kind: 'x_other'; what: XOtherKind; url: string }
  /** A t.me link that isn't a post: a channel, a private channel or group (members only), or another page. */
  | { kind: 'telegram_other'; what: 'channel' | 'private' | 'other'; url: string }
  | { kind: 'other_site'; host: string; site?: string; url: string }
  | { kind: 'invalid' };

export type XOtherKind =
  'profile' | 'space' | 'broadcast' | 'list' | 'community' | 'search' | 'hashtag' | 'article' | 'messages' | 'home' | 'other';

/** Which variant a save picks: the best (every save's default), or Data saver's (the quality sheet's choice). */
export type QualityPreference = 'best' | 'data_saver';
