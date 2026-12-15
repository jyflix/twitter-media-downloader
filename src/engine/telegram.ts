/**
 * Telegram: links to posts in public channels and groups, and the public post preview t.me serves for each
 * (`https://t.me/{channel}/{post}?embed=1&mode=tme`, the page Telegram's own post widget shows on websites).
 *
 * No account, cookie or API key is involved: the preview is public HTML, the same anyone sees without Telegram.
 * Only what it shows is used, so posts from private channels and groups (`t.me/c/…`, invite links), which need a
 * Telegram login, are never reachable, and the app never asks for one.
 *
 * Inside the app a Telegram post's id is `tg:{channel}/{post}` (`telegramId`), so it travels the same path as an X
 * post id (the post cache, the save flow, the downloads list) without ever colliding with one: X ids are digits.
 *
 * Pure and synchronous like the rest of the engine: reading a preview is string work on the HTML, tested against
 * previews saved from t.me (src/engine/__fixtures__/telegram-*.html).
 */
import { EngineError } from './errors';
import { decodeHtmlEntities } from './text';
import type { Author, GifMedia, Media, PhotoMedia, Post, TextSegment, VideoMedia } from './types';

/** The prefix of every Telegram post id inside the app. */
export const TELEGRAM_ID_PREFIX = 'tg:';

/** t.me and its long-standing aliases. */
export const TELEGRAM_HOSTS: readonly string[] = ['t.me', 'telegram.me', 'telegram.dog'];

/**
 * Telegram's media servers: the videos, photos, thumbnails and avatars in a preview are on numbered `cdnN` hosts
 * of these two domains (cdn1.telesco.pe … cdn5.telesco.pe today). Nothing else is loaded for a Telegram post.
 */
export const TELEGRAM_MEDIA_DOMAINS: readonly string[] = ['telesco.pe', 'cdn-telegram.org'];

const MEDIA_HOST = /^cdn\d{1,2}\.(?:telesco\.pe|cdn-telegram\.org)$/;

/** True when `url` is https on one of Telegram's media servers (`cdnN.telesco.pe`, `cdnN.cdn-telegram.org`). */
export function isTelegramMediaUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const host = /^https:\/\/([^/]*)\//i.exec(url)?.[1]?.toLowerCase();
  return host !== undefined && MEDIA_HOST.test(host);
}

/**
 * A public username: 4 to 32 characters of letters, digits and underscores, starting with a letter (Telegram's
 * own rule is 5 to 32, but a handful of old 4-letter names still work on t.me).
 */
const USERNAME = /^[A-Za-z][A-Za-z0-9_]{3,31}$/;
const MESSAGE_ID = /^\d{1,12}$/;

/** Paths at the root of t.me that are not channels. */
const RESERVED = new Set([
  'c',
  's',
  'joinchat',
  'addstickers',
  'addemoji',
  'addtheme',
  'addlist',
  'share',
  'proxy',
  'socks',
  'iv',
  'login',
  'setlanguage',
  'confirmphone',
  'invoice',
  'contact',
  'boost',
  'giftcode',
  'm',
  'bg',
  'i',
]);

/** What a t.me path is. */
export type TelegramPath =
  | { readonly kind: 'post'; readonly channel: string; readonly message: string }
  /** `private`: a private channel or group (`/c/…`, invite links), which only members signed in to Telegram can see. */
  | { readonly kind: 'telegram_other'; readonly what: 'channel' | 'private' | 'other' };

