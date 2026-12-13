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
import { getSharedPayloads, shareAsync } from 'expo-sharing';
import { Platform, Share } from 'react-native';

import type { MediaType } from '@/engine';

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

const SHARE_URL = /^[a-z][a-z0-9+.-]*:\/\/expo-sharing(?=[/?#]|$)/i;

export function isIncomingShareUrl(url: string): boolean {
  return SHARE_URL.test(url);
}

/** The text or link shared with the app, given the URL the share opened it with. */
export function sharedTextFrom(url: string): string {
  const query = url.split('#')[0].split('?')[1];
  if (query) {
    for (const part of query.split('&')) {
      const [name, value = ''] = part.split('=');
      if (name === 'text' && value) {
        try {
          return decodeURIComponent(value.replace(/\+/g, ' '));
        } catch {
          return value;
        }
      }
    }
  }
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
