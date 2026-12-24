/**
 * Draws the web pages the engine has open (src/core/hidden-pages.ts) where nobody sees them: in a transparent 1 × 1 pt
 * view that takes no touches and is hidden from screen readers. Usually none is open, and nothing is drawn.
 *
 * Each page gets a web view of its own, which remembers nothing (no cookies, storage or cache), stays on the sites it was
 * opened for, and is gone as soon as the page has answered.
 */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { type OpenedPage, startDrawingPages, useHiddenPages } from '@/core/hidden-pages';

export function HiddenPages() {
  const pages = useHiddenPages((state) => state.pages);
  useEffect(startDrawingPages, []);
  if (pages.length === 0) return null;
  return (
    <View aria-hidden pointerEvents="none" style={styles.hidden}>
      {pages.map((page) => (
        <HiddenPage key={page.key} page={page} />
      ))}
    </View>
  );
}

/** "https://platform.twitter.com" of any address there. */
const siteOf = (url: string) => /^https:\/\/[^/?#]+/.exec(url)?.[0] ?? url;

function HiddenPage({ page }: { page: OpenedPage }) {
  /** Refuses any other site. The web view says nothing when it's refused, so the page would only time out. */
  const stayOnSite = ({ url, isTopFrame }: ShouldStartLoadRequest): boolean => {
    const allowed = url === 'about:blank' || page.sites.includes(siteOf(url));
    // Only iOS asks about frames inside the page as well, and says so.
    if (!allowed && isTopFrame !== false) page.fail(`forwarded to ${siteOf(url)}`);
    return allowed;
  };
  return (
    <WebView
      source={{ uri: page.url }}
      style={styles.page}
      // Before the page's own scripts. Android can be late with that, or skip it, so once more when the page has loaded:
      // the script is made to run twice, and starts the page over when it came too late.
      injectedJavaScriptBeforeContentLoaded={page.script}
      injectedJavaScript={page.script}
      onMessage={({ nativeEvent }) => page.answer(nativeEvent.data)}
      onError={({ nativeEvent }) => page.fail(nativeEvent.description)}
      onHttpError={({ nativeEvent }) => page.fail(`HTTP ${nativeEvent.statusCode}`)}
      onRenderProcessGone={() => page.fail('the web view stopped')}
      onContentProcessDidTerminate={() => page.fail('the web view stopped')}
      // Every address passes `originWhitelist`, or the web view would open the others in the phone's browser.
      originWhitelist={['*']}
      onShouldStartLoadWithRequest={stayOnSite}
      setSupportMultipleWindows={false}
      incognito
      cacheEnabled={false}
      thirdPartyCookiesEnabled={false}
      domStorageEnabled={false}
      saveFormDataDisabled
      // iOS would check the address against a list of dangerous sites. Android's is off for the whole app
      // (plugins/with-x-video.js).
      fraudulentWebsiteWarningEnabled={false}
      // Nothing to see, so no GPU surface either: that's the part of Android's web view that can crash an app.
      androidLayerType="software"
      webviewDebuggingEnabled={false}
    />
  );
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', top: 0, left: 0, width: 1, height: 1, opacity: 0, overflow: 'hidden' },
  page: { flex: 1, backgroundColor: 'transparent' },
});
