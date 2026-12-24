/**
 * VxTwitter's public API (https://github.com/dylanpdx/BetterTwitFix): free, no key. The last resort. It can see some
 * posts the other sources can't, but it gives each video in its best quality only, and now and then misses an item.
 *
 * Its answer is turned into the shape of X's embed (`RawTweet`), so every source goes through `normalizePost`.
 */
import { EngineError } from '../errors';
import { type HttpOptions, httpError, request } from '../http';
import { isObject, type Json, numberOf, objectOf, objectsIn, textOf } from '../json';
import type { RawMediaDetail } from '../media';
import { normalizePost, type RawTweet } from '../normalize';
import type { RawEntities } from '../text';
import { escapeHtml, isCardPicture, timestampOf } from './raw';
import type { Found, PostSource } from './source';

export const VXTWITTER_ENDPOINT = 'https://api.vxtwitter.com/i/status';

const MEDIA_TYPES: ReadonlyMap<unknown, string> = new Map([
  ['image', 'photo'],
  ['video', 'video'],
  ['gif', 'animated_gif'],
]);

/** A link the way X shortens it: without the scheme, cut after 30 characters. */
function shortened(url: string): string {
  const bare = url.replace(/^https?:\/\/(?:www\.)?/i, '');
  return bare.length > 30 ? `${bare.slice(0, 30)}…` : bare;
}

/** Links, mentions and hashtags in `text`: the answer has whole links in the text itself, and lists only hashtags. */
function rawEntities(text: string, hashtags: unknown): RawEntities {
  const links = text.match(/https?:\/\/[^\s]+/gi) ?? [];
  const mentions = text.match(/(?:^|[^\w@/])@\w{1,15}\b/g) ?? [];
  return {
    urls: links.map((link) => {
      const url = link.replace(/[.,;:!?'")\]’”…]+$/, '');
      return { url, expanded_url: url, display_url: shortened(url) };
    }),
    user_mentions: mentions.map((mention) => ({ screen_name: mention.slice(mention.indexOf('@') + 1) })),
    hashtags: (Array.isArray(hashtags) ? hashtags : []).map((hashtag) => ({ text: textOf(hashtag) })),
  };
}

/** Its own media ids are left out, so an item has the same id (`mediaIdOf`) whichever source it came from. */
function rawMedia(item: Json): RawMediaDetail {
  const size = objectOf(item.size);
  const photo = item.type === 'image';
  return {
    type: MEDIA_TYPES.get(item.type),
    media_url_https: textOf(photo ? item.url : item.thumbnail_url),
    original_info: { width: numberOf(size.width), height: numberOf(size.height) },
    video_info: photo
      ? undefined
      : { duration_millis: numberOf(item.duration_millis), variants: [{ url: textOf(item.url), content_type: 'video/mp4' }] },
  };
}

function rawPost(answer: Json): RawTweet {
  const replyingTo = textOf(answer.replyingTo);
  const typed = textOf(answer.text) ?? '';
  // X doesn't show the names a reply starts with.
  const text = replyingTo ? typed.replace(/^(?:@\w{1,15}(?:\s+|$))+/, '') : typed;
  const media = objectsIn(answer.media_extended).filter((item) => MEDIA_TYPES.has(item.type) && !isCardPicture(item.url));
  return {
    __typename: 'Tweet',
    id_str: textOf(answer.tweetID),
    text: escapeHtml(text),
    entities: rawEntities(text, answer.hashtags),
    user: {
      name: textOf(answer.user_name),
      screen_name: textOf(answer.user_screen_name),
      profile_image_url_https: textOf(answer.user_profile_image_url),
    },
    created_at: timestampOf(answer.date_epoch),
    lang: textOf(answer.lang),
    // Media it can see is never hidden, so a post without any is just a post without any.
    possibly_sensitive: answer.possibly_sensitive === true && media.length > 0,
    favorite_count: numberOf(answer.likes),
    conversation_count: numberOf(answer.replies),
    retweet_count: numberOf(answer.retweets),
    in_reply_to_screen_name: replyingTo,
    mediaDetails: media.map(rawMedia),
    quoted_tweet: isObject(answer.qrt) ? rawPost({ ...answer.qrt, qrt: undefined }) : undefined,
    // Any card comes with an empty poll.
    card: objectsIn(objectOf(answer.pollData).options).length > 0 ? { name: 'poll' } : undefined,
  };
}

/** Reads VxTwitter's answer. A repost holds the post it repeats, which is what the other sources answer with. */
export function readVxTwitter(answer: unknown, id: string): Found {
  const asked = objectOf(answer);
  const status = isObject(asked.retweet) && textOf(asked.retweet.tweetID) ? asked.retweet : asked;
  if (!textOf(status.tweetID)) {
    throw new EngineError('x_changed', 'Unexpected response from X', { detail: `vxtwitter: no post in the answer for ${id}` });
  }
  // One quality for each video, and only one of the videos in a card.
  const post = { ...normalizePost(rawPost(status), id), provisional: true };
  // It also has posts X hides from people who aren't signed in, and those are marked sensitive. X's page knows which.
  return post.sensitive ? { post, partial: true } : { post };
}

export function vxTwitterSource(options: HttpOptions): PostSource {
  return {
    name: 'vxtwitter',
    async load(id, signal) {
      const { response, body } = await request(options, `${VXTWITTER_ENDPOINT}/${id}`, { headers: { Accept: 'application/json' } }, signal);
      if (!response.ok) throw httpError(response, 'Post not found', `vxtwitter: HTTP ${response.status} for ${id}`);
      let answer: unknown;
      try {
        answer = JSON.parse(body);
      } catch (error) {
        // Whatever went wrong, it answers with the same web page ("Failed to scan your link!"), so the reason is unknown.
        throw new EngineError('x_changed', 'Unexpected response from X', {
          status: response.status,
          detail: `vxtwitter: a page instead of ${id}`,
          cause: error,
        });
      }
      return readVxTwitter(answer, id);
    },
  };
}
