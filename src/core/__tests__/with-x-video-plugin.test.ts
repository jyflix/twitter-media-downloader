/**
 * Native configuration: the project's config plugin (plugins/with-x-video.js) and the Android
 * settings in app.config.ts. The plugin is loaded the way Expo CLI loads it, with Node's require.
 */
import type { ConfigContext } from 'expo/config';
import { AndroidConfig } from 'expo/config-plugins';
import { afterEach, describe, expect, it, vi } from 'vitest';

import appConfig from '../../../app.config';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
}: {
  copyFileSync(from: string, to: string): void;
  existsSync(file: string): boolean;
  mkdirSync(directory: string, options: { recursive: true }): void;
  mkdtempSync(prefix: string): string;
  readFileSync(file: string, encoding: 'utf8'): string;
  rmSync(file: string, options: { recursive: true; force: true }): void;
} = nodeRequire('node:fs');
const { tmpdir }: { tmpdir(): string } = nodeRequire('node:os');
const path: { dirname(file: string): string; join(...parts: string[]): string } = nodeRequire('node:path');

type PlistObject = Record<string, unknown>;
interface ModConfig {
  name: string;
  slug: string;
  modRequest?: Record<string, unknown>;
  modResults?: { path: string; language: string; contents: string };
  mods?: Record<string, Record<string, (config: ModConfig) => Promise<ModConfig>>>;
}
type ManifestElement = { $: Record<string, string>; [child: string]: unknown };
type Manifest = { manifest: { 'uses-permission': ManifestElement[]; application: [ManifestElement] } };
interface XVideoPlugin {
  (config: ModConfig): ModConfig;
  applyManifest(manifest: object): Manifest;
  applyMainActivity(contents: string, language: string): string;
  applyExtensionDisplayName(infoPlist: PlistObject, displayName: string): PlistObject | null;
}

const withXVideo: XVideoPlugin = nodeRequire('../../../plugins/with-x-video.js');
const plist: { parse(xml: string): PlistObject } = nodeRequire('@expo/plist').default;
const EXPO_SHARING = path.dirname(nodeRequire.resolve('expo-sharing/package.json'));
/** expo-sharing's own writer for the share extension's Info.plist. */
const createInfoPlistFile: (directory: string, appGroupId: string, scheme: string, activationRule: object) => void = nodeRequire(
  path.join(EXPO_SHARING, 'plugin/build/ios/createInfoPlistFile.js'),
).default;

/** MainActivity.kt as the SDK 58 template and expo-splash-screen generate it. */
const MAIN_ACTIVITY = `package com.jyflix.xvideo
import expo.modules.splashscreen.SplashScreenManager

import android.os.Build
import android.os.Bundle

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Set the theme to AppTheme BEFORE onCreate to support
    // coloring the background, status bar, and navigation bar.
    // This is required for expo-splash-screen.
    // setTheme(R.style.AppTheme);
    // @generated begin expo-splashscreen - expo prebuild (DO NOT MODIFY) sync-f3ff59a738c56c9a6119210cb55f0b613eb8b6af
    SplashScreenManager.registerOnActivity(this)
    // @generated end expo-splashscreen
    super.onCreate(null)
  }

  override fun getMainComponentName(): String = "main"
}
`;

/** The guard as it lands in onCreate (compiled against android.jar when it was written). */
const GUARD = `    // @generated begin x-video-restored-share (plugins/with-x-video.js)
    // A restored task comes back with the intent that started it; don't replay an old share.
    if ((savedInstanceState != null || (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) &&
        (intent.action == Intent.ACTION_SEND || intent.action == Intent.ACTION_SEND_MULTIPLE)) {
      intent = Intent(Intent.ACTION_MAIN).setClass(this, MainActivity::class.java)
    }
    // @generated end x-video-restored-share
`;

const APP = { name: 'X Downloader', slug: 'x-video' };
const projects: string[] = [];