/** Reads the path of a t.me link. */
export function parseTelegramPath(path: string): TelegramPath {
  const segments = path.split('/').filter(Boolean);
  let [first, second, third] = segments;
  if (!first) return { kind: 'telegram_other', what: 'other' };
  const lowerFirst = first.toLowerCase();

  // The channel preview page: t.me/s/{channel}/{post}.
  if (lowerFirst === 's' && second) {
    [first, second, third] = segments.slice(1);
    if (!first) return { kind: 'telegram_other', what: 'other' };
  } else if (lowerFirst === 'c' || lowerFirst === 'joinchat' || first.startsWith('+')) {
    return { kind: 'telegram_other', what: 'private' };
  } else if (RESERVED.has(lowerFirst)) {
    return { kind: 'telegram_other', what: 'other' };
  }

  if (!USERNAME.test(first)) return { kind: 'telegram_other', what: 'other' };
  // A post: /{channel}/{post}, or /{group}/{topic}/{post} in a group with topics.
  const message = third !== undefined && MESSAGE_ID.test(third) && second !== undefined && MESSAGE_ID.test(second) ? third : second;
  if (message !== undefined && MESSAGE_ID.test(message) && Number(message) > 0) {
    return { kind: 'post', channel: first, message: String(Number(message)) };
  }
  return { kind: 'telegram_other', what: 'channel' };
}

/** The app's id for a Telegram post. */
export function telegramId(channel: string, message: string): string {
  return `${TELEGRAM_ID_PREFIX}${channel}/${message}`;
}

/** True for the id of a Telegram post (`tg:{channel}/{post}`). */
export function isTelegramId(id: string): boolean {
  return id.startsWith(TELEGRAM_ID_PREFIX);
}

/** The channel and post of a Telegram post id, or undefined when it isn't one. */
export function telegramIdParts(id: string): { channel: string; message: string } | undefined {
  if (!isTelegramId(id)) return undefined;
  const [channel, message, ...rest] = id.slice(TELEGRAM_ID_PREFIX.length).split('/');
  if (!channel || !message || rest.length > 0 || !USERNAME.test(channel) || !MESSAGE_ID.test(message)) return undefined;
  return { channel, message };
}

/** The post's own link: https://t.me/{channel}/{post}. */
export function telegramPostUrl(channel: string, message: string): string {
  return `https://t.me/${channel}/${message}`;
}

/** The public preview of a post. */
export function telegramEmbedUrl(id: string): string {
  const parts = telegramIdParts(id);
  if (!parts) throw new EngineError('invalid_link', 'Not a Telegram post', { detail: `id=${id}` });
  return `https://t.me/${parts.channel}/${parts.message}?embed=1&mode=tme`;
}

// --- Reading a preview ------------------------------------------------------------------------------

/** The value of attribute `name` in a tag's text, entities decoded. */
function attribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag);
  const value = match?.[1] ?? match?.[2];
  return value === undefined ? undefined : decodeHtmlEntities(value);
}

/** The url('…') of a `background-image` in a style attribute. */
function backgroundImage(style: string | undefined): string | undefined {
  const match = style ? /background-image\s*:\s*url\(\s*['"]?([^'")]+)['"]?\s*\)/i.exec(style) : null;
  return match?.[1];
}

