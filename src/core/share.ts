/**
 * Sharing, both ways.
 *
 * Outgoing: saved files go through the system share sheet (Save to Files, AirDrop, chats…), links
 * through the plain text share.
 *
 * Incoming: the share extension (iOS) and share target (Android) open the app with
 * `xvideo://expo-sharing`. Our config plugin also appends `?text=…` on iOS, so a shared link still
 * arrives when a sideloaded build can't use its app group.
 */
import { clearSharedPayloads, getSharedPayloads, shareAsync } from 'expo-sharing';
import { Platform, Share } from 'react-native';

import { type MediaType, parseInput } from '@/engine';

const MIME_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

/** Opens the share sheet for a file the app has saved. */
export async function shareFile(uri: string, type: MediaType): Promise<void> {
  const extension = uri.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
  const mimeType = MIME_TYPES[extension] ?? (type === 'photo' ? 'image/jpeg' : 'video/mp4');
  // iOS infers the type from the file extension; passing a type there would append a second one.
  await shareAsync(uri, Platform.OS === 'android' ? { mimeType } : {});
}

/** Opens the share sheet for a link. */
export async function shareLink(url: string): Promise<void> {
  await Share.share(Platform.OS === 'ios' ? { url } : { message: url });
}

/** `xvideo://expo-sharing…`, tolerating a missing scheme or extra slashes. */
const SHARE_URL = /^(?:[a-z][a-z0-9+.-]*:)?\/{0,3}expo-sharing(?=[/?#]|$)/i;

/** Longest non-link text passed on to the Save screen (enough to explain what was shared). */
const MAX_SHARED_TEXT = 500;

export function isIncomingShareUrl(url: string): boolean {
  return SHARE_URL.test(url);
}

/** Decodes a query value like a form field (`+` is a space), leaving malformed escapes as they are. */
function decodeQueryValue(value: string): string {
  return value.replace(/\+/g, ' ').replace(/(?:%[0-9a-f]{2})+/gi, (escapes) => {
    try {
      return decodeURIComponent(escapes);
    } catch {
      return escapes;
    }
  });
}

/**
 * The `text` item of the share extension's deep link (`xvideo://expo-sharing?text=…`, see
 * plugins/with-x-video.js). iOS builds it with URLComponents, which only escapes what a query can't
 * hold, so a shared link's own `?`, `/` (and possibly `=` and `&`) arrive as they are. The query
 * therefore starts at the first `?`, and the value runs from `text=` to the end of the query, `&`
 * included: the extension adds no other items, and must keep `text` last if it ever does.
 */
function textFromShareUrl(url: string): string | undefined {
  const hash = url.indexOf('#');
  const base = hash === -1 ? url : url.slice(0, hash);
  const start = base.indexOf('?');
  if (start === -1) return undefined;
  const query = base.slice(start + 1);
  let offset = 0;
  for (const part of query.split('&')) {
    const equals = part.indexOf('=');
    if (equals !== -1 && part.slice(0, equals) === 'text') {
      return decodeQueryValue(query.slice(offset + equals + 1));
    }
    offset += part.length + 1;
  }
  return undefined;
}

/** The text or link shared with the app, given the URL the share opened it with. */
export function sharedTextFrom(url: string): string {
  const text = textFromShareUrl(url);
  if (text) return text;
  try {
    return getSharedPayloads()
      .filter((payload) => payload.shareType === undefined || payload.shareType === 'text' || payload.shareType === 'url')
      .map((payload) => payload.value ?? '')
      .filter(Boolean)
      .join(' ');
  } catch {
    return '';
  }
}

/** Reads what was shared, then clears the stored payloads so a later launch can't replay them. */
export function takeSharedText(url: string): string {
  const text = sharedTextFrom(url);
  try {
    clearSharedPayloads();
  } catch {
    // Nothing stored, or the module is unavailable: nothing to clear.
  }
  return text;
}

/**
 * Where a URL the system opened the app with should land; `src/app/+native-intent.tsx` calls this.
 * A share opens the Save screen with the shared link (or, when there's no X link in it, the start
 * of the text, so the screen can say what's wrong). `at` makes sharing the same link again a new
 * navigation. Any other URL passes through to the router unchanged.
 */
export function routeForSystemPath(path: string, now: number = Date.now()): string {
  if (!isIncomingShareUrl(path)) return path;
  const text = takeSharedText(path).trim();
  if (!text) return '/';
  const parsed = parseInput(text);
  const shared = parsed.kind === 'post' || parsed.kind === 'short_link' ? parsed.matched : text.slice(0, MAX_SHARED_TEXT);
  return `/?shared=${encodeURIComponent(shared)}&at=${now}`;
}
