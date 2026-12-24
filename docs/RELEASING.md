# Releasing

Releases are built and published by GitHub Actions when a `v*` tag is pushed. Each release contains:

- `Downloader-<version>-android-arm64-v8a.apk` (most phones), `…-armeabi-v7a.apk`, `…-x86_64.apk`, `…-x86.apk`
- `Downloader-<version>-android-universal.apk` (every device, bigger)
- `Downloader-<version>-ios-unsigned.ipa` (for sideloading)
- `SHA256SUMS.txt`
- Notes taken from the matching `CHANGELOG.md` section, plus download help

## One-time setup: the Android signing key

Android only installs an update if it's signed with the same key as the installed app, so releases must always be
signed with one key that you keep forever.

```bash
./scripts/create-android-keystore.sh
```

It creates `xvideo-upload.jks` and prints the four repository secrets to add (Settings → Secrets and variables →
Actions): `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
Back up the keystore and password somewhere safe; never commit them.

Releases refuse to build without these secrets. Without them the APKs would carry the public React Native debug
certificate (the same in every project, so anyone could sign a fake "update"), and switching to a real key later would
force everyone to uninstall first. Test builds from ordinary pushes don't need the secrets: they are debug-signed and
only compile `arm64-v8a`, which is enough to install on current phones.

## Cutting a release

1. Make sure `CHANGELOG.md` has notes under `## [Unreleased]`, and that `npm run check:x` passes. It looks up real
   posts, so it tells whether X and the other services still answer the app. It needs the network and, once,
   `npx playwright install chromium`. To try the Android app itself, run the **CI** workflow from the Actions tab with
   its emulator option: it saves real posts on an emulator.
2. Run one of:

   ```bash
   npm run release -- patch
   npm run release -- minor
   npm run release -- major
   ```

   This bumps `package.json`, moves the notes into a dated section, commits `chore(release): vX.Y.Z` and creates the tag.
   Add `--dry-run` to preview.
3. Push the commit and the tag:

   ```bash
   git push --follow-tags
   ```

4. Watch the **Release** workflow. It checks that the tag matches `package.json`, runs lint, typecheck and tests, builds
   Android and iOS in parallel, then publishes the GitHub release. Publishing takes only the `android` and `ios` build
   artifacts (never a build log), checks that all five APKs and the IPA are there, and publishes nothing if one is
   missing. `SHA256SUMS.txt` covers exactly the APKs and the IPA.

If one platform's build fails for a passing reason (a runner or network problem), use **Re-run failed jobs**: the other
platform's files from the first attempt are reused (build artifacts are kept for 14 days). Re-running a publish job that
was cut off uploads everything again and publishes the release even if it was left as a draft. A problem in the code
needs a new version. To rebuild an existing release, run the **Release** workflow manually from the Actions tab with the
tag name. Assets are replaced in place.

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

`package.json` already says `1.0.0` and `CHANGELOG.md` already has its `## [1.0.0]` section, so the first release skips
step 2: correct the date on that section if needed, commit, then tag and push.

```bash
git tag -a v1.0.0 -m "Downloader 1.0.0"
git push origin v1.0.0
```

## Versions and build numbers

The version in `package.json` is the single source of truth. `app.config.ts` derives the Android `versionCode` and the
iOS `CFBundleVersion` from it (`1.4.2` → `1004002`), so every release installs as an update. Minor and patch numbers
must stay below 1000; `app.config.ts` refuses anything else, so every `expo` command fails with that message.

A prerelease such as `1.1.0-beta.1` gets its final release's build number (`1001000`), so the final installs over the
beta. iOS shows `1.1.0` (the app, the share extension and `Constants.expoConfig.version`), because a short version
string can only hold numbers. Android's `versionName` and `extra.releaseVersion` keep the full `1.1.0-beta.1`.

## The iOS build

The IPA is built with code signing disabled, then given ad-hoc signatures carrying the app's entitlements (the app group
the share extension uses). AltStore, SideStore and Sideloadly re-sign it with the user's own Apple ID; TrollStore
installs it as is. Free Apple IDs must refresh sideloaded apps every 7 days; AltStore and SideStore do this
automatically.
