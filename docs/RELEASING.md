# Releasing

Releases are built and published by GitHub Actions when a `v*` tag is pushed. Each release contains:

- `XVideo-<version>-android-arm64-v8a.apk` (most phones), `…-armeabi-v7a.apk`, `…-x86_64.apk`, `…-x86.apk`
- `XVideo-<version>-android-universal.apk` (every device, bigger)
- `XVideo-<version>-ios-unsigned.ipa` (for sideloading)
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

1. Make sure `CHANGELOG.md` has notes under `## [Unreleased]`.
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
   Android and iOS in parallel, then publishes the GitHub release.

To rebuild an existing release (for example after a runner problem), run the **Release** workflow manually from the
Actions tab with the tag name. Assets are replaced in place.

### The first release

`package.json` already says `1.0.0` and `CHANGELOG.md` already has its `## [1.0.0]` section, so the first release skips
step 2: correct the date on that section if needed, commit, then tag and push.

```bash
git tag -a v1.0.0 -m "X Video 1.0.0"
git push origin v1.0.0
```

## Versions and build numbers

The version in `package.json` is the single source of truth. `app.config.ts` derives the Android `versionCode` and the
iOS `CFBundleVersion` from it (`1.4.2` → `1004002`), so every release installs as an update. Minor and patch numbers
must stay below 1000.

## The iOS build

The IPA is built with code signing disabled, then given ad-hoc signatures carrying the app's entitlements (the app group
the share extension uses). AltStore, SideStore and Sideloadly re-sign it with the user's own Apple ID; TrollStore
installs it as is. Free Apple IDs must refresh sideloaded apps every 7 days; AltStore and SideStore do this
automatically.
