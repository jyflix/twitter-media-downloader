/** What plugins/with-x-video.js does to Android's manifest. */
import { describe, expect, it } from 'vitest';

// The plugin is CommonJS, and the app's TypeScript program has no Node types.
const { applyManifest } = (require as NodeRequire)('../../plugins/with-x-video.js') as { applyManifest: (manifest: object) => Manifest };

type Element = { $: Record<string, string>; [child: string]: unknown };
type Manifest = { manifest: { 'uses-permission': Element[]; application: [Element] } };

const named = (name: string, more: object = {}): Element => ({ $: { 'android:name': name }, ...more });
const filter = (action: string, more: object = {}) => ({ action: [named(action)], ...more });

/** The parts of a generated manifest the plugin looks at. */
const generated = () => ({
  manifest: {
    $: {},
    'uses-permission': [named('android.permission.INTERNET'), named('android.permission.WRITE_EXTERNAL_STORAGE')],
    application: [
      named('.MainApplication', {
        activity: [
          named('.MainActivity', {
            'intent-filter': [
              filter('android.intent.action.MAIN', { category: [named('android.intent.category.LAUNCHER')] }),
              filter('android.intent.action.SEND', { data: [{ $: { 'android:mimeType': 'text/plain' } }] }),
              filter('android.intent.action.SEND_MULTIPLE'),
            ],
          }),
        ],
      }),
    ],
  },
});

describe('applyManifest', () => {
  it('asks for storage access on Android 10 and older only', () => {
    const [internet, storage] = applyManifest(generated()).manifest['uses-permission'];
    expect(internet?.$).toEqual({ 'android:name': 'android.permission.INTERNET' });
    expect(storage?.$).toMatchObject({ 'android:maxSdkVersion': '29', 'tools:replace': 'android:maxSdkVersion' });
  });

  it('takes shared links, and not several files at once', () => {
    const { application } = applyManifest(generated()).manifest;
    const names = JSON.stringify(application).match(/android\.intent\.action\.\w+/g);
    expect(names).toEqual(['android.intent.action.MAIN', 'android.intent.action.SEND']);
  });

  it('keeps Android’s web view from sending statistics about the app, once', () => {
    const [application] = applyManifest(applyManifest(generated())).manifest.application;
    expect(application['meta-data']).toEqual([{ $: { 'android:name': 'android.webkit.WebView.MetricsOptOut', 'android:value': 'true' } }]);
  });
});
