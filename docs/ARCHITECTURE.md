# Architecture

X Video is an Expo (SDK 58) app for Android and iOS. It has no backend: everything runs on the phone.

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
│   syndication  X's public embed endpoint client (+ token)                │
│   normalize  raw response → Post / Media model; tombstones → errors      │
│   media · text · quality · format · filenames · errors · mock            │
└──────────────────────────────────────────────────────────────────────────┘
```

Dependencies only point down: screens use `core` and `engine`; `core` uses `engine`; `engine` uses nothing but
the platform `fetch` it is given.

## The engine (`src/engine`)

The engine turns "whatever the user gave us" into a normalized `Post` with downloadable media, or a typed
`EngineError`. It is plain TypeScript so it runs (and is tested) in Node.

- **`links.ts`**: `parseInput(text)` recognizes post links on x.com and twitter.com (with `www.`, `mobile.`, `m.`),
  `/statuses/`, `/i/status/`, `/i/web/status/`, `/video/N` and `/photo/N` suffixes, tracking parameters, fixer and
  mirror domains (fxtwitter, vxtwitter, fixupx, …), links without a scheme or inside other text, `t.co`, `pic.x.com`
  and `pic.twitter.com` short links, and bare post IDs. It also classifies near misses (profiles, Spaces, lists, other
  sites) so the UI can give a helpful hint. It is synchronous and local: detection costs well under a millisecond.
- **`syndication.ts`**: the only network client. It calls X's public embed endpoint
  (`cdn.syndication.twimg.com/tweet-result`), the same data that powers embedded posts on websites, with the token
  computed by `token.ts` (a bit-exact port of the embed widget's formula). Every failure maps to one error code: 404 →
  `not_found`, 429 → `rate_limited` (with the server's retry delay), 5xx and transport errors → `network`, 4xx and
  unparseable bodies → `x_changed`, timeouts after 15 s → `network`, caller aborts → `cancelled`. Short links are
  resolved one hop at a time, at most 3: a `HEAD` request to `t.co`, `pic.x.com` or `pic.twitter.com` that doesn't
  follow the redirect (`redirect: 'manual'`), whose `Location` is then classified locally. Resolving a link never
  contacts x.com, or anywhere a short link leads off X.
- **`normalize.ts`**: validates the raw response and builds the `Post`: author and verification, display text with
  expanded links and rich segments (`text.ts`), stats, every video/GIF/photo (`media.ts`: MP4 variants sorted best
  first with labels like `1080p` and size estimates from bitrate × duration, original-size photos, sized thumbnails),
  and media from a quoted post when the post itself has none. Tombstones become `unavailable` errors with X's own
  explanation and a reason code; posts without media become `no_media` with what they do contain.
- **`quality.ts`**: picks the variant for "Best", "Data saver" (≤ 480p) or a remembered choice.
- **`mock.ts`**: a drop-in client with canned posts and every error scenario, keyed by post ID (`1001`–`1009` media,
  `4040`–`5004` errors). The web preview and `EXPO_PUBLIC_ENGINE=mock` builds use it.

Tests (`src/engine/__tests__`) run every fixture in `src/engine/__fixtures__` through the normalizer and cover link
parsing, the token (checked against V8 on hundreds of thousands of values), error mapping and formatting.

## App services (`src/core`)

- **`client.ts`**: chooses the embed client (with the platform `fetch`) or the mock client. `client.web.ts` always uses
  the mock with local placeholder images.
- **`posts.ts`**: `usePost(target)` loads a post for a screen. It caches posts for 10 minutes, follows short links,
  flips a `slow` flag after 4 s so the UI can say it's still working, retries automatically when X's rate limit expires
  (up to 90 s) and when the connection comes back, and reports `offline` instead of a timeout when the OS says the
  device is offline.
- **`downloads.ts`**: a zustand store of download jobs grouped in batches (one batch per Save action). Jobs go
  `queued → downloading → saving → done`, or `failed` / `cancelled`. At most two run at once. Progress is throttled to
  about 8 updates a second with a smoothed speed for time-left estimates. A failed job remembers its stage, so retrying
  after a Photos problem doesn't download again. Downloads that fail for lack of a connection resume by themselves when
  it returns.
- **`downloader.ts`**: one download with `expo-file-system` download tasks: real byte progress, cancellation, and on iOS
  a background URL session so a short trip out of the app doesn't kill it.
- **`saver.ts`**: saves to the system photo library with `expo-media-library`. iOS asks for add-only access at the first
  save and never for full access. Android writes to `Pictures/X Video` through MediaStore (no permission on Android 11+).
- **`files.ts`**: the app's own storage: `Documents/library` for kept copies, `Caches/downloads` for in-flight and
  not-kept files (cleared at startup).
- **`library.ts`** and **`settings.ts`**: persisted zustand stores (AsyncStorage) with validation of stored data and
  versioning for future migrations.
- **`share.ts`**: the outgoing share sheet for files and links, and parsing of incoming shares.
- **`clipboard.ts`**: the copied-link suggestion. Android reads the clipboard when the app comes to the foreground and
  offers each post once. iOS never reads it (that would trigger the paste alert); it only checks whether a link is there
  and lets the user paste with the system paste control.
- **`haptics.ts`**, **`network.ts`**: one haptic vocabulary that honors the setting; connectivity helpers.

Files ending in `.web.ts` are stand-ins used by the web preview, which has no file system or photo library.

## Getting shared links into the app

| Platform | Mechanism |
| --- | --- |
| Android | `expo-sharing` adds a `SEND` `text/plain` intent filter. The plugin in `plugins/with-x-video.js` removes the unused `SEND_MULTIPLE` filter. The shared text arrives as `xvideo://expo-sharing`, read with `getSharedPayloads()`. |
| iOS | `expo-sharing` adds a share extension (`expo-sharing-extension`) that accepts text and one web URL. The plugin patches it to also put the shared text in the URL (`xvideo://expo-sharing?text=…`), so sharing still works in sideloaded builds where the app group isn't available. |

`src/app/+native-intent.tsx` turns that URL into an in-app route before anything renders: `routeForSystemPath` in
`share.ts` pulls the X link out of whatever text was shared and opens the Save screen with it
(`/?shared=<link>&at=<time>`; `at` makes sharing the same link twice a fresh navigation). Text without an X link is
passed on, shortened, so the Save screen can explain what was shared instead. The stored payloads are cleared once
read, and any unexpected failure opens the Save screen empty rather than crashing.

## App shell (`src/app/_layout.tsx`)

- The native splash screen stays up until saved settings and the library index have loaded (at most 2.5 s), so the
  first frame already has the user's settings, theme and saved items.
- `initAppearance()` mirrors the light/dark setting to native UI (alerts, sheets, tab bars) with
  `Appearance.setColorScheme`; `initDownloads()` clears leftover temporary files and retries downloads that failed
  offline once the connection is back.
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
- patches the iOS share extension as described above.

`app.config.ts` keeps the permission surface minimal: add-only Photos access on iOS; on Android, read-media, location,
audio and overlay permissions that libraries would otherwise add are explicitly removed.

## Builds and releases

See [RELEASING.md](./RELEASING.md). CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit tests, `expo-doctor`,
end-to-end tests against the web preview, and an Android build on every push; iOS builds run on `main` and on demand.
Tags `v*` build signed per-ABI APKs and an unsigned IPA and publish a GitHub release.
