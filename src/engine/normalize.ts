/**
 * Turns a raw post into a `Post`, or throws the `EngineError` that says why there's nothing to show.
 *
 * "Raw" is the shape X gives its embedded posts; every source turns its own answer into it first. X can add, drop or
 * rename fields at any time, so don't trust one to be there: an unusable answer has to become `x_changed`, not a crash.
 */
import { classifyTombstone, cleanTombstoneText, EngineError, type NoMediaKind } from './errors';
import { isObject, textOf } from './json';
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
  /** A simpler form of the media, read only when there are no `mediaDetails`. */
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

/** A count, which can come as text. */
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

function normalizeAuthor(user: RawUser | undefined): Author {
  const handle = textOf(user?.screen_name);
  if (!user || !handle) {
    throw new EngineError('x_changed', 'Post has no author', { detail: 'missing user.screen_name' });
  }
  const avatar = textOf(user.profile_image_url_https);
  return {
    name: textOf(user.name)?.trim() || handle,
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
    if (!textOf(photo.url)) continue;
    details.push({
      type: 'photo',
      media_url_https: photo.url,
      original_info: { width: photo.width, height: photo.height },
    });
  }
  const video = raw.video;
  if (video && Array.isArray(video.variants)) {
    const variants: RawVariant[] = video.variants
      .filter((variant) => textOf(variant.src))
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
  /** There's a video that only comes as a stream, which can't be downloaded. */
  streamOnly: boolean;
  /** Where media we left out was instead of X's media servers (the first such origin). */
  foreignOrigin?: string;
  /** The quoted post, when the media are its. */
  source?: QuotedSource;
}

function extractMedia(raw: RawTweet, postId: string): MediaOutcome {
  const details = Array.isArray(raw.mediaDetails) ? raw.mediaDetails : fallbackDetails(raw);
  const media: Media[] = [];
  let streamOnly = false;
  let foreignOrigin: string | undefined;
  for (const detail of details) {
    if (!isObject(detail)) continue;
    const result = parseMediaDetail(detail, postId, media.length + 1);
    if ('media' in result) media.push(result.media);
    else if (result.skipped === 'stream_only') streamOnly = true;
    else if (result.skipped === 'foreign_host') foreignOrigin ??= result.origin;
  }
  return { media, streamOnly, foreignOrigin };
}

/** The post's own media or, when it has none, those of the post it quotes. */
function shownMedia(raw: RawTweet, id: string, quoted: RawTweet | undefined, quotedId: string | undefined): MediaOutcome {
  const own = extractMedia(raw, id);
  if (own.media.length > 0 || !quoted || !quotedId) return own;
  const fromQuote = extractMedia(quoted, quotedId);
  const none: MediaOutcome = {
    media: [],
    streamOnly: own.streamOnly || fromQuote.streamOnly,
    foreignOrigin: own.foreignOrigin ?? fromQuote.foreignOrigin,
  };
  if (fromQuote.media.length === 0) return none;
  try {
    const author = normalizeAuthor(quoted.user);
    return { ...none, media: fromQuote.media, source: { id: quotedId, url: postUrl(quotedId, author.handle), author } };
  } catch {
    return none; // The app names the author of media it shows, so a quote without a usable one doesn't count.
  }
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

/**
 * Posts without media that are still shown when they have text (a link preview's or a poll's included): it can be read,
 * copied and shared. Only a post with nothing to read or save is `no_media`.
 */
const TEXT_KINDS: ReadonlySet<NoMediaKind> = new Set(['text_only', 'link_card', 'poll']);

function postStats(raw: RawTweet): PostStats {
  return {
    likes: count(raw.favorite_count),
    replies: count(raw.conversation_count) ?? count(raw.reply_count),
    reposts: count(raw.retweet_count),
  };
}

function tombstoneError(raw: RawTweet): EngineError {
  const text = textOf(raw.tombstone?.text?.text);
  // Cleaning can leave nothing (a bare login prompt); the reason code still comes from X's full text.
  const xReason = (text && cleanTombstoneText(text)) || undefined;
  return new EngineError('unavailable', xReason ?? 'X is not showing this post', {
    xReason,
    unavailableReason: text ? classifyTombstone(text) : 'other',
    detail: `__typename=${raw.__typename ?? 'unknown'}`,
  });
}

/**
 * The `Post` in a raw answer for `requestedId`. Throws an `EngineError`: `not_found`, `unavailable`, `no_media` or
 * `x_changed`.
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

  const id = textOf(raw.id_str) ?? requestedId;
  if (!/^\d{1,20}$/.test(id)) {
    throw new EngineError('x_changed', 'Unexpected response from X', { detail: `bad id_str for ${requestedId}` });
  }
  const author = normalizeAuthor(raw.user);

  const quoted = isObject(raw.quoted_tweet) ? (raw.quoted_tweet as RawTweet) : undefined;
  const quotedId = textOf(quoted?.id_str);
  const segments = buildSegments(textOf(raw.text) ?? textOf(raw.full_text) ?? '', raw.entities ?? {}, {
    displayRange: raw.display_text_range,
    hideUrlsMatching: quotedId ? (expanded) => new RegExp(`/status(?:es)?/${quotedId}(?:[/?#]|$)`).test(expanded) : undefined,
  });

  const { media, streamOnly, foreignOrigin, source } = shownMedia(raw, id, quoted, quotedId);
  const post: Post = {
    id,
    url: postUrl(id, author.handle),
    author,
    text: segmentsToText(segments),
    segments,
    createdAt: isoDate(textOf(raw.created_at)),
    lang: textOf(raw.lang),
    // The media can be the quoted post's, and then its mark counts too.
    sensitive: raw.possibly_sensitive === true || (source !== undefined && quoted?.possibly_sensitive === true),
    stats: postStats(raw),
    media,
    mediaSource: source,
    replyingTo: textOf(raw.in_reply_to_screen_name) ?? textOf(raw.parent?.user?.screen_name),
  };
  if (media.some((item) => item.available)) return post;

  if (media.length > 0) {
    const reason = media.find((item) => item.unavailableReason)?.unavailableReason;
    throw new EngineError('unavailable', 'X disabled the media in this post', {
      // "Geoblocked": it plays in other countries.
      unavailableReason: /^geo/i.test(reason ?? '') ? 'withheld' : 'media_removed',
      detail: reason ? `media unavailable: ${reason}` : 'media unavailable',
    });
  }
  // The post has media, all of it somewhere the app never goes: most likely X moved its media servers.
  if (foreignOrigin) {
    throw new EngineError('x_changed', 'Unexpected response from X', { detail: `media for ${id} is on ${foreignOrigin}` });
  }
  // X also marks a post for its link alone, and then there's no media to hide.
  if (post.sensitive && !raw.card && !raw.entities?.urls?.length) {
    throw new EngineError('unavailable', 'X hides media in this post', {
      unavailableReason: 'sensitive',
      detail: `possibly_sensitive without media for ${id}`,
    });
  }
  const kind = noMediaKind(raw, streamOnly);
  if (TEXT_KINDS.has(kind) && post.text.trim()) return post;
  const { name, handle, avatarUrl: avatar, avatarShape } = author;
  throw new EngineError('no_media', 'This post has no video, GIF or photo', {
    noMediaKind: kind,
    detail: `no media in ${id}`,
    preview: { author: { name, handle, avatarUrl: avatar, avatarShape }, text: post.text },
  });
}
