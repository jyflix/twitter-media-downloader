/**
 * FxTwitter's public API v2 (https://docs.fxembed.com/api/introduction/): free, documented, no key, and 1000 requests
 * a minute for each IP address. It describes a post's media best: every quality, and every video inside a card.
 *
 * Its answer is turned into the shape of X's embed (`RawTweet`), so every source goes through `normalizePost`.
 */
import { EngineError, type UnavailableReason } from '../errors';
import { type HttpOptions, httpError, request } from '../http';
import { isObject, type Json, numberOf, objectOf, objectsIn, textOf } from '../json';
import type { RawMediaDetail, RawVariant } from '../media';
import { normalizePost, type RawCard, type RawTweet, type RawUser } from '../normalize';
import type { RawEntities } from '../text';
import { escapeHtml, isCardPicture, mediaMissing, timestampOf } from './raw';
import type { Found, PostSource } from './source';

export const FXTWITTER_ENDPOINT = 'https://api.fxtwitter.com/2/status';

/** Why FxTwitter says a post is gone. Its other reasons ("blocked", "unavailable") are its own trouble with the post. */
const REASONS: ReadonlyMap<unknown, UnavailableReason> = new Map([
  ['deleted', 'deleted'],
  ['suspended', 'suspended'],
  ['private', 'protected'],
]);

const MEDIA_TYPES: ReadonlyMap<unknown, string> = new Map([
  ['photo', 'photo'],
  ['video', 'video'],
  ['gif', 'animated_gif'],
]);

/** Verified organizations and governments, under the names X's embed has for them. */
const VERIFIED_TYPES: ReadonlyMap<unknown, string> = new Map([
  ['organization', 'Business'],
  ['government', 'Government'],
]);

function rawUser(author: Json): RawUser {
  const { verified, type } = objectOf(author.verification);
  const verifiedType = VERIFIED_TYPES.get(type);
  return {
    name: textOf(author.name),
    screen_name: textOf(author.screen_name),
    profile_image_url_https: textOf(author.avatar_url),
    // The answer has no shape. X draws the pictures of verified organizations as rounded squares.
    profile_image_shape: verifiedType ? 'Square' : 'Circle',
    is_blue_verified: verified === true,
    verified_type: verifiedType,
  };
}

