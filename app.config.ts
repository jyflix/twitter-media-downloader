import type { ConfigContext, ExpoConfig } from 'expo/config';

import pkg from './package.json';

/**
 * App config. The version comes from package.json (bumped by `npm run release`); build numbers are
 * derived from it so every release is monotonically increasing on both platforms:
 *   1.4.2 → 1004002 (Android versionCode and iOS CFBundleVersion).
 */
const [major = 0, minor = 0, patch = 0] = pkg.version
  .split('-')[0]
  .split('.')
  .map((part) => Number.parseInt(part, 10) || 0);
const buildNumber = major * 1_000_000 + minor * 1_000 + patch;

/** Brand colors used by native surfaces (splash, adaptive icon). Keep in sync with src/theme. */
const BRAND = {
  splashLight: '#FFFFFF',
  splashDark: '#000000',
  adaptiveIconBackground: '#000000',
};

const BUNDLE_ID = 'com.jyflix.xvideo';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'X Video',
  slug: 'x-video',
  description: pkg.description,
  version: pkg.version,
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'xvideo',
  userInterfaceStyle: 'automatic',
  githubUrl: 'https://github.com/jyflix/x-insta-video-downloader',
  ios: {
    bundleIdentifier: BUNDLE_ID,
    buildNumber: String(buildNumber),
    supportsTablet: true,
    icon: './assets/images/icon.png',
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: BUNDLE_ID,
    versionCode: buildNumber,
    adaptiveIcon: {
      backgroundColor: BRAND.adaptiveIconBackground,
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // Keeps the Library (history and kept copies) out of Google Drive backups; Android defaults this to true.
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
        imageWidth: 96,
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
        savePhotosPermission: 'X Video saves the videos, GIFs and photos you choose to your library.',
        isAccessMediaLocationEnabled: false,
        granularPermissions: [],
      },
    ],
    ['expo-video', { supportsBackgroundPlayback: false, supportsPictureInPicture: false }],
    [
      'expo-build-properties',
      {
        android: {
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
          enableBundleCompression: false,
        },
      },
    ],
    'expo-localization',
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    repository: 'https://github.com/jyflix/x-insta-video-downloader',
  },
});