function modRequest(platform: 'android' | 'ios', projectRoot = '/project') {
  return { platform, projectRoot, platformProjectRoot: path.join(projectRoot, platform), introspect: false };
}

/** A prebuilt project with the share extension files expo-sharing writes. */
function iosProject(options: { infoPlist: boolean }): { root: string; infoPlist: string } {
  const root = mkdtempSync(path.join(tmpdir(), 'x-video-plugin-'));
  projects.push(root);
  const extension = path.join(root, 'ios', 'expo-sharing-extension');
  mkdirSync(extension, { recursive: true });
  copyFileSync(
    path.join(EXPO_SHARING, 'plugin/template-files/ios/ShareIntoViewController.swift'),
    path.join(extension, 'ShareIntoViewController.swift'),
  );
  if (options.infoPlist) {
    createInfoPlistFile(extension, 'group.com.jyflix.xvideo', 'xvideo', { supportsText: true, supportsWebUrlWithMaxCount: 1 });
  }
  return { root, infoPlist: path.join(extension, 'Info.plist') };
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const root of projects.splice(0)) rmSync(root, { recursive: true, force: true });
});

const named = (name: string, more: object = {}): ManifestElement => ({ $: { 'android:name': name }, ...more });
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

describe('Android manifest', () => {
  it('asks for storage access on Android 10 and older only', () => {
    const [internet, storage] = withXVideo.applyManifest(generated()).manifest['uses-permission'];
    expect(internet?.$).toEqual({ 'android:name': 'android.permission.INTERNET' });
    expect(storage?.$).toMatchObject({ 'android:maxSdkVersion': '29', 'tools:replace': 'android:maxSdkVersion' });
  });

  it('takes shared links, and not several files at once', () => {
    const { application } = withXVideo.applyManifest(generated()).manifest;
    const names = JSON.stringify(application).match(/android\.intent\.action\.\w+/g);
    expect(names).toEqual(['android.intent.action.MAIN', 'android.intent.action.SEND']);
  });

  /** The value of a `<meta-data>` entry, which must be there once, however often the plugin runs. */
  function metaData(name: string): string | undefined {
    const [application] = withXVideo.applyManifest(withXVideo.applyManifest(generated())).manifest.application;
    const entries = (application['meta-data'] as ManifestElement[]).filter((entry) => entry.$['android:name'] === name);
    expect(entries).toHaveLength(1);
    return entries[0]?.$['android:value'];
  }

  it('keeps Android’s web view from sending statistics about the app, once', () => {
    expect(metaData('android.webkit.WebView.MetricsOptOut')).toBe('true');
    expect(metaData('android.webkit.WebView.EnableSafeBrowsing')).toBe('false');
  });

  it('refers to the string expo-sharing looks up by name, so release builds don’t drop it as unused', () => {
    expect(metaData('x-video.share_into_scheme')).toBe('@string/share_into_scheme');
    // The name is expo-sharing's: its Kotlin code reads it, and its config plugin writes it.
    const kotlin = readFileSync(path.join(EXPO_SHARING, 'android/src/main/java/expo/modules/sharing/ShareIntoUtils.kt'), 'utf8');
    expect(kotlin).toContain('getIdentifier("share_into_scheme", "string", packageName)');
    const writer = readFileSync(path.join(EXPO_SHARING, 'plugin/build/android/withShareIntoSchemeString.js'), 'utf8');
    expect(writer).toContain("name: 'share_into_scheme'");
  });
});