function rawEntities(facets: readonly Json[]): RawEntities {
  const entities = { urls: [], media: [], user_mentions: [], hashtags: [], symbols: [] } satisfies RawEntities as Required<RawEntities>;
  for (const facet of facets) {
    const original = textOf(facet.original);
    if (!original) continue;
    const indices = Array.isArray(facet.indices) ? (facet.indices as number[]) : undefined;
    const link = { url: original, expanded_url: textOf(facet.replacement), display_url: textOf(facet.display), indices };
    if (facet.type === 'url') entities.urls.push(link);
    else if (facet.type === 'media') entities.media.push(link);
    else if (facet.type === 'mention') entities.user_mentions.push({ screen_name: original.replace(/^@/, ''), indices });
    else if (facet.type === 'hashtag') entities.hashtags.push({ text: original.replace(/^[#＃]/, ''), indices });
    else if (facet.type === 'symbol' || facet.type === 'cashtag') entities.symbols.push({ text: original.replace(/^\$/, ''), indices });
  }
  return entities;
}

/** The files of a video. H.264 plays everywhere, so another codec only counts when nothing else is offered. */
function rawVariants(item: Json): RawVariant[] {
  const formats = objectsIn(item.formats);
  const mp4 = formats.filter((format) => format.container === 'mp4');
  const h264 = mp4.filter((format) => !textOf(format.codec) || format.codec === 'h264');
  const variants: RawVariant[] = (h264.length > 0 ? h264 : mp4).map((format) => ({
    url: textOf(format.url),
    bitrate: numberOf(format.bitrate),
    content_type: 'video/mp4',
  }));
  if (variants.length === 0) variants.push({ url: textOf(item.url) });
  for (const format of formats) {
    if (format.container === 'm3u8') variants.push({ url: textOf(format.url), content_type: 'application/x-mpegURL' });
  }
  return variants;
}

/** Its own media ids are left out, so an item has the same id (`mediaIdOf`) whichever source it came from. */
function rawMedia(item: Json): RawMediaDetail {
  const seconds = numberOf(item.duration);
  const photo = item.type === 'photo';
  return {
    type: MEDIA_TYPES.get(item.type),
    media_url_https: textOf(photo ? item.url : item.thumbnail_url),
    original_info: { width: numberOf(item.width), height: numberOf(item.height) },
    video_info: photo ? undefined : { duration_millis: seconds && Math.round(seconds * 1000), variants: rawVariants(item) },
  };
}

/** Links, mentions and hashtags in the text. */
const facetsIn = (status: Json): Json[] => objectsIn(objectOf(status.raw_text).facets);

/** The post's own media. */
function mediaIn(status: Json): Json[] {
  return objectsIn(objectOf(status.media).all).filter((item) => MEDIA_TYPES.has(item.type) && !isCardPicture(item.url));
}

/** The card under a post without media of its own, named the way X's embed names cards. */
function rawCard(status: Json): RawCard | undefined {
  const media = objectOf(status.media);
  if (isObject(media.broadcast)) return { name: 'broadcast' };
  if (isObject(status.poll)) return { name: 'poll' };
  if (isObject(status.card)) return { name: textOf(status.card.card_name) ?? 'summary' };
  return isObject(media.external) ? { name: 'player' } : undefined;
}

/** An X Article is posted as a bare link: its title and opening lines say what it is. */
function articleText(article: Json): string | undefined {
  const title = textOf(article.title)?.trim();
  const opening = textOf(article.preview_text)?.trim();
  if (!title) return undefined;
  return opening ? `${title}\n\n${opening}…` : title;
}

/** The text as X's embed has it: HTML-escaped, with short links, and the range of it to show. */
function rawText(status: Json): Pick<RawTweet, 'text' | 'display_text_range'> {
  const article = articleText(objectOf(status.article));
  if (article) return { text: escapeHtml(article) };
  const { text, display_text_range: range } = objectOf(status.raw_text);
  const raw = textOf(text);
  if (raw === undefined) return { text: escapeHtml(textOf(status.text) ?? '') };
  // X hands out long posts as typed, and every other text HTML-escaped.
  return {
    text: status.is_note_tweet === true ? escapeHtml(raw) : raw,
    display_text_range: Array.isArray(range) ? (range as number[]) : undefined,
  };
}

function rawPost(status: Json): RawTweet {
  const media = mediaIn(status);
  const facets = facetsIn(status);
  const quote = objectOf(status.quote);
  return {
    __typename: 'Tweet',
    id_str: textOf(status.id),
    ...rawText(status),
    entities: rawEntities(facets),
    user: rawUser(objectOf(status.author)),
    created_at: timestampOf(status.created_timestamp),
    lang: textOf(status.lang),
    // `normalizePost` reads "sensitive, without media" as media X is hiding. That isn't for FxTwitter to say.
    possibly_sensitive: status.possibly_sensitive === true && media.length > 0,
    favorite_count: numberOf(status.likes),
    conversation_count: numberOf(status.replies),
    retweet_count: numberOf(status.reposts),
    in_reply_to_screen_name: textOf(objectOf(status.replying_to).screen_name),
    mediaDetails: media.map(rawMedia),
    quoted_tweet: quote.type === 'status' ? rawPost({ ...quote, quote: undefined }) : undefined,
    card: rawCard(status),
  };
}

/** Reads an answer with a post in it, or with the reason there is none. */
export function readFxTwitter(answer: unknown, id: string): Found {
  const status = objectOf(objectOf(answer).status);
  if (status.type === 'tombstone') {
    throw new EngineError('unavailable', 'X is not showing this post', {
      unavailableReason: REASONS.get(status.reason) ?? 'other',
      detail: `fxtwitter: ${status.reason}`,
    });
  }
  if (status.type !== 'status') {
    throw new EngineError('x_changed', 'Unexpected response from X', { detail: `fxtwitter: no post in the answer for ${id}` });
  }
  // The text links to media: X removed it, or FxTwitter couldn't see it.
  if (mediaIn(status).length === 0 && facetsIn(status).some((facet) => facet.type === 'media')) throw mediaMissing('fxtwitter', id);
  const post = normalizePost(rawPost(status), id);
  // It can look posts up with accounts of its own, so it may have one X hides from people who aren't signed in. X's page knows.
  return post.sensitive ? { post, partial: true } : { post };
}

function parse(body: string): unknown {
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return undefined;
  }
}

export function fxTwitterSource(options: HttpOptions): PostSource {
  return {
    name: 'fxtwitter',
    async load(id, signal) {
      const { response, body } = await request(options, `${FXTWITTER_ENDPOINT}/${id}`, { headers: { Accept: 'application/json' } }, signal);
      const answer = parse(body);
      // A post that's gone comes as an error status with a tombstone that says why.
      if (isObject(answer) && isObject(answer.status)) return readFxTwitter(answer, id);
      const status = response.ok ? (numberOf(objectOf(answer).code) ?? response.status) : response.status;
      const detail = `fxtwitter: HTTP ${status} for ${id}${body ? `: ${body.trim().slice(0, 160)}` : ''}`;
      // Its own 401, `{"code":401,"status":null}`, is for posts of protected accounts. It also refuses apps it can't identify
      // with HTTP 401, which says nothing about the post.
      if (numberOf(objectOf(answer).code) === 401) {
        throw new EngineError('unavailable', 'X is not showing this post', { unavailableReason: 'protected', status, detail });
      }
      if (status !== 200) throw httpError({ status, headers: response.headers }, 'Post not found', detail);
      throw new EngineError('x_changed', 'Unexpected response from X', { status, detail });
    },
  };
}
