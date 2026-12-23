# Architecture

Downloader is an Expo (SDK 58) app for Android and iOS. It has no backend: everything runs on the phone.

```
┌──────────────────────────────────────────────────────────────────────────┐
│ src/app            Expo Router routes (screens, layouts, +native-intent) │
│ src/components     UI building blocks          src/theme   design tokens │
│ src/copy           every user-facing string                              │
├──────────────────────────────────────────────────────────────────────────┤
│ src/core           app services (React Native / Expo modules)            │
│   posts      load posts: cache, short links, slow flag, self-healing     │
│   downloads  job queue: download → save to Photos → Library              │
│   library    persisted history of saved items      settings  persisted   │
│   files · downloader · saver · share · clipboard · haptics · network     │
├──────────────────────────────────────────────────────────────────────────┤
│ src/engine         pure TypeScript, no React Native imports, unit-tested │
│   links      parse anything the user pastes, types or shares             │
│   client     looks a post up; follows short links (short-links · http)   │
│   sources    where a post can come from, and which one to ask when       │
│   normalize  raw post → Post / Media model; tombstones → errors          │
│   media · text · quality · format · filenames · errors · mock            │
└──────────────────────────────────────────────────────────────────────────┘
```

Dependencies only point down: screens use `core` and `engine`; `core` uses `engine`; `engine` uses nothing but
the platform `fetch` it is given.

## The engine (`src/engine`)

The engine turns "whatever the user gave us" into a normalized `Post` with downloadable media, or a typed
`EngineError`. It is plain TypeScript so it runs (and is tested) in Node.