describe('Android MainActivity: restored shares', () => {
  it('swaps a restored share for a plain launch before anything reaches super.onCreate', () => {
    const result = withXVideo.applyMainActivity(MAIN_ACTIVITY, 'kt');
    expect(result).toContain(`  override fun onCreate(savedInstanceState: Bundle?) {\n${GUARD}    // Set the theme`);
    expect(result.indexOf(GUARD)).toBeLessThan(result.indexOf('super.onCreate(null)'));
    expect(result).toContain('import android.content.Intent\nimport android.os.Build\n');
    // Nothing else changes.
    expect(result.replace(GUARD, '').replace('import android.content.Intent\n', '')).toBe(MAIN_ACTIVITY);
  });

  it('is idempotent and reuses an existing Intent import', () => {
    const once = withXVideo.applyMainActivity(MAIN_ACTIVITY, 'kt');
    expect(withXVideo.applyMainActivity(once, 'kt')).toBe(once);
    const withImport = MAIN_ACTIVITY.replace('import android.os.Bundle\n', 'import android.os.Bundle\nimport android.content.Intent\n');
    expect(withXVideo.applyMainActivity(withImport, 'kt').match(/^import android\.content\.Intent$/gm)).toHaveLength(1);
  });

  it("fails the prebuild when MainActivity's onCreate has changed", () => {
    const changed = MAIN_ACTIVITY.replace(
      'override fun onCreate(savedInstanceState: Bundle?) {',
      'override fun onCreate(state: Bundle?) {',
    );
    expect(() => withXVideo.applyMainActivity(changed, 'kt')).toThrow(
      /Could not find "override fun onCreate\(savedInstanceState: Bundle\?\) \{" in MainActivity\.kt/,
    );
    expect(() => withXVideo.applyMainActivity(MAIN_ACTIVITY, 'java')).toThrow(/Expected a Kotlin MainActivity/);
  });

  it('runs as the mainActivity mod', async () => {
    const config = withXVideo({ ...APP });
    const mod = config.mods?.android?.mainActivity;
    expect(mod).toBeTypeOf('function');
    const result = await mod?.({
      ...config,
      modRequest: modRequest('android'),
      modResults: { path: 'MainActivity.kt', language: 'kt', contents: MAIN_ACTIVITY },
    });
    expect(result?.modResults?.contents).toContain(GUARD);
  });
});

describe('iOS share extension name', () => {
  it('shows the app name instead of the target name, and changes nothing else', () => {
    const info = { CFBundleDisplayName: '$(PRODUCT_NAME)', CFBundleName: '$(PRODUCT_NAME)' };
    expect(withXVideo.applyExtensionDisplayName(info, 'X Downloader')).toEqual({
      CFBundleDisplayName: 'X Downloader',
      CFBundleName: '$(PRODUCT_NAME)',
    });
    expect(withXVideo.applyExtensionDisplayName({ CFBundleDisplayName: 'X Downloader' }, 'X Downloader')).toBeNull();
  });

  it('renames the Info.plist that expo-sharing wrote, once every other mod has run', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { root, infoPlist } = iosProject({ infoPlist: true });
    const written = plist.parse(readFileSync(infoPlist, 'utf8'));
    expect(written.CFBundleDisplayName).toBe('$(PRODUCT_NAME)');

    const config = withXVideo({ ...APP });
    await config.mods?.ios?.finalized?.({ ...config, modRequest: modRequest('ios', root) });

    expect(plist.parse(readFileSync(infoPlist, 'utf8'))).toEqual({ ...written, CFBundleDisplayName: 'X Downloader' });
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns when the share extension has no Info.plist', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { root, infoPlist } = iosProject({ infoPlist: false });
    const config = withXVideo({ ...APP });
    await config.mods?.ios?.finalized?.({ ...config, modRequest: modRequest('ios', root) });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Share extension Info.plist not found'));
    expect(existsSync(infoPlist)).toBe(false);
  });
});

describe('app.config.ts', () => {
  it('keeps app data out of Android backups', () => {
    const config = appConfig({ config: {} } as ConfigContext);
    const manifest: AndroidConfig.Manifest.AndroidManifest = {
      manifest: {
        $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
        queries: [],
        application: [{ $: { 'android:name': '.MainApplication' } }],
      },
    };
    // The same step prebuild runs to write android:allowBackup, which defaults to true.
    AndroidConfig.AllowBackup.setAllowBackup(config, manifest);
    expect(manifest.manifest.application?.[0].$['android:allowBackup']).toBe('false');
  });
});
