/**
 * Android's share sheet for a file with text (android/…/ShareWithTextModule.kt). Undefined where the native module
 * isn't built in (iOS, the web preview, tests): iOS shares a file with text through React Native's Share instead.
 *
 * Read from `globalThis.expo.modules`, where Expo installs every native module, rather than through expo-modules-core,
 * so plain-Node tests can import the share service without React Native's runtime.
 */
interface ShareWithTextModule {
  /** Opens the chooser with the file at `contentUri` (a content:// URI the app can grant) and `text` as its caption. */
  shareFile(contentUri: string, mimeType: string, text: string, title: string): Promise<void>;
}

type ExpoGlobal = { expo?: { modules?: Record<string, unknown> } };

export function shareWithTextModule(): ShareWithTextModule | undefined {
  return (globalThis as ExpoGlobal).expo?.modules?.ShareWithText as ShareWithTextModule | undefined;
}
