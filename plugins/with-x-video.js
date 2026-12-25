/**
 * Project config plugin for X Downloader (formerly X Video). Everything native that app.config.ts can't express lives
 * here, so `npx expo prebuild --clean` always reproduces the release projects exactly.
 *
 * Android
 *  - Release signing from environment variables / Gradle properties (falls back to the debug key so
 *    local release builds still work; the Release workflow refuses to run without the upload key).
 *  - Optional per-ABI APK splits plus a universal APK (`-Pxvideo.abiSplits=true`), for releases.
 *  - Legacy storage permissions only where they are needed (Android 10 and older); newer versions
 *    save through MediaStore without any permission.
 *  - Drops an empty SEND_MULTIPLE intent filter: the app only accepts shared text (links).
 *  - Android's web view sends Google no usage statistics about the app.
 *  - Keeps the string expo-sharing needs to tell the running app about a share: release builds drop resources nothing
 *    refers to.
 *  - MainActivity ignores an old share when Android restores the task (after the process was killed,
 *    or from Recents), so a link shared hours ago doesn't open again as if it had just been shared.
 *
 * iOS
 *  - The share extension also passes the shared link in its deep link (`xvideo://expo-sharing?text=…`).
 *    The default hand-off goes through an App Group, which some sideloading setups can't provision;
 *    with the link in the URL, sharing from X keeps working either way.
 *  - The share extension is named after the app, so the share sheet shows "X Downloader" rather than the
 *    extension's target name.
 */
const fs = require('node:fs');
const path = require('node:path');
const plist = require('@expo/plist').default;
const {
  AndroidConfig,
  WarningAggregator,
  withAndroidManifest,
  withAppBuildGradle,
  withFinalizedMod,
  withMainActivity,
} = require('expo/config-plugins');

const TAG = 'x-video';
const LEGACY_STORAGE_MAX_SDK = '29';
/** The app's scheme, as expo-sharing's own config plugin writes it to strings.xml. */
const SHARE_SCHEME_STRING = 'share_into_scheme';
const SIGNING_ENV = {
  storeFile: 'XVIDEO_UPLOAD_STORE_FILE',
  storePassword: 'XVIDEO_UPLOAD_STORE_PASSWORD',
  keyAlias: 'XVIDEO_UPLOAD_KEY_ALIAS',
  keyPassword: 'XVIDEO_UPLOAD_KEY_PASSWORD',
};

// ---------------------------------------------------------------------------------------------
// Android: Gradle

const gradleBlock = `    // @generated begin ${TAG}-release (plugins/with-x-video.js)
    signingConfigs {
        release {
            def xvideoSetting = { String name -> System.getenv(name) ?: findProperty(name) }
            def xvideoStoreFile = xvideoSetting('${SIGNING_ENV.storeFile}')
            if (xvideoStoreFile) {
                storeFile file(xvideoStoreFile)
                storePassword xvideoSetting('${SIGNING_ENV.storePassword}')
                keyAlias xvideoSetting('${SIGNING_ENV.keyAlias}')
                keyPassword xvideoSetting('${SIGNING_ENV.keyPassword}')
            }
        }
    }
    splits {
        abi {
            enable((findProperty('xvideo.abiSplits') ?: 'false').toBoolean())
            reset()
            include(*((findProperty('reactNativeArchitectures') ?: 'armeabi-v7a,arm64-v8a,x86,x86_64').split(',').collect { it.trim() }))
            universalApk true
        }
    }
    // @generated end ${TAG}-release
`;

