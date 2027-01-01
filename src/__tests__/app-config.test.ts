/**
 * app.config.ts: the versions and build numbers it derives from package.json, checked through the steps prebuild
 * runs to write them into Info.plist and build.gradle; and the packages its config plugins load.
 */
import type { ConfigContext, ExpoConfig } from 'expo/config';
import { AndroidConfig, IOSConfig } from 'expo/config-plugins';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const fs: { readdirSync(directory: string): string[]; readFileSync(file: string, encoding: 'utf8'): string } = nodeRequire('node:fs');
const path: { dirname(file: string): string; join(...parts: string[]): string } = nodeRequire('node:path');
const { builtinModules }: { builtinModules: string[] } = nodeRequire('node:module');

const ROOT = path.dirname(nodeRequire.resolve('../../package.json'));

/** The app config of a project whose package.json says `version`. */
async function configFor(version: string): Promise<ExpoConfig> {
  vi.resetModules();
  vi.doMock('../../package.json', () => ({
    default: { description: 'X Downloader', homepage: 'https://github.com/someone/app', version },
  }));
  const { default: appConfig } = await import('../../app.config');
  return appConfig({ config: {} } as ConfigContext);
}

/** What a build of `config` says about its version, where users and installers read it. */
function versionsOf(config: ExpoConfig) {
  const infoPlist = IOSConfig.Version.setBuildNumber(config, IOSConfig.Version.setVersion(config, {}));
  const gradle = AndroidConfig.Version.setVersionCode(
    config,
    AndroidConfig.Version.setVersionName(config, 'versionCode 1\nversionName "1.0"'),
  );
  return {
    iosVersion: infoPlist.CFBundleShortVersionString,
    iosBuild: infoPlist.CFBundleVersion,
    // expo-sharing gives the share extension the root version (MARKETING_VERSION = config.version), and Apple wants
    // an extension's version to match its app's.
    shareExtensionVersion: config.version,
    androidVersionName: /versionName "(.*)"/.exec(gradle)?.[1],
    androidVersionCode: Number(/versionCode (\d+)/.exec(gradle)?.[1]),
    // For the details the crash screen copies: Constants.expoConfig.extra.releaseVersion.
    releaseVersion: config.extra?.releaseVersion,
  };
}

afterEach(() => {
  vi.doUnmock('../../package.json');
});

describe('app.config.ts versions', () => {
  it('pack a final version into the build number', async () => {
    expect(versionsOf(await configFor('1.4.2'))).toEqual({
      iosVersion: '1.4.2',
      iosBuild: '1004002',
      shareExtensionVersion: '1.4.2',
      androidVersionName: '1.4.2',
      androidVersionCode: 1004002,
      releaseVersion: '1.4.2',
    });
  });

  it("give a prerelease its final release's iOS version and build number, and its full name elsewhere", async () => {
    expect(versionsOf(await configFor('1.1.0-beta.1'))).toEqual({
      // CFBundleShortVersionString takes at most three period-separated integers.
      iosVersion: '1.1.0',
      iosBuild: '1001000',
      shareExtensionVersion: '1.1.0',
      androidVersionName: '1.1.0-beta.1',
      androidVersionCode: 1001000,
      releaseVersion: '1.1.0-beta.1',
    });
    expect(versionsOf(await configFor('2.0.0-rc.1+build.5'))).toMatchObject({
      iosVersion: '2.0.0',
      iosBuild: '2000000',
      androidVersionName: '2.0.0-rc.1+build.5',
      androidVersionCode: 2000000,
    });
  });

  it('never make an update look older than the build it installs over', async () => {
    // Android refuses only a lower versionCode: each of these must install over the one before it.
    const releases = ['1.0.0', '1.0.1-beta.1', '1.0.1', '1.0.999', '1.1.0-beta.1', '1.1.0-beta.2', '1.1.0', '2.0.0-rc.1', '2.0.0'];
    const codes: number[] = [];
    for (const release of releases) codes.push(versionsOf(await configFor(release)).androidVersionCode);
    for (let i = 1; i < codes.length; i++) expect(codes[i], `${releases[i]} after ${releases[i - 1]}`).toBeGreaterThanOrEqual(codes[i - 1]);
    // And a final release always gets a number no earlier final release had.
    const finals = codes.filter((_, i) => !releases[i].includes('-'));
    expect(new Set(finals).size).toBe(finals.length);
  });

  it.each(['1.0', '1.0.0.0', 'v1.0.0', '1.0.0-', '1.x.0', '1.0.0 ', ''])('refuse the version "%s"', async (version) => {
    await expect(configFor(version)).rejects.toThrow(`package.json version "${version}"`);
  });

  it.each(['1.1000.0', '1.0.1000'])('refuse %s: its minor or patch would overflow in the build number', async (version) => {
    await expect(configFor(version)).rejects.toThrow('below 1000');
  });
});

