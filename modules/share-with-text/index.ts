/**
 * Android's share sheet for a file together with a text (ShareWithTextModule.kt). Undefined where the native module isn't
 * built in: iOS, which shares both through React Native's Share, the web preview and tests.
 *
 * Expo puts every native module on `globalThis.expo.modules`. Read from there rather than through expo-modules-core, so
 * tests in plain Node can import the share service without React Native's runtime.
 */
interface ShareWithTextModule {
  /** Opens the chooser with the file at `contentUri` (a content:// URI the app can grant) and `text` as its caption. */
  shareFile(contentUri: string, mimeType: string, text: string, title: string): Promise<void>;
}

type ExpoGlobal = { expo?: { modules?: Record<string, unknown> } };

export function shareWithTextModule(): ShareWithTextModule | undefined {
  return (globalThis as ExpoGlobal).expo?.modules?.ShareWithText as ShareWithTextModule | undefined;
}
