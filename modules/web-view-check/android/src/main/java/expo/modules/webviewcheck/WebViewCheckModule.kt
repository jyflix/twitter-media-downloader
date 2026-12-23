package expo.modules.webviewcheck

import android.webkit.CookieManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Whether Android can make a web view right now. Web views come from another app, "Android System WebView" or Chrome,
 * which can be turned off, missing, or in the middle of an update. Making one then throws where React Native can't catch
 * it, and the app closes. (`PackageManager.FEATURE_WEBVIEW` doesn't tell: it stays true.)
 */
class WebViewCheckModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("WebViewCheck")

    // Asking for the cookie manager loads the same provider as `WebView(context)` does, without making a view. Once it's
    // loaded it stays, so a web view made after a yes can't fail for lack of it. Runs off the main thread.
    AsyncFunction("canMakeWebView") {
      runCatching { CookieManager.getInstance() }.isSuccess
    }
  }
}