/** A number in px from a style property (`width:800px`). */
function stylePx(style: string | undefined, property: string): number | undefined {
  const match = style ? new RegExp(`(?:^|;|\\s)${property}\\s*:\\s*([\\d.]+)px`, 'i').exec(style) : null;
  const value = match ? Number(match[1]) : Number.NaN;
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/** `padding-top:56.25%`: the box's height over its width. */
function paddingRatio(style: string | undefined): number | undefined {
  const match = style ? /padding-top\s*:\s*([\d.]+)%/i.exec(style) : null;
  const value = match ? Number(match[1]) : Number.NaN;
  return Number.isFinite(value) && value > 0 ? value / 100 : undefined;
}

/** "0:19", "12:05" or "1:02:03" in ms. */
function parseDuration(text: string | undefined): number | undefined {
  const parts = text?.trim().split(':');
  if (!parts || parts.length < 2 || parts.length > 3 || parts.some((part) => !/^\d{1,2}$/.test(part))) return undefined;
  const seconds = parts.reduce((total, part) => total * 60 + Number(part), 0);
  return seconds > 0 ? seconds * 1000 : undefined;
}

/** "888K", "2.3M", "1,204" or "91.7K" as a number. */
export function parseTelegramCount(text: string | undefined): number | undefined {
  const match = text ? /^([\d.,]+)\s*([KMB])?$/i.exec(text.trim()) : null;
  if (!match?.[1]) return undefined;
  const scale = { k: 1e3, m: 1e6, b: 1e9 }[(match[2] ?? '').toLowerCase()] ?? 1;
  const value = Number(scale === 1 ? match[1].replace(/[.,]/g, '') : match[1].replace(',', '.'));
  return Number.isFinite(value) ? Math.round(value * scale) : undefined;
}

/**
 * The element starting at `start` (its opening tag's "<") up to its matching close, for a tag name that nests
 * (`div`, `a`). Returns the whole element, or the rest of the document when it is never closed.
 */
function elementAt(html: string, start: number, name: string): string {
  const pattern = new RegExp(`<(/?)${name}\\b[^>]*>`, 'gi');
  pattern.lastIndex = start;
  let depth = 0;
  for (let match = pattern.exec(html); match; match = pattern.exec(html)) {
    if (match[0].endsWith('/>')) continue;
    depth += match[1] ? -1 : 1;
    if (depth === 0) return html.slice(start, match.index + match[0].length);
  }
  return html.slice(start);
}

/** Every element whose class list holds `className`, in document order, with its opening tag. */
function elementsWithClass(html: string, className: string): { tag: string; html: string; at: number }[] {
  const found: { tag: string; html: string; at: number }[] = [];
  const pattern = /<([a-z][a-z0-9-]*)\b[^>]*>/gi;
  for (let match = pattern.exec(html); match; match = pattern.exec(html)) {
    const classes = attribute(match[0], 'class')?.split(/\s+/) ?? [];
    if (!classes.includes(className)) continue;
    const element = elementAt(html, match.index, match[1] as string);
    found.push({ tag: match[0], html: element, at: match.index });
    pattern.lastIndex = match.index + element.length;
  }
  return found;
}

/** The first element with `className`, or undefined. */
function firstWithClass(html: string, className: string): { tag: string; html: string } | undefined {
  return elementsWithClass(html, className)[0];
}

/** An element's inner HTML. */
function inner(element: string): string {
  const open = element.indexOf('>');
  const close = element.lastIndexOf('</');
  return open === -1 ? '' : element.slice(open + 1, close > open ? close : undefined);
}

/** Inline HTML as plain text: line breaks kept, every tag dropped (an emoji image keeps its character). */
function plainText(html: string): string {
  const text = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|blockquote|pre|li)>/gi, '\n')
    .replace(/<[^>]*>/g, '');
  return decodeHtmlEntities(text)
    .replace(/ /g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The message text and its links as segments: Telegram already writes the text out the way it reads. */
function textSegments(html: string): TextSegment[] {
  const segments: TextSegment[] = [];
  const pattern = /<a\b[^>]*>[\s\S]*?<\/a>/gi;
  let last = 0;
  const pushText = (part: string) => {
    if (part) segments.push({ kind: 'text', text: part });
  };
  for (let match = pattern.exec(html); match; match = pattern.exec(html)) {
    pushText(plainTextRaw(html.slice(last, match.index)));
    const href = attribute(match[0], 'href') ?? '';
    const text = plainTextRaw(inner(match[0]));
    if (/^https?:\/\//i.test(href) && text) segments.push({ kind: 'link', text, url: href });
    else pushText(text);
    last = match.index + match[0].length;
  }
  pushText(plainTextRaw(html.slice(last)));
  // The same trimming as `plainText`, so the segments spell `Post.text`.
  const first = segments[0];
  if (first) first.text = first.text.replace(/^\s+/, '');
  const end = segments[segments.length - 1];
  if (end) end.text = end.text.replace(/\s+$/, '');
  return segments.filter((segment) => segment.text);
}

/** `plainText` without the trimming and blank-line folding, for a piece of the text. */
function plainTextRaw(html: string): string {
  return decodeHtmlEntities(html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')).replace(/ /g, ' ');
}

/** Media found in the preview, in order, before keys and positions are given. */
type FoundMedia =
  | { type: 'video' | 'gif'; url?: string; thumb?: string; width?: number; height?: number; ratio?: number; durationMs?: number }
  | { type: 'photo'; url?: string; width?: number; height?: number; ratio?: number };

/** A `<video src>` inside an element, on Telegram's media servers. Previews hold a blurred copy first in some players. */
function videoSource(html: string): string | undefined {
  const sources = Array.from(html.matchAll(/<video\b[^>]*>/gi), (match) => attribute(match[0], 'src'));
  return sources.find((source) => isTelegramMediaUrl(source));
}

/**
 * The size of a media item: a single item's box is its file's size (`width:…px`, and the height from `padding-top`);
 * an album lays its items out in boxes of its own, so only their shape (`data-ratio`) is the file's.
 */
function boxSize(
  wrapStyle: string | undefined,
  dataRatio: string | undefined,
  grouped: boolean,
): { width?: number; height?: number; ratio?: number } {
  const width = grouped ? undefined : stylePx(wrapStyle, 'width');
  const heightOverWidth = paddingRatio(wrapStyle);
  const fromData = dataRatio ? Number(dataRatio) : Number.NaN;
  const ratio = Number.isFinite(fromData) && fromData > 0 ? fromData : heightOverWidth ? 1 / heightOverWidth : undefined;
  const height = width && ratio ? Math.round(width / ratio) : undefined;
  return { width, height, ratio };
}

/** An item of an album (`grouped_media_wrap`). */
function isGrouped(tag: string): boolean {
  return (attribute(tag, 'class') ?? '').split(/\s+/).includes('grouped_media_wrap');
}

function videoPlayer(element: { tag: string; html: string }, round: boolean): FoundMedia {
  const thumb = backgroundImage(attribute(firstWithClass(element.html, 'tgme_widget_message_video_thumb')?.tag ?? '', 'style'));
  const wrap = firstWithClass(element.html, round ? 'tgme_widget_message_roundvideo_wrap' : 'tgme_widget_message_video_wrap');
  const size = round
    ? { ratio: 1 }
    : boxSize(attribute(wrap?.tag ?? '', 'style'), attribute(element.tag, 'data-ratio'), isGrouped(element.tag));
  const durationElement = firstWithClass(element.html, round ? 'tgme_widget_message_roundvideo_duration' : 'message_video_duration');
  const durationMs = parseDuration(durationElement ? plainText(durationElement.html) : undefined);
  const gif = /\bgif\b/i.test(attribute(element.tag, 'class') ?? '') || /<video\b[^>]*\bloop\b/i.test(element.html);
  return { type: gif && !durationMs ? 'gif' : 'video', url: videoSource(element.html), thumb, durationMs, ...size };
}

function photo(element: { tag: string; html: string }): FoundMedia {
  const style = attribute(element.tag, 'style');
  const box = firstWithClass(element.html, 'tgme_widget_message_photo');
  const size = boxSize(
    `${style ?? ''};${attribute(box?.tag ?? '', 'style') ?? ''}`,
    attribute(element.tag, 'data-ratio'),
    isGrouped(element.tag),
  );
  return { type: 'photo', url: backgroundImage(style), ...size };
}

/** Every video, GIF and photo of the message, in order: a single item, or each item of an album. */
function findMedia(bubble: string): FoundMedia[] {
  const kinds: [string, (element: { tag: string; html: string }) => FoundMedia][] = [
    ['tgme_widget_message_video_player', (element) => videoPlayer(element, false)],
    ['tgme_widget_message_roundvideo_player', (element) => videoPlayer(element, true)],
    ['tgme_widget_message_photo_wrap', photo],
  ];
  return kinds
    .flatMap(([className, read]) => elementsWithClass(bubble, className).map((element) => ({ at: element.at, media: read(element) })))
    .sort((a, b) => a.at - b.at)
    .map((entry) => entry.media);
}

function photoFormat(url: string): PhotoMedia['format'] {
  const path = url.split('?')[0]?.toLowerCase() ?? '';
  if (path.endsWith('.png')) return 'png';
  if (path.endsWith('.webp')) return 'webp';
  return 'jpg';
}

/** The found media as the app's Media: only https on Telegram's media servers, and each item downloadable. */
function toMedia(found: FoundMedia[], id: string): { media: Media[]; dropped: number; unavailable: number } {
  const media: Media[] = [];
  let dropped = 0;
  let unavailable = 0;
  for (const item of found) {
    const index = media.length + 1;
    const base = {
      key: `${id}:${index}`,
      index,
      mediaId: `${id}:${index}`,
      width: item.width,
      height: item.height,
      aspectRatio: item.ratio && Number.isFinite(item.ratio) ? item.ratio : 16 / 9,
      available: true,
    };
    if (item.type === 'photo') {
      if (!isTelegramMediaUrl(item.url)) {
        dropped++;
        continue;
      }
      const image = { small: item.url, medium: item.url, large: item.url };
      media.push({ ...base, type: 'photo', url: item.url, format: photoFormat(item.url), thumbnail: image } satisfies PhotoMedia);
      continue;
    }
    if (!item.url) {
      // Telegram leaves the file out of the preview (a video too large for it): there's nothing to download.
      unavailable++;
      continue;
    }
    if (!isTelegramMediaUrl(item.url)) {
      dropped++;
      continue;
    }
    const thumb = isTelegramMediaUrl(item.thumb) ? item.thumb : '';
    const thumbnail = { small: thumb, medium: thumb, large: thumb };
    const variant = {
      url: item.url,
      bitrate: 0,
      width: item.width,
      height: item.height,
      shortSide: item.width && item.height ? Math.min(item.width, item.height) : undefined,
      label: item.width && item.height ? `${Math.min(item.width, item.height)}p` : 'Original',
    };
    if (item.type === 'gif') {
      media.push({ ...base, type: 'gif', thumbnail, variant } satisfies GifMedia);
    } else {
      media.push({ ...base, type: 'video', durationMs: item.durationMs, thumbnail, variants: [variant] } satisfies VideoMedia);
    }
  }
  return { media, dropped, unavailable };
}

/**
 * Builds the Post from a preview page. `requestedId` is the `tg:` id asked for.
 *
 * - A preview that says the post or channel doesn't exist is `not_found`; any other message in its place is
 *   `unavailable` with Telegram's words.
 * - A post whose videos Telegram leaves out of the preview (too large for it), and that has nothing else to save or
 *   read, is `unavailable` (`media_removed`, with `xReason` saying why).
 * - A post without media is still a post: its text can be read and copied (the Save screen offers Copy text).
 * - A page without a message is `x_changed`: Telegram changed its preview.
 */
export function normalizeTelegramEmbed(html: string, requestedId: string): Post {
  const parts = telegramIdParts(requestedId);
  if (!parts) throw new EngineError('invalid_link', 'Not a Telegram post', { detail: `id=${requestedId}` });
  const message = firstWithClass(html, 'tgme_widget_message');
  if (!message) {
    throw new EngineError('x_changed', 'Unexpected response from Telegram', { detail: `no message in the preview of ${requestedId}` });
  }

  const error = firstWithClass(message.html, 'tgme_widget_message_error');
  if (error) {
    const said = plainText(error.html);
    if (/not found|doesn.t exist|does not exist/i.test(said)) {
      throw new EngineError('not_found', 'Post not found', { detail: `Telegram: ${said}` });
    }
    throw new EngineError('unavailable', 'Telegram is not showing this post', {
      detail: `Telegram: ${said}`,
      xReason: said,
      unavailableReason: 'other',
    });
  }

  const dataPost = attribute(message.tag, 'data-post');
  const [postChannel, postMessage] = dataPost?.split('/') ?? [];
  const channel = postChannel && USERNAME.test(postChannel) ? postChannel : parts.channel;
  const messageId = postMessage && MESSAGE_ID.test(postMessage) ? postMessage : parts.message;
  const id = telegramId(channel, messageId);

  const owner = firstWithClass(message.html, 'tgme_widget_message_owner_name');
  const name = owner ? plainText(owner.html) : '';
  const photoTag = /<i\b[^>]*tgme_widget_message_user_photo[^>]*>\s*<img\b[^>]*>/i.exec(message.html)?.[0];
  const avatar = photoTag ? attribute(/<img\b[^>]*>/i.exec(photoTag)?.[0] ?? '', 'src') : undefined;
  const verified = /<i\b[^>]*class="[^"]*\bverified-icon\b/i.test(message.html);
  const author: Author = {
    name: name || channel,
    handle: channel,
    avatarUrl: isTelegramMediaUrl(avatar) ? avatar : undefined,
    avatarUrlLarge: isTelegramMediaUrl(avatar) ? avatar : undefined,
    avatarShape: 'circle',
    verified: verified ? 'blue' : undefined,
    profileUrl: `https://t.me/${channel}`,
  };

  // The message's own text and media: not those of a reply it quotes or of a link preview (anchors never nest).
  const bubble = message.html
    .replace(/<a\b[^>]*tgme_widget_message_link_preview[\s\S]*?<\/a>/gi, '')
    .replace(/<a\b[^>]*tgme_widget_message_reply[\s\S]*?<\/a>/gi, '');
  const textHtml = inner(firstWithClass(bubble, 'tgme_widget_message_text')?.html ?? '');
  const text = plainText(textHtml);

  const views = firstWithClass(message.html, 'tgme_widget_message_views');
  const time = /<time\b[^>]*datetime="([^"]+)"[^>]*>/i.exec(firstWithClass(message.html, 'tgme_widget_message_date')?.html ?? '');
  const createdAt = time?.[1] && Number.isFinite(Date.parse(time[1])) ? new Date(time[1]).toISOString() : undefined;

  const { media, dropped, unavailable } = toMedia(findMedia(bubble), id);

  if (media.length === 0 && !text) {
    if (unavailable > 0) {
      throw new EngineError('unavailable', "Telegram doesn't share this video outside its app", {
        detail: `${requestedId}: ${unavailable} item(s) without a file in the preview`,
        xReason: 'This media is too large to show outside Telegram.',
        unavailableReason: 'media_removed',
      });
    }
    if (dropped > 0) {
      throw new EngineError('x_changed', 'Unexpected media from Telegram', {
        detail: `${requestedId}: ${dropped} item(s) off Telegram's servers`,
      });
    }
    // "Please open Telegram to view this post": what the preview holds is only in Telegram's apps (a sticker, a voice
    // message, a story, a game, or a post its channel keeps from the web). The app never signs in to get it.
    if (/media_not_supported_cont|message_media_not_supported/.test(bubble)) {
      throw new EngineError('unavailable', 'Telegram shows this post only in its app', {
        detail: `${requestedId}: the preview only says to open Telegram`,
        unavailableReason: 'protected',
      });
    }
    throw new EngineError('no_media', 'This post has nothing to save', {
      noMediaKind: 'text_only',
      detail: `${requestedId}: no media or text in the preview`,
      preview: { author: { name: author.name, handle: author.handle, avatarUrl: author.avatarUrl, avatarShape: 'circle' }, text: '' },
    });
  }

  return {
    id,
    url: telegramPostUrl(channel, messageId),
    platform: 'telegram',
    author,
    text,
    segments: textSegments(textHtml),
    createdAt,
    sensitive: false,
    stats: { views: parseTelegramCount(views ? plainText(views.html) : undefined) },
    media,
    ...(unavailable > 0 ? { mediaInApp: unavailable } : {}),
  };
}
