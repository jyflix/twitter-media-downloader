/**
 * Whether Android can make a web view right now (WebViewCheckModule.kt says why it might not). Undefined where the native
 * module isn't built in: iOS, which always can, the web preview and tests.
 *
 * Read from `globalThis.expo.modules`, as in ../share-with-text.
 */
interface WebViewCheckModule {
  canMakeWebView(): Promise<boolean>;
}

type ExpoGlobal = { expo?: { modules?: Record<string, unknown> } };

export function webViewCheckModule(): WebViewCheckModule | undefined {
  return (globalThis as ExpoGlobal).expo?.modules?.WebViewCheck as WebViewCheckModule | undefined;
}
