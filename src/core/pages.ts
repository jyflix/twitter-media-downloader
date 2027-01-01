/**
 * The web pages the app leads to, besides the posts themselves. app.config.ts says where they are (`extra`). Anyone can
 * read them without an account.
 */
import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { Linking } from 'react-native';

function pageOf(name: 'repository' | 'updates' | 'privacy'): string | undefined {
  const url: unknown = Constants.expoConfig?.extra?.[name];
  return typeof url === 'string' ? url : undefined;
}

export const PAGES = {
  /** The app's repository, for Known problems. */
  repository: pageOf('repository'),
  /** Where the app gets its updates: the releases on GitHub, or its page on Google Play. */
  updates: pageOf('updates'),
  /** The privacy policy. */
  privacy: pageOf('privacy'),
} as const;

const GOOGLE_PLAY = 'https://play.google.com/';

/** Opens a page over the app. One on Google Play opens in the Play Store, which can install the update. */
export function openPage(url: string | undefined): void {
  if (url === undefined) return;
  const opened = url.startsWith(GOOGLE_PLAY) ? Linking.openURL(url) : WebBrowser.openBrowserAsync(url);
  opened.catch(() => undefined);
}
