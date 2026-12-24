/**
 * Converts a raw post, in the shape X's embedded posts have, into a `Post`, or throws the matching `EngineError`.
 *
 * Everything here is defensive: X can add, drop or rename fields at any time, so each field is
 * type-checked and an unusable response becomes `x_changed` rather than a crash.
 */
import { classifyTombstone, cleanTombstoneText, EngineError, type NoMediaKind } from './errors';
import { postUrl } from './links';
import { avatarUrl, parseMediaDetail, type RawMediaDetail, type RawVariant } from './media';
import { buildSegments, type RawEntities, segmentsToText } from './text';
import type { Author, Media, Post, PostStats, QuotedSource, VerificationKind } from './types';

export interface RawUser {
  id_str?: string;
  name?: string;
  screen_name?: string;
  profile_image_url_https?: string;
  profile_image_shape?: string;
  is_blue_verified?: boolean;
  verified?: boolean;
  verified_type?: string;
}

export interface RawCard {
  name?: string;
  url?: string;
}

export interface RawTweet {
  __typename?: string;
  id_str?: string;
  text?: string;
  full_text?: string;
  display_text_range?: number[];
  entities?: RawEntities;
  user?: RawUser;
  created_at?: string;
  lang?: string;
  possibly_sensitive?: boolean;
  favorite_count?: number;
  conversation_count?: number;
  reply_count?: number;
  retweet_count?: number;
  quote_count?: number;
  in_reply_to_screen_name?: string;
  mediaDetails?: RawMediaDetail[];
  /** Older/simplified shapes that sometimes accompany mediaDetails. */
  photos?: { url?: string; width?: number; height?: number }[];
  video?: {
    aspectRatio?: number[];
    durationMs?: number;
    poster?: string;
    variants?: { type?: string; src?: string }[];
  };
  quoted_tweet?: RawTweet;
  card?: RawCard;
  parent?: RawTweet;
  tombstone?: { text?: { text?: string } };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function count(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return Math.floor(value);
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
  return undefined;
}

function verification(user: RawUser): VerificationKind | undefined {
  const type = (user.verified_type ?? '').toLowerCase();
  if (type === 'government') return 'government';
  if (type === 'business') return 'business';
  if (user.is_blue_verified) return 'blue';
  if (user.verified) return 'legacy';
  return undefined;
}

export function normalizeAuthor(user: RawUser | undefined): Author {
  const handle = str(user?.screen_name);
  if (!user || !handle) {
    throw new EngineError('x_changed', 'Post has no author', { detail: 'missing user.screen_name' });
  }
  const avatar = str(user.profile_image_url_https);
  return {
    name: str(user.name)?.trim() || handle,
    handle,
    avatarUrl: avatarUrl(avatar, '200x200'),
    avatarUrlLarge: avatarUrl(avatar, '400x400'),
    avatarShape: (user.profile_image_shape ?? '').toLowerCase() === 'square' ? 'square' : 'circle',
    verified: verification(user),
    profileUrl: `https://x.com/${handle}`,
  };
}

function isoDate(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : undefined;
}

/** Builds media from the fallback `photos` / `video` fields when `mediaDetails` is absent. */
function fallbackDetails(raw: RawTweet): RawMediaDetail[] {
  const details: RawMediaDetail[] = [];
  for (const photo of raw.photos ?? []) {
    if (!str(photo.url)) continue;
    details.push({
      type: 'photo',
      media_url_https: photo.url,
      original_info: { width: photo.width, height: photo.height },
    });
  }
  const video = raw.video;
  if (video && Array.isArray(video.variants)) {
    const variants: RawVariant[] = video.variants
      .filter((variant) => str(variant.src))
      .map((variant) => ({ url: variant.src, content_type: variant.type }));
    details.push({
      type: 'video',
      media_url_https: video.poster,
      video_info: { aspect_ratio: video.aspectRatio, duration_millis: video.durationMs, variants },
    });
  }
  return details;
}

interface MediaOutcome {
  media: Media[];
  streamOnly: boolean;
  /** Where media we left out was instead of X's media servers (the first such origin). */
  foreignOrigin?: string;
}

function extractMedia(raw: RawTweet, postId: string): MediaOutcome {
  const details = Array.isArray(raw.mediaDetails) ? raw.mediaDetails : fallbackDetails(raw);
  const media: Media[] = [];
  let streamOnly = false;
  let foreignOrigin: string | undefined;
  details.forEach((detail) => {
    if (!isObject(detail)) return;
    const result = parseMediaDetail(detail, postId, media.length + 1);
    if ('media' in result) media.push(result.media);
    else if (result.skipped === 'stream_only') streamOnly = true;
    else if (result.skipped === 'foreign_host') foreignOrigin ??= result.origin;
  });
  return { media, streamOnly, foreignOrigin };
}

function noMediaKind(raw: RawTweet, streamOnly: boolean): NoMediaKind {
  if (streamOnly) return 'stream_only';
  const card = (raw.card?.name ?? '').toLowerCase();
  if (card.includes('broadcast')) return 'broadcast';
  if (card.includes('audiospace')) return 'space';
  if (card.includes('poll')) return 'poll';
  const urls = (raw.entities?.urls ?? []).map((url) => (url.expanded_url ?? '').toLowerCase());
  if (urls.some((url) => /(?:x|twitter)\.com\/i\/broadcasts\//.test(url))) return 'broadcast';
  if (urls.some((url) => /(?:x|twitter)\.com\/i\/spaces\//.test(url))) return 'space';
  if (card) return 'link_card';
  return 'text_only';
}

/** Posts without media that are still worth opening: their text is what they hold (see `normalizePost`). */
const TEXT_KINDS: ReadonlySet<NoMediaKind> = new Set(['text_only', 'link_card', 'poll']);

function postStats(raw: RawTweet): PostStats {
  return {
    likes: count(raw.favorite_count),
    replies: count(raw.conversation_count) ?? count(raw.reply_count),
    reposts: count(raw.retweet_count),
  };
}

function replyingToOf(raw: RawTweet): string | undefined {
  return str(raw.in_reply_to_screen_name) ?? str(raw.parent?.user?.screen_name);
}

function tombstoneError(raw: RawTweet): EngineError {
  const text = str(raw.tombstone?.text?.text);
  // Cleaning can leave nothing (a bare login prompt); the reason code still comes from X's full text.
  const xReason = (text && cleanTombstoneText(text)) || undefined;
  return new EngineError('unavailable', xReason ?? 'X is not showing this post', {
    xReason,
    unavailableReason: text ? classifyTombstone(text) : 'other',
    detail: `__typename=${raw.__typename ?? 'unknown'}`,
  });
}

/**
 * Normalizes a raw post. `requestedId` is used for error details and as a fallback id.
 * Throws `EngineError` with code not_found, unavailable, no_media or x_changed.
 */
export function normalizePost(input: unknown, requestedId: string): Post {
  if (!isObject(input)) {
    throw new EngineError('x_changed', 'Unexpected response from X', { detail: `response is ${typeof input}` });
  }
  const raw = input as RawTweet;
  const typename = raw.__typename;

  if (typename === 'TweetTombstone' || (raw.tombstone && !raw.user)) throw tombstoneError(raw);
  if (typename && typename !== 'Tweet' && typename !== 'TweetWithVisibilityResults') {
    if (/unavailable|tombstone/i.test(typename)) throw tombstoneError(raw);
    throw new EngineError('x_changed', 'Unexpected response from X', { detail: `__typename=${typename}` });
  }
  if (Object.keys(raw).length === 0) {
    throw new EngineError('not_found', 'Post not found', { detail: `empty response for ${requestedId}` });
  }

  const id = str(raw.id_str) ?? requestedId;
  if (!/^\d{1,20}$/.test(id)) {
    throw new EngineError('x_changed', 'Unexpected response from X', { detail: `bad id_str for ${requestedId}` });
  }
  const author = normalizeAuthor(raw.user);

  const quoted = isObject(raw.quoted_tweet) ? (raw.quoted_tweet as RawTweet) : undefined;
  const quotedId = str(quoted?.id_str);
  const segments = buildSegments(str(raw.text) ?? str(raw.full_text) ?? '', raw.entities ?? {}, {
    displayRange: raw.display_text_range,
    hideUrlsMatching: quotedId ? (expanded) => new RegExp(`/status(?:es)?/${quotedId}(?:[/?#]|$)`).test(expanded) : undefined,
  });

  const own = extractMedia(raw, id);
  let media = own.media;
  let mediaSource: QuotedSource | undefined;
  let streamOnly = own.streamOnly;
  let foreignOrigin = own.foreignOrigin;

  if (media.length === 0 && quoted && quotedId) {
    const fromQuote = extractMedia(quoted, quotedId);
    streamOnly ||= fromQuote.streamOnly;
    foreignOrigin ??= fromQuote.foreignOrigin;
    if (fromQuote.media.length > 0) {
      try {
        const quotedAuthor = normalizeAuthor(quoted.user);
        media = fromQuote.media;
        mediaSource = { id: quotedId, url: postUrl(quotedId, quotedAuthor.handle), author: quotedAuthor };
      } catch {
        // A quote without a usable author is treated as having no media.
      }
    }
  }

  // The media can be the quoted post's, and then its mark counts too.
  const sensitive = raw.possibly_sensitive === true || (mediaSource !== undefined && quoted?.possibly_sensitive === true);

  if (media.length === 0) {
    // The post has media, all of it somewhere the app never goes: most likely X moved its media servers.
    if (foreignOrigin) {
      throw new EngineError('x_changed', 'Unexpected response from X', { detail: `media for ${id} is on ${foreignOrigin}` });
    }
    // X also marks a post for its link alone, and then there's no media to hide.
    if (sensitive && !raw.card && !raw.entities?.urls?.length) {
      throw new EngineError('unavailable', 'X hides media in this post', {
        unavailableReason: 'sensitive',
        detail: `possibly_sensitive without media for ${id}`,
      });
    }
    const kind = noMediaKind(raw, streamOnly);
    // A post of text (a link preview's or a poll's text included) is still a post: the Save screen shows it whole and
    // offers Copy text and Share text. Only a post with nothing to read or save is `no_media`.
    if (TEXT_KINDS.has(kind) && segmentsToText(segments).trim()) {
      return {
        id,
        url: postUrl(id, author.handle),
        author,
        text: segmentsToText(segments),
        segments,
        createdAt: isoDate(str(raw.created_at)),
        lang: str(raw.lang),
        sensitive,
        stats: postStats(raw),
        media: [],
        replyingTo: replyingToOf(raw),
      };
    }
    // The no-media card shows a mini preview of the post, so the user sees which post it was.
    const previewAuthor = { name: author.name, handle: author.handle, avatarUrl: author.avatarUrl, avatarShape: author.avatarShape };
    throw new EngineError('no_media', 'This post has no video, GIF or photo', {
      noMediaKind: kind,
      detail: `no media in ${id}`,
      preview: { author: previewAuthor, text: segmentsToText(segments) },
    });
  }

  if (media.every((item) => !item.available)) {
    const reason = media.find((item) => item.unavailableReason)?.unavailableReason;
    throw new EngineError('unavailable', 'X disabled the media in this post', {
      // "Geoblocked": it plays in other countries.
      unavailableReason: /^geo/i.test(reason ?? '') ? 'withheld' : 'media_removed',
      detail: reason ? `media unavailable: ${reason}` : 'media unavailable',
    });
  }

  const stats = postStats(raw);
  const replyingTo = replyingToOf(raw);

  return {
    id,
    url: postUrl(id, author.handle),
    author,
    text: segmentsToText(segments),
    segments,
    createdAt: isoDate(str(raw.created_at)),
    lang: str(raw.lang),
    sensitive,
    stats,
    media,
    mediaSource,
    replyingTo,
  };
}