describe('the build for Google Play', () => {
  const buildProperties = (config: ExpoConfig) => {
    const plugin = config.plugins?.find((entry) => Array.isArray(entry) && entry[0] === 'expo-build-properties');
    const [, properties] = plugin as [string, { android: { useLegacyPackaging: boolean } }];
    return properties.android;
  };

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('gets its updates from there, as its rules demand, and every other build from GitHub', async () => {
    vi.stubEnv('X_DOWNLOADER_STORE', '');
    const github = await configFor('1.4.2');
    expect(github.extra?.updates).toBe('https://github.com/someone/app/releases/latest');
    vi.stubEnv('X_DOWNLOADER_STORE', 'google-play');
    const play = await configFor('1.4.2');
    expect(play.extra?.updates).toBe('https://play.google.com/store/apps/details?id=com.jyflix.xvideo');
    // The rest is the same app.
    const { updates: _github, ...rest } = github.extra ?? {};
    expect(play.extra).toEqual({ ...rest, updates: play.extra?.updates });
    expect({ ...play, extra: undefined, plugins: undefined }).toEqual({ ...github, extra: undefined, plugins: undefined });
  });

  it('leaves the native libraries as they are, which Google Play compresses for the download itself', async () => {
    vi.stubEnv('X_DOWNLOADER_STORE', '');
    expect(buildProperties(await configFor('1.4.2')).useLegacyPackaging).toBe(true);
    vi.stubEnv('X_DOWNLOADER_STORE', 'google-play');
    expect(buildProperties(await configFor('1.4.2')).useLegacyPackaging).toBe(false);
  });

  it('is made by the workflow with the name that app.config.ts looks for', () => {
    const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/build-android.yml'), 'utf8');
    expect(workflow).toMatch(/^ +X_DOWNLOADER_STORE: .* inputs\.google-play && 'google-play' /m);
  });
});

describe('the privacy policy', () => {
  it('is a page of the repository that exists', async () => {
    const { extra } = await configFor('1.4.2');
    expect(extra?.privacy).toBe('https://github.com/someone/app/blob/main/PRIVACY.md');
    expect(fs.readFileSync(path.join(ROOT, 'PRIVACY.md'), 'utf8')).toMatch(/^# Privacy policy for X Downloader\n/);
  });
});

describe('the config plugins', () => {
  /** The packages `file` loads with require(): 'expo/config-plugins' is the package 'expo'. */
  function packagesRequiredBy(file: string): string[] {
    const ids = [...fs.readFileSync(file, 'utf8').matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)].map(([, id]) => id);
    return ids
      .filter((id) => !id.startsWith('.') && !id.startsWith('node:') && !builtinModules.includes(id))
      .map((id) =>
        id
          .split('/')
          .slice(0, id.startsWith('@') ? 2 : 1)
          .join('/'),
      );
  }

  it('load only packages that package.json declares, not ones that happen to be hoisted', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as Record<string, Record<string, string> | undefined>;
    const declared = new Set([...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})]);
    const plugins = fs.readdirSync(path.join(ROOT, 'plugins')).filter((name) => name.endsWith('.js'));
    const required = plugins.flatMap((name) => packagesRequiredBy(path.join(ROOT, 'plugins', name)));

    // The scan works: the plugin edits the share extension's Info.plist with @expo/plist.
    expect(required).toContain('@expo/plist');
    expect(required.filter((name) => !declared.has(name))).toEqual([]);
  });
});