function applyGradle(contents) {
  if (contents.includes(`@generated begin ${TAG}-release`)) return contents;

  // 1. Point the *release* build type at the release signing config (when one is configured).
  const buildTypesAt = contents.indexOf('\n    buildTypes {\n');
  if (buildTypesAt === -1) {
    throw new Error(`[${TAG}] Could not find "buildTypes {" in android/app/build.gradle; update plugins/with-x-video.js.`);
  }
  const releaseAt = contents.indexOf('\n        release {', buildTypesAt);
  const signingAt = releaseAt === -1 ? -1 : contents.indexOf('signingConfig signingConfigs.debug', releaseAt);
  const nextBlockAt = releaseAt === -1 ? -1 : contents.indexOf('\n        }', releaseAt);
  if (releaseAt === -1 || signingAt === -1 || (nextBlockAt !== -1 && signingAt > nextBlockAt)) {
    throw new Error(`[${TAG}] Could not find the release signingConfig in android/app/build.gradle; update plugins/with-x-video.js.`);
  }
  let next = `${contents.slice(0, signingAt)}signingConfig signingConfigs.release.storeFile ? signingConfigs.release : signingConfigs.debug${contents.slice(signingAt + 'signingConfig signingConfigs.debug'.length)}`;

  // 2. Declare the release signing config and ABI splits just before buildTypes.
  const insertAt = next.indexOf('\n    buildTypes {\n') + 1;
  next = `${next.slice(0, insertAt)}${gradleBlock}${next.slice(insertAt)}`;
  return next;
}

const withReleaseGradle = (config) =>
  withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error(`[${TAG}] Expected a Groovy android/app/build.gradle.`);
    }
    mod.modResults.contents = applyGradle(mod.modResults.contents);
    return mod;
  });

// ---------------------------------------------------------------------------------------------
// Android: manifest

const LEGACY_STORAGE = ['android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE'];

function applyManifest(manifest) {
  const permissions = manifest.manifest['uses-permission'] ?? [];
  for (const permission of permissions) {
    const name = permission.$?.['android:name'];
    if (LEGACY_STORAGE.includes(name)) {
      permission.$['android:maxSdkVersion'] = LEGACY_STORAGE_MAX_SDK;
      permission.$['tools:replace'] = 'android:maxSdkVersion';
    }
  }

  // https://developer.android.com/develop/ui/views/layout/webapps/managing-webview#metrics
  const application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest);
  AndroidConfig.Manifest.addMetaDataItemToMainApplication(application, 'android.webkit.WebView.MetricsOptOut', 'true');
  // It would ask Google whether X's page is dangerous, and it opens no other.
  AndroidConfig.Manifest.addMetaDataItemToMainApplication(application, 'android.webkit.WebView.EnableSafeBrowsing', 'false');

  // expo-sharing looks this string up by name, so to the resource shrinker of release builds it's unused. Without it, a link
  // shared while the app is running never arrives. What the manifest refers to is kept.
  AndroidConfig.Manifest.addMetaDataItemToMainApplication(application, `${TAG}.${SHARE_SCHEME_STRING}`, `@string/${SHARE_SCHEME_STRING}`);

  const activity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
  activity['intent-filter'] = (activity['intent-filter'] ?? []).filter((filter) => {
    const actions = (filter.action ?? []).map((action) => action.$?.['android:name']);
    const hasData = (filter.data ?? []).length > 0;
    return !(actions.includes('android.intent.action.SEND_MULTIPLE') && !hasData);
  });
  return manifest;
}

const withManifestTweaks = (config) =>
  withAndroidManifest(config, (mod) => {
    AndroidConfig.Manifest.ensureToolsAvailable(mod.modResults);
    mod.modResults = applyManifest(mod.modResults);
    return mod;
  });

// ---------------------------------------------------------------------------------------------
// Android: MainActivity (shares replayed when a task is restored)
//
// Android brings a task back with the intent that started it: after the process was killed (the
// activity is created again with saved state) and when it's relaunched from Recents
// (FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY). When that intent was a share, expo-sharing's onCreate hook
// would hand the old link to the app as a brand-new share. Swapping it for a plain launch intent
// before super.onCreate opens the app normally instead. In-process recreations aren't affected
// (expo-sharing already turned their intent into a VIEW), and new shares still arrive as fresh
// intents or through onNewIntent. One that comes through onNewIntent while the restored app is
// still starting has no listener yet: routeForSystemPath (src/core/share.ts) picks it up.

