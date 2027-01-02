# Releasing

GitHub Actions builds and publishes a release when a version tag such as `v1.2.3` is pushed. Each one has:

- `X-Downloader-<version>-android-arm64-v8a.apk`, for almost every phone
- `X-Downloader-<version>-android-armeabi-v7a.apk`, for older 32-bit phones
- `X-Downloader-<version>-android-universal.apk`, for both, and bigger
- `X-Downloader-<version>-ios-unsigned.ipa`, the [iPhone app](#the-iphone-app)
- `SHA256SUMS.txt`
- notes from the matching section of `CHANGELOG.md`, and how to download and install the app

The same run also makes the bundle for [Google Play](#google-play). That one isn't part of the release.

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
it, and don't need the secrets. An app installed from a test build has to be uninstalled once before a release can be
installed.

## Every release

1. `CHANGELOG.md` needs notes under `## [Unreleased]`.
2. Check that posts load. `npm run check:x` looks up real ones from your computer (once before: `npx playwright install
   chromium`). To try the apps themselves, run the **CI** workflow from the Actions tab with its emulator and simulator
   options. The iPhone's check takes about an hour.
3. When the workflows or the native side have changed, rehearse: run the **Release** workflow from the Actions tab and leave
   its tag empty. It does everything a release does, but signs the Android app with a key it throws away, and publishes
   nothing. The files stay in the run: all of them together (`rehearsal`) for three days, and the apps for two weeks. The
   bundle for Google Play (`google-play-rehearsal`) stays for three days as well. Never upload that one.
4. Make the release:

   ```bash
   npm run release -- patch   # or minor, or major; --dry-run shows what would happen
   git push --follow-tags --atomic
   ```

   This raises the version in `package.json`, gives the notes a version and a date, commits `chore(release): vX.Y.Z` and
   tags it. The **Release** workflow does the rest: it checks that the tag fits the version, runs the lint, the types and
   the tests, builds both apps and publishes them. If a file is missing it publishes nothing.

   With `--atomic`, GitHub takes the commit and the tag together or not at all. Without it, the tag would arrive even when
   `main` has commits your clone doesn't know, and the release would lack them. If GitHub refuses, undo the release commit
   and its tag (`git tag -d vX.Y.Z && git reset --hard HEAD~1`), get the new commits (`git pull --rebase`) and run
   `npm run release` again.

The message of the commit that gets the tag must not contain `[skip ci]`: GitHub then ignores the tag as well, without a
word. If no **Release** run shows up in the Actions tab, start that workflow by hand with the tag.

If a build fails because of a runner or the network, use **Re-run failed jobs**. A publish job that was cut off can be run
again too: it uploads everything once more, and publishes a release that was left as a draft. A problem in the code needs
a new version.

To build a release again, run the **Release** workflow from the Actions tab with its tag. The files are replaced in place.
Without the iPhone option it does without the IPA, in case only that build is broken. Leave the option on when the release
already has an IPA: that file would stay, but without its checksum and its place in the notes. Two versions need their own
workflow: 1.0.0 still has the app's old name, Downloader, and 1.0.1 knows nothing of Google Play, so that job would fail,
though the release is made. For those, also choose the tag under **Use workflow from**.

### The iPhone app

It needs a Mac, which GitHub Actions has. That's free for a public repository; a private one pays ten times as much for it as
for Linux.

The IPA is built without signing, and then gets ad-hoc signatures with the app's entitlements (the app group that the share
extension uses). AltStore, SideStore and Sideloadly sign it again with the user's own Apple ID; TrollStore installs it as
it is.

### Google Play

Google Play takes the app as a bundle (`.aab`), from which it makes the right APK for each phone. The **Release** workflow
builds it next to the APKs (`google-play` among the run's artifacts, kept for 90 days). It's the same app, with one
difference: **Check for updates** leads to its page on Google Play, because Google's rules allow no other way to update.

The first time, in the [Play Console](https://play.google.com/console):

1. Create the app. Leave the choice for app signing as it is: Google then signs what people install with a key of its own,
   and your key (above) only proves that a bundle comes from you. So the app from Google Play and the one from GitHub don't
   update each other. Whoever changes from one to the other uninstalls the first, and keeps the saved files but not the
   history.
2. Fill in the store page and the forms under **App content**. The privacy policy is
   `https://github.com/jyflix/twitter-media-downloader/blob/main/PRIVACY.md`.
3. Download `google-play` from the run of a release. It's a ZIP file with the bundle (`.aab`) in it. Upload that under
   **Test and release**. Its key is the only one Google Play accepts from then on.
4. A personal developer account made after November 13, 2023 can't publish right away: Google first wants
   [a closed test](https://support.google.com/googleplay/android-developer/answer/14151465) with at least 12 testers, who
   take part for 14 days in a row. Then **Apply for production** in the Dashboard.
5. Once the app is listed, say so in the README, which sends everyone to the releases here, and add Google Play to the
   answers in `.github/ISSUE_TEMPLATE/bug_report.yml`.

For every later version: make the release as above, download `google-play` from its run and upload it. Google Play takes
each version only once, and only if it's higher than the last one, which `npm run release` takes care of. Prereleases have
no bundle, because they share the number of their final release. Test with final versions there.

### Coming in 2027: registering with Google

Google wants Android to install only apps whose developer it knows. Since September 2026 that holds for apps from
certain app stores in four countries. In 2027 it's meant to hold everywhere, and for APKs from a website too: without a
registration, people then have to go through a one-time setup with a day's wait before they can install X Downloader.
The registration takes proof of who you are (an ID and your address), the package name (`com.jyflix.xvideo`), the
SHA-256 fingerprint of the signing key, which the Release workflow prints under "Check signatures", and an APK signed
with that key, with a small file from Google in its assets. An app on Google Play is registered by itself, but the releases
here carry another key, so add that one in the Play Console as well. See [Android developer
verification](https://developer.android.com/developer-verification/guides).

### Prereleases

`npm run release` only makes final versions. For a test release, set the version and the changelog by hand:

```bash
npm version 1.2.0-beta.1 --no-git-tag-version   # updates package.json and package-lock.json
# In CHANGELOG.md, move the notes from "## [Unreleased]" into "## [1.2.0-beta.1] - <date>". Then:
git commit -am "chore(release): v1.2.0-beta.1"
git tag -a v1.2.0-beta.1 -m "X Downloader 1.2.0-beta.1"
git push --follow-tags --atomic
```

The workflow publishes it as a prerelease. Afterwards, with new notes under `## [Unreleased]`,
`npm run release -- patch` (or `minor`, or `1.2.0`) cuts the final `1.2.0`, as `npm version` would; `major` gives
`2.0.0`.

## Versions and build numbers

The version in `package.json` is the single source of truth. `app.config.ts` derives the Android `versionCode` and the
iOS `CFBundleVersion` from it (`1.4.2` → `1004002`), so every release installs as an update. Minor and patch numbers
must stay below 1000; `app.config.ts` refuses anything else, so every `expo` command fails with that message.

A prerelease such as `1.1.0-beta.1` gets its final release's build number (`1001000`), so the final installs over the
beta. iOS shows `1.1.0` (the app, the share extension and `Constants.expoConfig.version`), because a short version
string can only hold numbers. Android's `versionName` and `extra.releaseVersion` keep the full `1.1.0-beta.1`.
