import type { ConfigContext, ExpoConfig } from 'expo/config';

import pkg from './package.json';

/** What the native projects get from the package.json version. */
interface NativeVersions {
  /** x.y.z: iOS CFBundleShortVersionString (the app's and its share extension's), and `Constants.expoConfig.version`. */
  version: string;
  /** The whole version (1.1.0-beta.1): Android versionName, and `extra.releaseVersion` for the app to show. */
  versionName: string;
  /** Android versionCode and iOS CFBundleVersion: 1.4.2 → 1004002, so every final release installs as an update. */
  buildNumber: number;
}

/**
 * The native versions for the package.json version (bumped by `npm run release`): x.y.z, optionally with a
 * prerelease and build metadata, as release.mjs reads it. Minor and patch must stay below 1000, or they would
 * overflow into the next part of the build number.
 *
 * A prerelease is its final release on iOS (1.1.0-beta.1 → 1.1.0), whose short version takes at most three
 * period-separated integers, and it shares its final release's build number on both platforms (1001000).
 * That is enough for the final to install over the beta:
 * - Android refuses an APK only when its versionCode is lower than the installed app's
 *   (INSTALL_FAILED_VERSION_DOWNGRADE); an equal one installs as an update: 1.1.0 over 1.1.0-beta.1, beta.2 over beta.1.
 * - iOS checks build numbers only in App Store Connect and TestFlight. A sideloaded IPA (AltStore, SideStore,
 *   Sideloadly, TrollStore) replaces the installed app with the same bundle ID whatever its CFBundleVersion, as
 *   Xcode does each time it reinstalls the same build.
 * A number of its own would be worse: above 1001000 the final would be a downgrade Android refuses, and below
 * it there is no room left (1000999 is 1.0.999).
 */
function nativeVersions(version: string): NativeVersions {
  const parsed = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/.exec(version);
  if (!parsed) throw new Error(`package.json version "${version}" isn't x.y.z, optionally with -prerelease and +build`);
  const [major, minor, patch] = [parsed[1], parsed[2], parsed[3]].map(Number);
  if (minor > 999 || patch > 999) throw new Error(`package.json version "${version}": minor and patch must stay below 1000`);
  return { version: `${major}.${minor}.${patch}`, versionName: version, buildNumber: major * 1_000_000 + minor * 1_000 + patch };
}

const versions = nativeVersions(pkg.version);

/**
 * Brand colors native surfaces use (splash, adaptive icon); docs/DESIGN.md 13.4. They must equal the theme's
 * canvas colors and brand ink. assets/brand/splash-dark.svg draws its underlay pre-composited onto `splashDark`
 * (#3F4B17), so if `splashDark` changes, recompute that color there and run `npm run brand`.
 */
export const BRAND = {
  splashLight: '#F4F5F7', // colors.light.bg.canvas
  splashDark: '#0A0B0D', // colors.dark.bg.canvas
  adaptiveIconBackground: '#0B0C0F', // brand.ink
} as const;

const BUNDLE_ID = 'com.jyflix.xvideo';

/**
 * The build for Google Play, which .github/workflows/build-android.yml makes with X_DOWNLOADER_STORE=google-play. It's the
 * same app, but it may get its updates only from there, so that's where "Check for updates" leads.
 */
const GOOGLE_PLAY = process.env.X_DOWNLOADER_STORE === 'google-play';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'X Downloader',
  slug: 'x-video',
  description: pkg.description,
  version: versions.version,
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'xvideo',
  userInterfaceStyle: 'automatic',
  githubUrl: pkg.homepage,
  ios: {
    bundleIdentifier: BUNDLE_ID,
    buildNumber: String(versions.buildNumber),
    supportsTablet: true,
    // iOS 18+ home screen appearances (docs/DESIGN.md 13.2). Prebuild flattens the light and tinted icons onto white,
    // so both are opaque; only the dark icon keeps its transparency, and iOS draws its own background behind it.
    icon: {
      light: './assets/images/icon.png',
      dark: './assets/images/icon-dark.png',
      tinted: './assets/images/icon-tinted.png',
    },
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      // Expo's template says false, which relies on the app-level status bar API the iOS 27 SDK no longer offers:
      // the status bar would never change. With true, expo-status-bar and the native-stack status bar options work
      // through the view controllers (docs/DESIGN.md 11.8).
      UIViewControllerBasedStatusBarAppearance: true,
    },
  },
  android: {
    package: BUNDLE_ID,
    version: versions.versionName,
    versionCode: versions.buildNumber,
    adaptiveIcon: {
      backgroundColor: BRAND.adaptiveIconBackground,
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // Keeps what the app remembers (the History, the links it offered, that the tour was seen) out of Android's backups to
    // Google Drive. Android defaults this to true.
    allowBackup: false,
    // Saving only ever writes new files. The app never reads the user's photos, videos or audio.
    blockedPermissions: [
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.READ_MEDIA_VIDEO',
      'android.permission.READ_MEDIA_AUDIO',
      'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
      'android.permission.ACCESS_MEDIA_LOCATION',
      'android.permission.RECORD_AUDIO',
      'android.permission.SYSTEM_ALERT_WINDOW',
      // Connectivity checks only need ACCESS_NETWORK_STATE; nothing reads Wi-Fi details.
      'android.permission.ACCESS_WIFI_STATE',
    ],
  },
  web: {
    output: 'single',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    // Listed first on purpose: mods run in reverse order, so this one sees every other plugin's output.
    './plugins/with-x-video',
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: BRAND.splashLight,
        image: './assets/images/splash-icon.png',
        // The 512 px images are framed for 100 pt; a larger width would upscale them (DESIGN.md 13.4).
        imageWidth: 100,
        dark: {
          backgroundColor: BRAND.splashDark,
          image: './assets/images/splash-icon-dark.png',
        },
      },
    ],
    [
      'expo-sharing',
      {
        ios: {
          enabled: true,
          activationRule: { supportsText: true, supportsWebUrlWithMaxCount: 1 },
        },
        android: {
          enabled: true,
          singleShareMimeTypes: ['text/plain'],
        },
      },
    ],
    [
      'expo-media-library',
      {
        // Add-only access: the app saves into Photos but never reads the library.
        photosPermission: false,
        savePhotosPermission: 'X Downloader saves the videos, GIFs and photos you choose to your library.',
        isAccessMediaLocationEnabled: false,
        granularPermissions: [],
      },
    ],
    [
      'expo-build-properties',
      {
        android: {
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
          // Compressed, the native libraries take 8 MB of the download instead of 25. Android unpacks them once, when it
          // installs the app. Google Play compresses the download by itself, and then nothing has to be unpacked.
          useLegacyPackaging: !GOOGLE_PLAY,
          // The app's code stays uncompressed: it's read at every start.
          enableBundleCompression: false,
        },
      },
    ],
    // No code uses it. Its plugin keeps Android from making the app's screen anew when the phone's language changes.
    'expo-localization',
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    // The web pages the app leads to (src/core/pages.ts): "Known problems" opens the repository's issues.
    repository: pkg.homepage,
    updates: GOOGLE_PLAY ? `https://play.google.com/store/apps/details?id=${BUNDLE_ID}` : `${pkg.homepage}/releases/latest`,
    privacy: `${pkg.homepage}/blob/main/PRIVACY.md`,
    // The version as released (1.1.0-beta.1): `version` above is only x.y.z.
    releaseVersion: versions.versionName,
  },
});