const RESTORED_SHARE_TAG = `${TAG}-restored-share`;
/** The template's `onCreate` line, with the body starting on the next line. */
const ON_CREATE = /^([ \t]*)override fun onCreate\(savedInstanceState: Bundle\?\)[ \t]*\{[ \t]*(?:\/\/[^\n]*)?\n/m;
const INTENT_IMPORT = 'import android.content.Intent';
const HAS_INTENT_IMPORT = /^import android\.content\.Intent\s*$/m;

function restoredShareGuard(indent) {
  return [
    `${indent}// @generated begin ${RESTORED_SHARE_TAG} (plugins/with-x-video.js)`,
    `${indent}// A restored task comes back with the intent that started it; don't replay an old share.`,
    `${indent}if ((savedInstanceState != null || (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) &&`,
    `${indent}    (intent.action == Intent.ACTION_SEND || intent.action == Intent.ACTION_SEND_MULTIPLE)) {`,
    `${indent}  intent = Intent(Intent.ACTION_MAIN).setClass(this, MainActivity::class.java)`,
    `${indent}}`,
    `${indent}// @generated end ${RESTORED_SHARE_TAG}`,
    '',
  ].join('\n');
}

function applyMainActivity(contents, language) {
  if (contents.includes(`@generated begin ${RESTORED_SHARE_TAG}`)) return contents;
  if (language !== 'kt') {
    throw new Error(`[${TAG}] Expected a Kotlin MainActivity; update plugins/with-x-video.js.`);
  }
  const onCreate = ON_CREATE.exec(contents);
  if (!onCreate) {
    throw new Error(
      `[${TAG}] Could not find "override fun onCreate(savedInstanceState: Bundle?) {" in MainActivity.kt; update plugins/with-x-video.js.`,
    );
  }

  // 1. The guard goes first in onCreate, before anything reaches super.onCreate (and expo-sharing).
  const bodyAt = onCreate.index + onCreate[0].length;
  let next = `${contents.slice(0, bodyAt)}${restoredShareGuard(`${onCreate[1]}  `)}${contents.slice(bodyAt)}`;

  // 2. Import Intent, next to the other android.* imports when there are any.
  if (!HAS_INTENT_IMPORT.test(next)) {
    const androidImport = /^import android\./m.exec(next);
    const packageLine = /^package [^\n]*\n/m.exec(next);
    const importAt = androidImport ? androidImport.index : packageLine ? packageLine.index + packageLine[0].length : 0;
    next = `${next.slice(0, importAt)}${INTENT_IMPORT}\n${next.slice(importAt)}`;
  }
  return next;
}

const withRestoredShareGuard = (config) =>
  withMainActivity(config, (mod) => {
    mod.modResults.contents = applyMainActivity(mod.modResults.contents, mod.modResults.language);
    return mod;
  });

// ---------------------------------------------------------------------------------------------
// iOS: share extension link fallback

const EXTENSION_DIR = 'expo-sharing-extension';
const EXTENSION_FILE = 'ShareIntoViewController.swift';
const PATCH_MARKER = `// ${TAG}: link fallback`;

function patchShareExtension(source) {
  if (source.includes(PATCH_MARKER)) return source;

  const callSite = '        saveToUserDefaults(payload)\n        openParentApp()';
  const declaration = '  func openParentApp() {\n    guard let url = URL(string: "\\(hostAppScheme)://expo-sharing") else {';
  if (!source.includes(callSite) || !source.includes(declaration)) return null;

  return source
    .replace(
      callSite,
      '        saveToUserDefaults(payload)\n        openParentApp(sharedText: payload.filter { $0.type == .url || $0.type == .text }.map { $0.value }.joined(separator: " "))',
    )
    .replace(
      declaration,
      [
        `  ${PATCH_MARKER}: the shared link also travels in the deep link, so it arrives even when`,
        '  // the App Group hand-off is unavailable (common with sideloaded builds).',
        '  func openParentApp(sharedText: String = "") {',
        '    var components = URLComponents()',
        '    components.scheme = hostAppScheme',
        '    components.host = "expo-sharing"',
        '    let text = String(sharedText.prefix(2000))',
        '    if !text.isEmpty {',
        // src/core/share.ts reads `text` up to the end of the URL, since URLComponents may leave a
        // shared link's own `&` and `=` unescaped: keep it the last query item.
        '      components.queryItems = [URLQueryItem(name: "text", value: text)]',
        '    }',
        '    guard let url = components.url ?? URL(string: "\\(hostAppScheme)://expo-sharing") else {',
      ].join('\n'),
    );
}

const withShareExtensionLinkFallback = (config) =>
  withFinalizedMod(config, [
    'ios',
    async (mod) => {
      const file = path.join(mod.modRequest.platformProjectRoot, EXTENSION_DIR, EXTENSION_FILE);
      if (!fs.existsSync(file)) {
        WarningAggregator.addWarningIOS(TAG, `Share extension not found at ${file}; link fallback not applied.`);
        return mod;
      }
      const patched = patchShareExtension(fs.readFileSync(file, 'utf8'));
      if (patched === null) {
        WarningAggregator.addWarningIOS(
          TAG,
          'expo-sharing changed its share extension; link fallback not applied. Update plugins/with-x-video.js.',
        );
        return mod;
      }
      fs.writeFileSync(file, patched);
      return mod;
    },
  ]);

// ---------------------------------------------------------------------------------------------
// iOS: share extension name
//
// expo-sharing writes CFBundleDisplayName = $(PRODUCT_NAME), which is the target name
// ("expo-sharing-extension"), and the share sheet shows that under the app's icon. Only the display
// name changes: PRODUCT_NAME also names the .appex and the extension's Swift module.

const EXTENSION_INFO_PLIST = 'Info.plist';

/** The extension's Info.plist contents with the app's display name, or null when nothing changes. */
function applyExtensionDisplayName(infoPlist, displayName) {
  if (infoPlist.CFBundleDisplayName === displayName) return null;
  return { ...infoPlist, CFBundleDisplayName: displayName };
}

const withShareExtensionDisplayName = (config) =>
  withFinalizedMod(config, [
    'ios',
    async (mod) => {
      const file = path.join(mod.modRequest.platformProjectRoot, EXTENSION_DIR, EXTENSION_INFO_PLIST);
      if (!fs.existsSync(file)) {
        WarningAggregator.addWarningIOS(TAG, `Share extension Info.plist not found at ${file}; the share sheet keeps the target name.`);
        return mod;
      }
      if (typeof mod.name !== 'string' || !mod.name) {
        WarningAggregator.addWarningIOS(TAG, 'The app config has no name; the share extension keeps its target name.');
        return mod;
      }
      const updated = applyExtensionDisplayName(plist.parse(fs.readFileSync(file, 'utf8')), mod.name);
      if (updated) fs.writeFileSync(file, plist.build(updated));
      return mod;
    },
  ]);

// ---------------------------------------------------------------------------------------------

const withXVideo = (config) => {
  config = withReleaseGradle(config);
  config = withManifestTweaks(config);
  config = withRestoredShareGuard(config);
  config = withShareExtensionLinkFallback(config);
  config = withShareExtensionDisplayName(config);
  return config;
};

module.exports = withXVideo;
module.exports.applyGradle = applyGradle;
module.exports.applyManifest = applyManifest;
module.exports.applyMainActivity = applyMainActivity;
module.exports.patchShareExtension = patchShareExtension;
module.exports.applyExtensionDisplayName = applyExtensionDisplayName;