- **`links.ts`**: `parseInput(text)` recognizes post links on x.com and twitter.com (with `www.`, `mobile.`, `m.`),
  `/statuses/`, `/i/status/`, `/i/web/status/`, handle-less `/status/{id}` and `/statuses/{id}`, `/video/N` and
  `/photo/N` suffixes, tracking parameters, fixer and mirror domains (fxtwitter, vxtwitter, fixupx, …), links without
  a scheme or inside other text, `t.co`, `pic.x.com` and `pic.twitter.com` short links, and bare post IDs. A link ends
  at whitespace or at the first non-ASCII character, so text glued to it (CJK punctuation, emoji, curly quotes,
  invisible marks) isn't read as part of it; real links percent-encode anything beyond ASCII. It also classifies near
  misses (profiles, Spaces, lists, other sites) so the UI can give a helpful hint. It is synchronous and local:
  detecting a pasted link costs well under a millisecond, and the cost grows only linearly with the text (in Node, a few
  milliseconds for 100,000 characters, about 20 ms at worst on a first call). Shared text is read whole (the iOS share
  extension passes at most 2,000 characters; Android shares aren't cut), and the Android clipboard up to 4,000
  characters. A malformed `%` escape never throws: its path segment is read as typed.
- **`client.ts`**: `createXClient` looks posts up (`sources/`) and follows short links (`short-links.ts`).
- **`sources/`**: where a post can come from. Until December 2026 the engine asked X's embed endpoint
  (`cdn.syndication.twimg.com/tweet-result`) itself. X now answers only its own embed page there and gives everyone else
  a 403, so the engine has several independent sources and none of them has to work:
  1. `fxtwitter.ts`: FxTwitter's public, documented API (`api.fxtwitter.com/2/status/{id}`). It knows the most: every
     quality, media inside cards, and why a post is gone.
  2. `embed-page.ts`: X's own page for one embedded post (`platform.twitter.com/embed/Tweet.html`), which the app opens
     out of sight (`src/core/hidden-pages.ts`). The page asks X for the post by itself, as on any website; a small
     script passes on the answer it gets, and keeps the page's usage reports from being sent.
  3. `vxtwitter.ts`: VxTwitter's public API (`api.vxtwitter.com/i/status/{id}`). It is quick and sees some posts the
     others can't, but gives a video in its best quality only, and never says why a post is missing.

  Each one turns its answer into the shape X's embedded posts have, so everything after it is the same code.
  `lookup.ts` asks them in that order. The next one joins in when a source fails, or takes longer than 3 s; the first
  full answer wins and the rest are cancelled. An answer known to lack something (X's page leaves out the media of some
  cards) is used only when no other source has it all. What X or the author decided about a post (deleted, suspended,
  protected, age-restricted…) is an answer too: it ends the lookup, and no other source is asked to get around it. A
  source that was out of order, or slower than 3 s, is asked last for the next 2 minutes. When all of them fail, the
  user sees the failure that says most about the post.
- **`http.ts`**: one request. It never sends or stores cookies (`credentials: 'omit'`; expo/fetch defaults to
  `'include'`), and every failure maps to one error code: 404 and empty bodies → `not_found`, 429 → `rate_limited`
  (with the server's retry delay), 5xx and transport errors → `network`, 400, 401, 403 and unparseable bodies →
  `x_changed`, other 4xx → `unknown`, timeouts after 15 s (reading the body included) → `network`, caller aborts →
  `cancelled`. An error status keeps its code even when its body is lost.
- **`short-links.ts`**: Short links are resolved one hop at a time, at most 3: a `HEAD` request to `t.co`, `pic.x.com`
  or `pic.twitter.com` that doesn't follow the redirect (`redirect: 'manual'`), whose `Location` is then classified
  locally. When the host answers with a page instead, as `t.co` does for browsers, a `GET` reads where that page would
  go. Resolving a link never contacts x.com, or anywhere a short link leads off X. That relies on expo/fetch being the
  global `fetch`: React Native's own (kept by `EXPO_PUBLIC_USE_RN_FETCH=1`) ignores `redirect` and would follow the link.
- **`normalize.ts`**: validates the raw response and builds the `Post`: author and verification, display text with
  expanded links and rich segments (`text.ts`), stats, every video/GIF/photo (`media.ts`: MP4 variants sorted best
  first with labels like `1080p` and size estimates from bitrate × duration, original-size photos, sized thumbnails),
  and media from a quoted post when the post itself has none. Tombstones become `unavailable` errors with X's own
  explanation and a reason code; the explanation drops any sentence asking the reader to log in or sign up
  (`errors.ts`), while the reason code still comes from X's full text. A sensitive post whose media X hides is
  `unavailable` too, and so is any post whose media X has all disabled. A post without media that holds text (with a
  link preview or a poll, or on its own) is still a `Post`, whose text the Save screen offers to copy; other posts
  without media become `no_media` with what they do contain. Only `https` URLs on X's media servers reach a `Post`:
  `video.twimg.com` or `pbs.twimg.com` for media and thumbnails, and `pbs.twimg.com` alone for avatars (X's default
  avatar is on `abs.twimg.com`, so an author who kept it has no avatar URL). The host must match exactly: a port, user
  info or a look-alike such as `pbs.twimg.com.example.com` doesn't pass. A video's or GIF's thumbnail elsewhere is left
  empty and the item stays downloadable; photos, MP4 variants and streams elsewhere are dropped, and an item left with
  nothing to download is skipped. A post keeps whatever media are left, or else its quoted post's; when neither has any
  and some were dropped for their host, it fails as `x_changed`, with their origin in the details.
- **`quality.ts`**: picks the variant for "Best", "Data saver" (≤ 480p) or a remembered choice.
- **`mock.ts`**: a drop-in client with canned posts and every error scenario, keyed by post ID (`1001`–`1009` media,
  `4040`–`5004` errors). The web preview and `EXPO_PUBLIC_ENGINE=mock` builds use it.

Tests (`src/engine/__tests__`, `src/engine/sources/__tests__`) run every fixture in `src/engine/__fixtures__` through the
normalizer and cover link parsing (its time on long input, and its answers against the parser it replaced), the host of
every image and media URL in a `Post`, each source against answers recorded from it, when the lookup asks which source,
error mapping and formatting.

They only ever see recorded answers, so they can't notice X or a service changing. **`npm run check:x`**
(`src/engine/__live__`) can: it loads real public posts through the engine, from all sources together and from each one
alone, fetches the start of every file, and opens X's page in Chromium to check that it contacts no host the README
doesn't list. Run it whenever posts stop loading, and before a release.

## App services (`src/core`)

- **`client.ts`**: chooses the real client (with the platform `fetch` and `openPage`) or the mock client. `client.web.ts`
  always uses the mock with local placeholder images.
- **`hidden-pages.ts`**: `openPage` opens a web page out of sight for the engine and resolves with what its script posts.
  `HiddenPages` (`src/features/shell/components/hidden-pages.tsx`), mounted once under the whole app, draws each open page
  in a web view of its own: 1 × 1 pt, transparent, no touches, hidden from screen readers, without cookies, storage or
  cache, unable to leave the site it was opened on, and gone as soon as the page has answered. On an Android device
  without a web view `openPage` fails at once, and the lookup goes on without that source.
- **`posts.ts`**: `usePost(target)` loads a post for a screen. It caches posts for 10 minutes, follows short links,
  flips a `slow` flag after 4 s so the UI can say it's still working, retries automatically when X's rate limit expires
  (up to 90 s) and when the connection comes back, and reports `offline` instead of a timeout when the OS says the
  device is offline.
- **`downloads.ts`**: a zustand store of download jobs grouped in batches (one batch per Save action). Jobs go
  `queued → downloading → saving → done`, or `failed` / `cancelled`. At most two run at once. When both the estimated
  size and the free space are known, a download that wouldn't fit (with a 10 % + 50 MB margin) fails with
  `storage_full` before it starts. Progress is throttled to about 8 updates a second with a smoothed speed for
  time-left estimates. A failed job remembers its stage, so retrying after a Photos problem doesn't download again.
  Downloads that fail for lack of a connection are retried by themselves when it returns, from the start: a partial
  download isn't resumed. Cancelling frees the job's slot at once, however long the native transfer takes to stop, and
  a cancelled run never touches the job or the Library again (each run checks it is still the job's current one). A
  save to Photos that has started can't be cancelled: the job finishes and is recorded.
- **`downloader.ts`**: one download with `expo-file-system` download tasks: real byte progress, cancellation, and on iOS
  a background URL session so a short trip out of the app doesn't kill it. A cancel settles at once, even when the
  native task never does (a cancelled Android task can stay pending forever); the task is released only once it
  settles, and anything it leaves behind is deleted. Only our own cancel counts as `cancelled`: a dropped connection
  (Android reports "Software caused connection abort") is a retryable `download_failed`, which `downloads.ts` turns
  into `offline` when the device is offline. A full disk mid-download is `storage_full`.
- **`saver.ts`**: saves to the system photo library with `expo-media-library`. iOS asks for add-only access at the first
  save and never for full access. Android writes to `Pictures/Downloader` through MediaStore (no permission on Android 11+).
- **`files.ts`**: the app's own storage: `Documents/library` for kept copies, `Caches/downloads` for in-flight and
  not-kept files (cleared at startup). Each download attempt writes into a folder of its own
  (`Caches/downloads/<job>-<attempt>/`), and only a finished file moves into `Documents/library`, under a free name
  (" (2)", " (3)"…) picked and taken in one synchronous step, so nothing partial or shared ever lands there. "Clear
  library files" deletes the whole folder, copies no entry points to included. Free space comes from the legacy
  `getFreeDiskStorageAsync` on iOS, which counts the purgeable space iOS frees for a save like this, and from
  `Paths.availableDiskSpace` on Android.
- **`library.ts`** and **`settings.ts`**: persisted zustand stores with validation of stored data and versioning for
  future migrations. Settings live in AsyncStorage. The library index is a JSON file, `Documents/xvideo-library.json`
  (`library-storage.ts`; AsyncStorage in the web preview), because AsyncStorage's Android database is too small for a
  full library: a save writes a temporary file that then replaces the index, and an interrupted save is put in place
  before the next read or save. When the index loads, kept-copy URIs are rebased onto the current library folder (iOS
  moves the app's container when the app is updated, sideloaded apps on every refresh), and entries whose files are
  gone lose their file reference. The library keeps the newest 2,000 entries; the copies of older ones are deleted with
  them.
- **`persist.ts`**: what both stores share. Neither writes before a successful read (`guardWrites`): when its stored
  data can't be read, a store opens without it, with `hydrated` and `loadFailed` set, and saves nothing over it until
  `retryLoad()` works (library items saved meanwhile are kept). Stored text that isn't a saved state reads as empty:
  unreadable settings mean the defaults, and an unreadable library is first copied to `xvideo-library.corrupt.json`
  (`xvideo.library.corrupt` on web; if the copy fails, the read fails instead), then starts over with `libraryReset`
  set until `dismissReset()`. Data saved by a newer version of the app (a higher store version, after going back to an
  older build) fails the read too (`NewerDataError`): the store opens without it, with `loadFailed` set, and never
  saves over it, not even after `retryLoad()`. The library isn't set aside, so the data is still there when the app is
  updated again. Data saved by an older version goes through the same validation as current data and is saved back at
  the current version. A load that fails after a successful read (a `migrate` step that throws) blocks saves the same
  way. A future version must keep zustand's `{ state, version }` wrapper: anything else reads as corrupt.
- **`share.ts`**: the outgoing share sheet for files and links, and parsing of incoming shares.
- **`clipboard.ts`**: the copied-link suggestion. Android reads the clipboard when the app comes to the foreground and
  offers each post once. iOS never reads it (that would trigger the paste alert); it only checks whether a link is there
  and lets the user paste with the system paste control.
- **`haptics.ts`**, **`network.ts`**: one haptic vocabulary that honors the setting (Android versions without the newer
  effects get the closest older one, or a vibration pattern for success and error below Android 11); connectivity
  helpers.

Files ending in `.web.ts` are stand-ins used by the web preview, which has no file system or photo library.

Tests in `src/core/__tests__` run these services over fakes of the native modules, such as an in-memory file system
that keeps expo-file-system 58's behaviours (including an Android download task that never settles after a cancel).
`src/__tests__` runs the release scripts and the Release workflow's publish steps, and checks that the privacy promises
in the README, SECURITY.md, CHANGELOG.md, the release notes and the engine section above match what the engine contacts.

## Getting shared links into the app

| Platform | Mechanism |
| --- | --- |
| Android | `expo-sharing` adds a `SEND` `text/plain` intent filter. The plugin in `plugins/with-x-video.js` removes the unused `SEND_MULTIPLE` filter. The shared text arrives as `xvideo://expo-sharing`, read with `getSharedPayloads()`. When Android restores the app's task (after killing the process, or from Recents) with the share that started it, MainActivity swaps that intent for a plain launch, so an old share isn't replayed. A new share that arrives while such a restored app is still starting is picked up from expo-sharing (see below). |
| iOS | `expo-sharing` adds a share extension (`expo-sharing-extension`) that accepts text and one web URL. The plugin patches it to also put the shared text in the URL (`xvideo://expo-sharing?text=…`, up to 2,000 characters), so sharing still works in sideloaded builds where the app group isn't available. `share.ts` reads `text` to the end of the URL, so it must stay the last query item. The plugin also names the extension "Downloader" in the share sheet. |

`src/app/+native-intent.tsx` turns that URL into an in-app route before anything renders: `routeForSystemPath` in
`share.ts` pulls the X link out of whatever text was shared and opens the Save screen with it
(`/?shared=<link>&at=<time>`; `at` makes sharing the same link twice a fresh navigation). Text without an X link is
passed on, cut to its first 500 characters, so the Save screen can explain what was shared instead. The stored
payloads are cleared once read, and any unexpected failure opens the Save screen empty rather than crashing. On
Android, any other URL (the plain launch URL included) first picks up a share that expo-sharing still holds and routes
it the same way: reading a share always clears the payloads, so whatever is left was never opened.

## App shell (`src/app/_layout.tsx`)

- The native splash screen stays up until saved settings and the library index have loaded (at most 2.5 s), so the
  first frame already has the user's settings, theme and saved items.
- `initAppearance()` (`appearance.ts`) mirrors the light/dark setting to native UI (alerts, sheets, tab bars) with
  `Appearance.setColorScheme`, and applies it again whenever the app becomes active: expo-system-ui resets Android's
  night mode each time MainActivity is created, which can happen while JS keeps running. `initDownloads()` clears
  leftover temporary files and retries downloads that failed offline once the connection is back.
- Two error boundaries back everything up: a screen that throws while drawing shows a retry screen in its place and
  leaves the navigation usable; if the root itself fails, a whole-app retry screen replaces it. Both are built from
  plain React Native views, so they can't be broken by whatever failed.
- Unknown routes (old links, typos) redirect to the Save screen.

## Native configuration

There are no committed `ios/` or `android/` folders. `npx expo prebuild` generates them from `app.config.ts` and config
plugins (Continuous Native Generation). The project's own plugin, `plugins/with-x-video.js`:

- adds a release signing config fed by `XVIDEO_UPLOAD_*` environment variables (the debug key when they're absent, which
  the Release workflow refuses);
- adds optional per-ABI APK splits plus a universal APK (`-Pxvideo.abiSplits=true`);
- limits the legacy storage permissions to Android 10 and older, and removes the `SEND_MULTIPLE` share filter;
- adds a guard at the top of MainActivity's `onCreate`, before `super.onCreate`, that swaps a share intent replayed by
  a task restore (after the process was killed, or from Recents) for a plain launch;
- patches the iOS share extension as described above, and sets its `CFBundleDisplayName` to the app's name: expo-sharing
  leaves the target name (`expo-sharing-extension`), which the share sheet would show.

`app.config.ts` keeps the permission surface minimal: add-only Photos access on iOS; on Android, read-media,
media-location, audio-recording, overlay and Wi-Fi-state permissions that libraries would otherwise add are explicitly
removed. It also turns Android Auto Backup off (`allowBackup: false`), which keeps the app's data (settings, the Library
and kept copies) out of Google Drive backups.

## Builds and releases

See [RELEASING.md](./RELEASING.md). CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit tests, `expo-doctor`,
end-to-end tests against the web preview, and an Android build on every push to any branch, except pushes that only
change Markdown files, the license or issue templates; iOS builds run on `main` and on demand. Version tags (`v1.2.3`,
`v1.1.0-beta.1`) build signed per-ABI APKs and an unsigned IPA and publish a GitHub release, marked as a prerelease
when the version has a `-` part.

`app.config.ts` derives the native versions from the `package.json` version, and refuses one that isn't `x.y.z`
(optionally with `-prerelease` and `+build`) or whose minor or patch is 1000 or more: every command that reads the app
config then fails. The build number packs x.y.z, 1.4.2 → 1004002, as Android's `versionCode` and iOS's
`CFBundleVersion` (the app's and its share extension's). A prerelease shares its final release's build number
(1.1.0-beta.1 → 1001000), so neither the final nor a later beta of it has a lower one than what it installs over
(Android refuses only a lower `versionCode`). iOS's version string (`CFBundleShortVersionString`) takes only x.y.z, so
a prerelease carries its final version there (1.1.0), in the share extension, and in `Constants.expoConfig.version`;
Android's `versionName` and `Constants.expoConfig.extra.releaseVersion` keep the whole version.
