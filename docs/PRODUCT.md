# Downloader: product brief

> Source of truth for what we are building and why. Design lives in [`DESIGN.md`](./DESIGN.md);
> architecture in [`ARCHITECTURE.md`](./ARCHITECTURE.md).

## One-liner

**Downloader saves videos and GIFs from X posts to your phone in one or two taps, with no accounts and no sign-in, ever.**

## Platforms and distribution

- **Android 7+** and **iOS 16.4+** (Expo SDK 58 minimums). Phones first; tablets must look intentional (centered column, max content width ~560pt).
- Built with **Expo SDK 58 / React Native 0.88** (New Architecture, Hermes).
- Distributed through **GitHub Releases**, not app stores (both stores reject media-downloader apps):
  - Android: a signed `.apk` the user installs directly.
  - iOS: an unsigned `.ipa` the user sideloads (AltStore, SideStore, Sideloadly, TrollStore).
- English only for v1, but every user-facing string lives in one module so it can be translated later.

## Hard rules (non-negotiable)

1. **X only.** The app accepts links to X posts (x.com / twitter.com). Anything else gets a friendly "only X links" hint.
2. **No sign-in, ever.** No accounts, no cookies, no X login, no "connect your account". If X hides a post from logged-out viewers (sensitive, protected, age-restricted), we explain that plainly and stop there. We never suggest signing in.
3. **Private by design.** No analytics, no tracking, no ads, no servers of our own. The app talks only to the hosts it needs to find a post and download it: FxTwitter's and VxTwitter's public APIs and X's own page for embedded posts, X's short-link hosts (`t.co`, `pic.x.com`, `pic.twitter.com`, looked up one hop at a time and never followed off X) and X's media CDN. Everything saved stays on the device: the app uploads nothing, and only the phone's own backups can copy it (such as iCloud Backup on iOS; the app turns Android's backup to Google Drive off).
4. **Every state is designed.** Idle, typing, detected, resolving, ready, downloading, saving, done, and every error each get deliberate visuals, copy, motion and haptics. Nothing ever shows a raw stack trace or an empty screen.
5. **UI and UX must be top notch.** Modern, fast, delightful, accessible, and native-feeling on both iOS and Android.

## Who it's for and the jobs to be done

| #   | Situation                                           | Job                                             | Target effort                                            |
| --- | --------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------------- |
| 1   | Scrolling the X app, sees a video they want to keep | Share → Downloader → it's saved                    | **1 tap** after the share sheet (or zero with auto-save) |
| 2   | Copied a post link                                  | Open Downloader → it offers the copied link → save | **2 taps**                                               |
| 3   | Has a link from somewhere else (chat, email, notes) | Paste or type it into the one input             | **Paste + 1 tap**                                        |
| 4   | Wants to rewatch, share, re-save or clean up        | Library of everything saved                     | Instant                                                  |

## How X data is fetched (and what it allows)

The engine runs entirely on the phone and has **several independent sources** for a post, so that no single one has to
work: FxTwitter's public API, then X's own page for embedded posts, then VxTwitter's public API
([ARCHITECTURE.md](./ARCHITECTURE.md) says how they're used). No API keys, no access tokens, no accounts. (Until December
2026 it asked X's embed endpoint, `cdn.syndication.twimg.com/tweet-result`, directly. X now answers only its own page
there.) Short links (`t.co`,
`pic.x.com`, `pic.twitter.com`) are looked up one hop at a time, at most 3, reading where each points without following
it, so resolving one never contacts x.com, or anywhere a link leads off X. Post and short-link requests never send or
store cookies. Media files download straight from X's CDN (`video.twimg.com`, `pbs.twimg.com`), and images
(thumbnails, photos, avatars) come only from there too, avatars from `pbs.twimg.com` alone. Any other URL in X's data
is dropped: X's default avatar (on `abs.twimg.com`) isn't shown, and a post whose media are all elsewhere fails as
`x_changed`.

What a post gives us (any field may be missing; design for absence):

- **Post:** id, full text (may include links, @mentions, #hashtags), created date, language, `possibly_sensitive`,
  like count, reply count. Repost and view counts are usually **not** available; don't design around them.
- **Author:** display name, @handle, avatar URL (several sizes), blue/business/government verification,
  avatar shape (circle for people, rounded square for organizations).
- **Media:** 0–4 items, each a `video`, `animated_gif` or `photo`:
  - poster/thumbnail URL (several sizes), original width × height, aspect ratio;
  - videos: duration and **3–5 MP4 variants** (for example 480×270, 640×360, 1280×720, 1920×1080; vertical
    320×568 … 720×1280; square 320×320 … 720×720), each with a bitrate, so file size can be estimated
    (bitrate × duration) before downloading;
  - GIFs: X stores them as a **single silent looping MP4** (no duration, no quality choice);
  - photos: JPEG/PNG, downloadable at original size.
- **Quoted post:** the video sometimes lives in the quoted post. We surface it ("Video from @handle's quoted post").
- **Unavailable posts** come back as a _tombstone_ with X's own human-readable reason
  (for example "This Post is from a suspended account."). We show it without any sentence asking the reader to log in
  or sign up.

Out of scope for v1: Spaces (audio rooms), live broadcasts / replays, X Articles, polls, links that are not posts.

## Smart link detection (the one input)

The single input must recognize, locally and instantly (no network), all of these:

- `https://x.com/{user}/status/{id}` and `twitter.com`, `www.`, `mobile.`, `m.` variants
- `/statuses/{id}`, `/i/status/{id}`, `/i/web/status/{id}`, and `/status/{id}` or `/statuses/{id}` without a handle
- media suffixes `/video/{n}`, `/photo/{n}` (preselect that item)
- tracking query strings (`?s=20&t=…`), fragments, trailing slashes
- mirror/fixer domains: `fxtwitter.com`, `fixupx.com`, `vxtwitter.com`, `fixvx.com`, `twittpr.com`, `d.fxtwitter.com`, `xcancel.com`, `nitter.*`-style mirrors with the same path shape
- missing scheme (`x.com/…`), surrounding text ("lol look at this https://x.com/…"), several links (take the first X post link)
- text glued to a link (CJK punctuation, emoji, curly quotes): a link ends at the first non-ASCII character
- X short links (`t.co`, `pic.x.com`, `pic.twitter.com`): recognized locally, then looked up as described above
- a bare numeric post ID (15–20 digits)

Feedback while typing: neutral while empty, "Looks like an X post" once valid (and auto-start resolving when
the link arrived via paste, share or clipboard), gentle inline hints for near-misses ("That's an X profile, not a post",
"Only X links are supported" for YouTube, Instagram and other sites). Hints never shout.

## Core flows

### A. Share from the X app (primary)

1. In X: Share → Downloader (Android share target; iOS share extension).
2. Downloader opens straight into the post, already resolving (skeleton that matches the final layout).
3. Ready → one prominent **Save** action (best quality by default). With "Save automatically when shared" on,
   it starts immediately and the user only watches it finish.
4. Done → success moment (motion + haptic), "Saved to Photos", actions: Play, Share, Save another.

### B. Copied link

On launch or when returning to the app, if the clipboard holds an X post link we haven't offered before,
show a one-tap suggestion. On iOS use the system paste control (no permission alert); on Android read on focus.
Never read or show clipboard contents the user didn't ask about; never nag twice for the same link.

### C. Manual paste or typing

Paste button inside the input; clear button; keyboard "Go" submits. Detection feedback as described above.

### D. Preview and choose

- Author row (avatar, name, @handle, verification), post text (truncated with expand), date, available stats.
- Media: single item hero, or a swipeable carousel / grid for 2–4 items with type badges (Video, GIF, Photo)
  and durations. All items are selected by default; tap to toggle.
- Quality: smart default from Settings (Best by default). Per-video picker listing every MP4 variant as
  "1080p · ~24 MB" style rows (resolution label from the short side, size estimate, a "Best"/"Data saver" tag).
  GIFs and photos have no picker.
- Primary action label adapts: "Save video", "Save GIF", "Save photo", "Save 3 items".

### E. Download, save, done

- A download that clearly won't fit in the free space stops before it starts (`storage_full`).
- Real progress: percentage, bytes downloaded / total, speed, time left; multiple items show per-item and overall progress.
- Cancel at any time until the save to Photos starts (with undo-friendly language, no scary confirmations). That brief
  save can't be stopped once started, so it always finishes and is recorded in the Library.
- Saving to Photos happens right after download, with its own brief "Saving…" beat.
- Downloads keep going if the app is backgrounded briefly (iOS background session).
- Success: celebratory but quick (≤ 1 s), a success haptic, then calm actions.

### F. Library

Everything saved, newest first: thumbnail, type, duration, author, date, size. Tap to play full screen
(video player with scrubbing, loop for GIFs). Actions: Share, Save to Photos again, Open post in X (browser),
Copy link, Delete. Empty state that teaches flows A–C. Library files can be cleared to reclaim space while
keeping the history ("File removed, tap to download again"). The Library keeps the newest 2,000 items; older ones go,
along with their files. If the saved Library can't be read, the app opens without it and saves nothing over it until a
retry succeeds; if it is unreadable, it is set aside, the Library starts over, and the user is told once. A Library
saved by a newer version of the app (after going back to an older one) counts as one that can't be read: it is left as
it is, and a retry won't succeed until the app is updated again.

### G. Settings

- Default quality: **Best** (default), **Data saver** (the best at 480p or below, else the smallest), **Ask every time**.
- Save to Photos automatically (on by default); keep a copy in the app Library (on).
- Save automatically when shared from X (off by default).
- Clipboard suggestions (on), Haptics (on), Appearance (System / Light / Dark).
- If the saved settings can't be read, the app runs on the defaults and saves nothing over them until a retry succeeds.
  Settings saved by a newer version of the app count as ones that can't be read, and are kept for it.
- Storage: library size, "Clear library files", "Clear history".
- About: version, "What's new" (release notes), GitHub repository link, privacy promise, open-source licenses.

### H. First run

A short welcome (at most 3 screens or one rich screen) that teaches "Share from X" and "Paste a link",
states the privacy promise, then gets out of the way. Permissions are requested **in context** (Photos
access only at the first save), never upfront.

## Saving and permissions

- iOS: request **add-only** Photos permission at the first save (`NSPhotoLibraryAddUsageDescription`).
  Add-only access cannot create albums, so items land in Recents. Never request full library access.
- Android: save into the shared gallery as an "Downloader" album (`Pictures/Downloader`, videos included); Android 11+ needs no permission for this (Android 10 and older ask for storage access once).
- If permission is denied: explain, offer "Open Settings", and offer "Share instead" (share sheet, Save to Files).
- The app also keeps its own copy (app storage) for the Library, unless the user turns that off. With Save to Photos
  off too, it keeps the copy anyway, so every save lands somewhere.

## Error taxonomy

Every error has a code, a calm title, one sentence of explanation, a primary action, and optional technical details
(copyable). Messages never blame the user and never mention signing in.

| Code                 | When                                                                                                | User-facing intent                                           | Primary action             |
| -------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | -------------------------- |
| `invalid_link`       | Input isn't a recognizable link                                                                     | Inline hint only, not a screen                               | —                          |
| `not_x_link`         | Link to another site (YouTube, Instagram, …)                                                        | "Downloader works with X posts only" (inline)                   | —                          |
| `unsupported_x_link` | X link that isn't a post (profile, list, Space, broadcast)                                          | Explain what works                                           | Try another link           |
| `not_found`          | Post deleted or never existed                                                                       | "This post doesn't exist anymore"                            | Try another link           |
| `unavailable`        | Tombstone: suspended, protected, withheld, age-restricted, removed                                  | Show X's reason text, framed kindly; no sign-in CTA          | Open in X / Try another    |
| `no_media`           | Post has no video, GIF or photo                                                                     | "No video in this post" (+ what it does contain)             | Try another link           |
| `rate_limited`       | X is throttling (HTTP 429)                                                                          | "X needs a short break" + auto-retry countdown               | Retry now                  |
| `offline`            | No connectivity                                                                                     | "You're offline"; retries by itself when back online         | Retry                      |
| `network`            | Timeout / DNS / TLS / 5xx                                                                           | "Couldn't reach X"                                           | Retry                      |
| `x_changed`          | A response we don't understand, X refusing the request (HTTP 400/401/403), or media off X's servers | "X changed something on their side"; check for an app update | Check for updates / Report |
| `download_failed`    | Media download failed or broke mid-way                                                              | Explain; a retry downloads it again from the start           | Retry                      |
| `storage_full`       | Device out of space                                                                                 | Explain, link to Library cleanup                             | Manage storage             |
| `permission_denied`  | Photos access denied                                                                                | Explain, Settings deep link, or share instead                | Open Settings              |
| `save_failed`        | Writing to Photos failed                                                                            | Offer share sheet / Save to Files                            | Share instead              |
| `unknown`            | Anything else                                                                                       | Apologize briefly, copy details, report                      | Try again                  |

Global safety nets: an error boundary screen (restart + copy details), an offline banner, and graceful
handling of every async failure.

## Quality bar

- Perceived speed: link detection < 16 ms (local), skeleton within 100 ms, haptic on every meaningful step.
  On long shared or copied text, detection time grows only linearly with its length (in Node, about 20 ms at worst for
  100,000 characters); the Android clipboard is read up to 4,000 characters, and the iOS share extension passes at most
  2,000.
- Motion: 60/120 fps on the UI thread (Reanimated); respects Reduce Motion.
- Accessibility: VoiceOver/TalkBack labels and hints, Dynamic Type up to at least 200% without clipping key actions,
  44×44 pt minimum targets, WCAG AA contrast in both themes, progress announced at meaningful milestones.
- Both light and dark themes are first-class; the app follows the system by default.
- No layout jank: skeletons match final layout; images fade in; nothing jumps.

## Non-goals (v1)

Accounts or sign-in of any kind · other platforms (YouTube, Instagram, TikTok…) · Spaces, broadcasts, live video ·
audio-only extraction or GIF conversion (needs ffmpeg) · cloud sync · ads, analytics, tracking · app-store distribution.
