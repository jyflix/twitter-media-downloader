/**
 * Project config plugin for X Video. Everything native that app.config.ts can't express lives here,
 * so `npx expo prebuild --clean` always reproduces the release projects exactly.
 *
 * Android
 *  - Release signing from environment variables / Gradle properties (falls back to the debug key so
 *    local release builds still work; the Release workflow refuses to run without the upload key).
 *  - Optional per-ABI APK splits plus a universal APK (`-Pxvideo.abiSplits=true`), for releases.
 *  - Legacy storage permissions only where they are needed (Android 9 and older); newer versions
 *    save through MediaStore without any permission.
 *  - Drops an empty SEND_MULTIPLE intent filter: the app only accepts shared text (links).
 *
 * iOS
 *  - The share extension also passes the shared link in its deep link (`xvideo://expo-sharing?text=…`).
 *    The default hand-off goes through an App Group, which some sideloading setups can't provision;
 *    with the link in the URL, sharing from X keeps working either way.
 */
const fs = require('node:fs');
const path = require('node:path');
const { AndroidConfig, WarningAggregator, withAndroidManifest, withAppBuildGradle, withFinalizedMod } = require('expo/config-plugins');

const TAG = 'x-video';
const LEGACY_STORAGE_MAX_SDK = '29';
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

const withXVideo = (config) => {
  config = withReleaseGradle(config);
  config = withManifestTweaks(config);
  config = withShareExtensionLinkFallback(config);
  return config;
};

module.exports = withXVideo;
module.exports.applyGradle = applyGradle;
module.exports.applyManifest = applyManifest;
module.exports.patchShareExtension = patchShareExtension;
