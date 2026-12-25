# Releasing

GitHub Actions builds and publishes a release when a `v*` tag is pushed. Each one has:

- `Downloader-<version>-android-arm64-v8a.apk`, for almost every phone
- `Downloader-<version>-android-armeabi-v7a.apk`, for older 32-bit phones
- `Downloader-<version>-android-universal.apk`, for both, and bigger
- `Downloader-<version>-ios-unsigned.ipa`, the [iPhone app](#the-iphone-app)
- `SHA256SUMS.txt`
- notes from the matching section of `CHANGELOG.md`, and how to download and install the app

## Once: the signing key

Android installs an update only if it's signed with the same key as the app it replaces. So every release is signed with
one key, which you keep forever. In a clone of the repository:

```bash
./scripts/create-android-keystore.sh
```

It creates `downloader-upload.jks`. When the [GitHub CLI](https://cli.github.com) is signed in as the repository's owner, it
also stores the key in the repository's secrets; otherwise it says what to do. Run again, it stores the same key once more.
Back up the key file and its password somewhere safe.
Never commit them, and don't lose them: without the key, everyone would have to uninstall the app to get the next
version.

A release stops if the secrets are missing, because an APK without your key would carry React Native's debug key. That
one is the same in every project, so anyone could sign a fake "update" with it. Test builds from ordinary pushes do use
it, and don't need the secrets. An app installed from a test build has to be uninstalled once before the first real
release.

## Every release

The first one, 1.0.0, goes a little differently: see [The first release](#the-first-release).

1. `CHANGELOG.md` needs notes under `## [Unreleased]`.
2. Check that posts load. `npm run check:x` looks up real ones from your computer (once before: `npx playwright install
   chromium`). To try the apps themselves, run the **CI** workflow from the Actions tab with its emulator and simulator
   options. The iPhone's check takes about an hour.
3. When the workflows or the native side have changed, rehearse: run the **Release** workflow from the Actions tab and leave
   its tag empty. It does everything a release does, but signs the APKs with a key it throws away, and publishes nothing.
   The files stay in the run: all of them together (`rehearsal`) for three days, and the apps for two weeks.
4. Make the release:

   ```bash
   npm run release -- patch   # or minor, or major; --dry-run shows what would happen
   git push --follow-tags
   ```

   This raises the version in `package.json`, gives the notes a version and a date, commits `chore(release): vX.Y.Z` and
   tags it. The **Release** workflow does the rest: it checks that the tag fits the version, runs the lint, the types and
   the tests, builds both apps and publishes them. If a file is missing it publishes nothing.

The message of the commit that gets the tag must not contain `[skip ci]`: GitHub then ignores the tag as well, without a
word. If no **Release** run shows up in the Actions tab, start that workflow by hand with the tag.

If a build fails because of a runner or the network, use **Re-run failed jobs**. A publish job that was cut off can be run
again too: it uploads everything once more, and publishes a release that was left as a draft. A problem in the code needs
a new version.

To build a release again, run the **Release** workflow from the Actions tab with its tag. The files are replaced in place.
Without the iPhone option it does without the IPA, in case only that build is broken.

### The iPhone app

It needs a Mac, which GitHub Actions has. That's free for a public repository; a private one pays ten times as much for it as
for Linux.

The IPA is built without signing, and then gets ad-hoc signatures with the app's entitlements (the app group that the share
extension uses). AltStore, SideStore and Sideloadly sign it again with the user's own Apple ID; TrollStore installs it as
it is.

### Coming in 2027: registering with Google

Google wants Android to install only apps whose developer it knows. Since September 2026 that holds for apps from certain
app stores in four countries. In 2027 it's meant to hold everywhere, and for APKs from a website too: without a
registration, people then have to go through a one-time setup with a day's wait before they can install Downloader. The
registration takes proof of who you are (an ID and your address), the package name (`com.jyflix.xvideo`), the SHA-256
fingerprint of the signing key, which the Release workflow prints under "Check signatures", and an APK signed with that
key. See [Android developer verification](https://developer.android.com/developer-verification/guides).

### Prereleases

`npm run release` only makes final versions. For a test release, set the version and the changelog by hand:

```bash
npm version 1.1.0-beta.1 --no-git-tag-version   # updates package.json and package-lock.json
# In CHANGELOG.md, move the notes from "## [Unreleased]" into "## [1.1.0-beta.1] - <date>". Then:
git commit -am "chore(release): v1.1.0-beta.1"
git tag -a v1.1.0-beta.1 -m "Downloader 1.1.0-beta.1"
git push --follow-tags
```

The workflow publishes it as a prerelease. Afterwards, with new notes under `## [Unreleased]`,
`npm run release -- patch` (or `minor`, or `1.1.0`) cuts the final `1.1.0`, as `npm version` would; `major` gives
`2.0.0`.

### The first release

`package.json` already says `1.0.0`, and `CHANGELOG.md` has its `## [1.0.0]` section. So leave out steps 1 and 4 above:
`npm run release` would refuse, or make a 1.0.1. With [the signing key](#once-the-signing-key) stored, and after steps 2
and 3:

1. On GitHub, turn on **Settings → Advanced Security → Private vulnerability reporting**. `SECURITY.md` sends people there.
2. Put today's date into the line `## [1.0.0] - …` of `CHANGELOG.md`. Then:

   ```bash
   git commit -am "chore(release): v1.0.0"
   git tag -a v1.0.0 -m "Downloader 1.0.0"
   git push --follow-tags
   ```

3. When the **Release** run is done, uninstall the test build from your phone, then install the app from the release page.
   It's signed with another key, so Android doesn't put it over the test build.

## Versions and build numbers

The version in `package.json` is the single source of truth. `app.config.ts` derives the Android `versionCode` and the
iOS `CFBundleVersion` from it (`1.4.2` → `1004002`), so every release installs as an update. Minor and patch numbers
must stay below 1000; `app.config.ts` refuses anything else, so every `expo` command fails with that message.

A prerelease such as `1.1.0-beta.1` gets its final release's build number (`1001000`), so the final installs over the
beta. iOS shows `1.1.0` (the app, the share extension and `Constants.expoConfig.version`), because a short version
string can only hold numbers. Android's `versionName` and `extra.releaseVersion` keep the full `1.1.0-beta.1`.
