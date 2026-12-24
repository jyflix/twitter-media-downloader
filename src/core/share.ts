/**
 * Sharing, both ways.
 *
 * Outgoing: saved files go through the system share sheet (Save to Files, AirDrop, chats…), links
 * through the plain text share.
 *
 * Incoming: the share extension (iOS) and share target (Android) open the app with `xvideo://expo-sharing`, and
 * expo-sharing holds what was shared. On iOS our config plugin also puts it in that link (`?text=…`), because a build
 * that wasn't installed through the App Store may not be able to pass it on the other way (its app group).
 */
import { getContentUriAsync } from 'expo-file-system/legacy';
import { clearSharedPayloads, getSharedPayloads, shareAsync } from 'expo-sharing';
import { Platform, Share } from 'react-native';

import { t } from '@/copy';
import { type MediaType, parseInput } from '@/engine';
import { shareWithTextModule } from '../../modules/share-with-text';

import { writeClipboard } from './clipboard';
import { fileExists } from './files';

const MIME_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

/** Android's share-sheet title for a file. */
const SHARE_TITLE = {
  video: 'success.shareTitle.video',
  gif: 'success.shareTitle.gif',
  photo: 'success.shareTitle.photo',
} as const satisfies Record<MediaType, string>;

function mimeTypeOf(uri: string, type: MediaType): string {
  const extension = uri.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
  return MIME_TYPES[extension] ?? (type === 'photo' ? 'image/jpeg' : 'video/mp4');
}

/** Opens the share sheet for a file the app has saved. */
export async function shareFile(uri: string, type: MediaType): Promise<void> {
  // iOS infers the type from the file extension; passing a type there would append a second one.
  await shareAsync(uri, Platform.OS === 'android' ? { mimeType: mimeTypeOf(uri, type), dialogTitle: t(SHARE_TITLE[type]) } : {});
}

/** How a file went out with its text: together, or the file alone with the text on the clipboard to paste. */
export type ShareWithTextResult = 'together' | 'textCopied';

/**
 * Opens the share sheet for a saved file together with its post's text, which chat apps take as the caption. iOS
 * shares both through React Native's Share; Android through the app's own ShareWithText module (expo-sharing sends a
 * file alone). Where neither can (the module missing, a file the app can't grant), the text goes to the clipboard and
 * the file is shared alone, so the text can still be pasted with it.
 */
export async function shareFileWithText(uri: string, type: MediaType, text: string): Promise<ShareWithTextResult> {
  if (Platform.OS === 'ios') {
    // This sheet opens for a missing file as well, and then sends only the text. shareFile() checks by itself.
    if (!fileExists(uri)) throw new Error('The file is gone');
    await Share.share({ url: uri, message: text });
    return 'together';
  }
  const native = Platform.OS === 'android' ? shareWithTextModule() : undefined;
  if (native) {
    const contentUri = uri.startsWith('content://') ? uri : await getContentUriAsync(uri).catch(() => undefined);
    if (contentUri) {
      await native.shareFile(contentUri, mimeTypeOf(uri, type), text, t(SHARE_TITLE[type]));
      return 'together';
    }
  }
  await writeClipboard(text);
  await shareFile(uri, type);
  return 'textCopied';
}

/** Opens the share sheet for a post's text (to Notes, Files, a chat…). */
export async function shareText(text: string): Promise<void> {
  await Share.share({ message: text });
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

/** The `text` item: at the start of the query or right after another item. */
const TEXT_ITEM = /(?:^|&)text=/;

/**
 * The `text` item of the share extension's deep link (`xvideo://expo-sharing?text=…`, see
 * plugins/with-x-video.js). iOS builds it with URLComponents, which only escapes what a query can't
 * hold, so a shared link's own `?`, `/` (and possibly `=` and `&`) arrive as they are. The query
 * therefore starts at the first `?`, and the value runs from `text=` to the end of the query, `&`
 * included: the extension adds no other items, and must keep `text` last if it ever does.
 * Not URLSearchParams: it would end the value at the shared link's own `&`.
 */
function textFromShareUrl(url: string): string | undefined {
  const base = url.split('#')[0];
  const start = base.indexOf('?');
  if (start === -1) return undefined;
  const query = base.slice(start + 1);
  const item = TEXT_ITEM.exec(query);
  return item ? decodeQueryValue(query.slice(item.index + item[0].length)) : undefined;
}

/** The text and links among the payloads expo-sharing holds, or an empty string. */
function payloadText(): string {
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

/** The text or link shared with the app, given the URL the share opened it with. */
export function sharedTextFrom(url: string): string {
  return textFromShareUrl(url) || payloadText();
}

/**
 * The Save screen has the share, so nothing may open it again. Only then: reading it isn't enough, because on Android
 * a share can arrive while the app's screens are being made anew (after a change of the text size, for example), and
 * the route it leads to reaches no one. The next URL then still finds it (see `pendingShare`).
 */
export function forgetShared(): void {
  try {
    clearSharedPayloads();
  } catch {
    // Nothing stored, or the module is unavailable: nothing to clear.
  }
}

/**
 * Android: a share expo-sharing holds that the Save screen never got. When Android restores the app's task
 * after killing its process, a new share reaches the activity before React Native runs: expo-sharing
 * keeps it, but its event reaches no one, and the app starts with its plain launch URL (MainActivity
 * swaps a restored share for a launch, see plugins/with-x-video.js). The Save screen forgets a share
 * once it has it, so whatever is still there hasn't been opened yet.
 */
function pendingShare(): string {
  return Platform.OS === 'android' ? payloadText().trim() : '';
}

/**
 * The Save screen with the shared link, or with the start of the text when it has no X link. `via=share` tells it
 * the link came from the share sheet, which alone turns on Back to X (docs/DESIGN.md 11.9).
 */
function shareRoute(sharedText: string, now: number): string {
  const text = sharedText.trim();
  if (!text) return '/';
  const parsed = parseInput(text);
  const shared = parsed.kind === 'post' || parsed.kind === 'short_link' ? parsed.matched : text.slice(0, MAX_SHARED_TEXT);
  return `/?shared=${encodeURIComponent(shared)}&at=${now}&via=share`;
}

/**
 * Where a URL the system opened the app with should land; `src/app/+native-intent.tsx` calls this.
 * A share opens the Save screen with the shared link (or, when there's no X link in it, the start
 * of the text, so the screen can say what's wrong). `at` makes sharing the same link again a new
 * navigation. Any other URL passes through to the router unchanged, deep links to the Save screen
 * (`xvideo:///?shared=…`) included, so they carry no `via`. The exception is a share still waiting
 * on Android (see `pendingShare`).
 */
export function routeForSystemPath(path: string, now: number = Date.now()): string {
  if (isIncomingShareUrl(path)) return shareRoute(sharedTextFrom(path), now);
  const pending = pendingShare();
  return pending ? shareRoute(pending, now) : path;
}
