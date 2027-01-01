# X Downloader: product brief

> Source of truth for what we are building and why. Design lives in [`DESIGN.md`](./DESIGN.md);
> architecture in [`ARCHITECTURE.md`](./ARCHITECTURE.md).

## One-liner

**X Downloader saves videos, GIFs and photos from public X posts to your phone in one or two taps, with no accounts and
no sign-in, ever.**

## Platforms and distribution

- **Android 7+** and **iOS 16.4+** (Expo SDK 58 minimums). Phones first; tablets must look intentional (centered column, max content width ~560pt).
- Built with **Expo SDK 58 / React Native 0.88** (New Architecture, Hermes).
- Distributed through **GitHub Releases**, and for Android also prepared for **Google Play**. Both stores are strict with
  apps that save media from other services, and Apple's takes none:
  - Android: a signed `.apk` the user installs directly. Google Play gets the same app as an `.aab`, with updates from there.
  - iOS: an unsigned `.ipa` the user sideloads (AltStore, SideStore, Sideloadly, TrollStore).
- English only for v1, but every user-facing string lives in one module so it can be translated later.

## Hard rules (non-negotiable)

1. **X only.** The app accepts links to X posts (x.com / twitter.com). Anything else gets a friendly "only X links" hint.
2. **No sign-in, ever.** No accounts, no cookies, no X login, no "connect your account". If X hides a post from logged-out viewers (sensitive, protected, age-restricted), we explain that plainly and stop there: no other source is asked to get around it. We never suggest signing in.
3. **Private by design.** No analytics, no tracking, no ads, no servers of our own. The app talks only to the hosts it needs to find a post and download it: FxTwitter's and VxTwitter's public APIs and X's own page for embedded posts, X's short-link hosts (`t.co`, `pic.x.com`, `pic.twitter.com`, looked up one hop at a time and never followed off X) and X's media CDN. Everything saved stays on the device: the app uploads nothing, and only the phone's own backups can copy it (such as iCloud Photos or Google Photos, like any other picture; what the app itself remembers, the history of the last 200 saved items, the last 50 links and that its tour was seen, is left out of iCloud Backup and of Android's backup to Google Drive). **Clear**, above each of the two lists, deletes what that list shows.
4. **Every state is designed.** Idle, typing, detected, resolving, ready, downloading, saving, done, and every error each get deliberate visuals, copy, motion and haptics. Nothing ever shows a raw stack trace or an empty screen.
5. **UI and UX must be top notch.** Modern, fast, delightful, accessible, and native-feeling on both iOS and Android.

## Who it's for and the jobs to be done

| #   | Situation                                           | Job                                        | Target effort                                     |
| --- | --------------------------------------------------- | ------------------------------------------ | ------------------------------------------------- |
| 1   | Scrolling the X app, sees a video they want to keep | Share → X Downloader → Save                | **1 tap** after the share sheet                   |
| 2   | Copied a post link                                  | Open X Downloader → Paste → Save           | **2 taps**                                        |
| 3   | Has a link from somewhere else (chat, email, notes) | Paste or type it into the one input → Save | **Paste + 1 tap**                                 |
| 4   | Just saved something and wants to send it on        | Share, in the list of downloads            | **1 tap**, 2 when the post has text to send along |
| 5   | Wants the words of a post                           | Copy text or Share text                    | **1 tap** on a post of text only, else 2          |
| 6   | Looks for something saved days ago                  | The history, on the same screen            | **Open the app**; 1 tap opens the post again      |

## How X data is fetched (and what it allows)

The engine runs entirely on the phone and has **three independent sources** for a post, so that no single one has to
work: FxTwitter's public API, X's own page for embedded posts, and VxTwitter's public API, asked in that order. The next
one joins in when one fails or takes longer than 3 seconds, and the first full answer wins
([ARCHITECTURE.md](./ARCHITECTURE.md) says how they're used). An answer known to lack the post's media counts as a
failure. A reason why X doesn't show the post (protected, sensitive, age-restricted, suspended, deleted…) is an answer
too, and so is X's own page not showing it, even without a reason: no other source is asked then (hard rule 2). When the
other two have a sensitive post, X's own page decides whether it's shown. No API keys, no access tokens, no accounts.

X gives an embedded post only to its own page, so the app opens that page in a web view nobody sees, takes the post as
it arrives and closes the page, which never gets to load pictures or videos. An Android phone whose web view is turned
off or missing does without this source. FxTwitter and VxTwitter are independent open-source projects run by other
people. Like any website, they see which post is asked for and the phone's IP address.

Short links (`t.co`, `pic.x.com`, `pic.twitter.com`) are looked up one hop at a time, at most 3, reading where each
points without following it, so resolving one never contacts x.com, or anywhere a link leads off X. Post and short-link
requests never send or store cookies, and the web view starts without any.

Media files download straight from X's CDN (`video.twimg.com`, `pbs.twimg.com`), and images (thumbnails, photos,
avatars) come only from there too, avatars from `pbs.twimg.com` alone. Any other URL in an answer is dropped: X's
default avatar (on `abs.twimg.com`) isn't shown, and a post whose media are all elsewhere fails as `x_changed`.

What a post gives us (any field may be missing; design for absence):

- **Post:** id, full text (may include links, @mentions, #hashtags; X's page has only the first 280 characters of a long
  post), created date, language, `possibly_sensitive`, like count, reply count. Repost counts come from FxTwitter and
  VxTwitter only and view counts from FxTwitter alone; don't design around them.
- **Author:** display name, @handle, avatar URL (several sizes), blue/business/government verification,
  avatar shape (circle for people, rounded square for organizations).
- **Media:** any number of items, usually up to 4, each a `video`, `animated_gif` or `photo`:
  - poster/thumbnail URL (several sizes), original width × height, aspect ratio;
  - videos: duration and **3–5 MP4 variants** (for example 480×270, 640×360, 1280×720, 1920×1080; vertical 320×568 …
    720×1280; square 320×320 … 720×720), each with a bitrate. The files are 2 to 12 times smaller than bitrate ×
    duration, so their sizes come from X's file server, asked right after the post is found. VxTwitter gives only the
    best variant, and only one of the videos in a card;
  - GIFs: X stores them as a **single silent looping MP4** (no duration, no quality choice);
  - photos: JPEG, PNG or WebP, downloadable at original size.
- **Quoted post:** the media sometimes live in the quoted post. When a post has none of its own, we offer those.
- **Unavailable posts** come back with a reason: from X's page as a _tombstone_ with X's own human-readable sentence
  (for example "This Post is from a suspended account."), from FxTwitter as one word (`deleted`, `suspended`,
  `private`). VxTwitter gives none. We explain each reason in our own words, and add X's only when they say more,
  without any sentence asking the reader to log in or sign up.

Out of scope for v1: Spaces (audio rooms), live broadcasts / replays, whole X Articles, the polls inside posts, links
that are not posts. A post with a poll still opens with its text, and one that shares an Article with the Article's
title and first lines.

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

A link that arrives by paste or share is looked up at once; a typed one waits for **Find post** or the keyboard's Go.
From then on the input says whose post it is ("Post by @nasa", or "X post" when the link doesn't tell). Feedback while
typing: nothing while the input is empty or holds a link to a post, and gentle inline hints for near-misses ("That's a
profile, not a post", "X Downloader can't open YouTube links"). Text that holds no link gets its hint only once it's
submitted ("Paste a link to a post on X"). Hints never shout.

## Core flows

The app is one screen: a title, a middle that shows the post, the downloads or what went wrong, and a dock at the bottom
with the input and one main button. The quality sheet is the only other one, and it opens over the first. At the first
start a short tour stands in the screen's place (G).

### A. Share from the X app (primary)

1. In X: Share → X Downloader (Android share target), or on an iPhone Share → Share via → X Downloader (iOS share
   extension).
2. X Downloader opens straight into the post, already looking it up (a skeleton that matches the final layout).
3. Ready → one prominent **Save** action, at the best quality. Nothing is saved without that tap.
4. Done → a short success moment (motion + haptic) and the item in the downloads list, "Saved to Photos", with
   **Share**. On Android the main button then leads **Back to X**.

### B. Copied link

On launch, or when returning to the app:

- **Android** reads the clipboard once the app has focus. When it holds an X post link the app hasn't offered before,
  the dock shows that link, and **Paste link** opens it.
- **iOS** only asks whether a link was copied, which shows no permission alert, and says "Copied a link? Tap Paste." The
  main button is the system's own Paste control, which hands the link over.

Nothing is looked up before that tap. Never show clipboard contents that aren't an X post link, and never nag twice for
the same link: the app remembers the last 50 it offered or opened. iOS can't tell which link was copied, so there the ×
puts the hint away until something new is copied.

### C. Paste or type

The input takes a pasted or typed link, with a clear button. A paste looks the post up at once; **Find post** or the
keyboard's "Go" submits a typed one. With nothing in the input, the main button pastes from the clipboard. Detection
feedback as described above.

### D. Preview and choose

- Author row (avatar, name, @handle, verification, age), post text (cut to a few lines, with "more"), and below the
  media the likes, replies and date.
- Media are still pictures with type badges (a video's duration, GIF); nothing plays in the app. One item is a large
  picture; two to four sit in a grid; more than four, large text sizes and a screen reader get a list. All items are
  selected by default; tap to toggle. A link to one item (`/video/2`) selects only that one.
- A post that is only marked as sensitive, and whose media X still gives, opens with its media covered until **Show**.
  It can be saved without uncovering it. When X hides the media, the app says so and stops there.
- Quality: every post starts at Best. The quality button beside Save opens a sheet listing every MP4 variant as "1080p ·
  24 MB" style rows (resolution label from the short side, file size, a "Best"/"Data saver" tag; Data saver is the
  best at 480p or below). For several videos the sheet sets Best or Data saver for all of them, where a smaller file
  exists, or each one on its own. GIFs and photos have no picker.
- Primary action label adapts: "Save video · 24 MB", "Save GIF", "Save photo", "Save 3 items".
- A post of text only opens with its whole text: **Copy text** is the main button, with Share text beside it. A post
  with a poll or a link preview counts as one.
- The `•••` menu has Open in X, Copy link, Copy text, Share link and Share text.

### E. Download, save, done

- A download that clearly won't fit in the free space stops before it starts (`storage_full`).
- Real progress: percentage, bytes downloaded / total, speed, time left; multiple items show per-item and overall
  progress. At most two download at once. An iPhone gets all of them at once, because it may put off what an app starts
  in the background.
- Without a connection a download waits, and goes on by itself once it's back.
- Cancel at any time until the save to Photos starts (with Undo, no scary confirmations). That brief save can't be
  stopped once started.
- Saving to Photos happens right after download, with its own brief "Saving…" beat.
- iOS downloads run in a background session, so they go on when the app is left; one that finishes there is saved when
  the app is opened again. On Android they go on as long as the system keeps the app running. Closing the app ends its
  downloads, and the next launch clears what they left.
- Success: celebratory but quick (≤ 1 s), a success haptic, then calm actions.

### F. The downloads list

From the moment Save is tapped, the middle of the screen lists what is saving and saved, newest first, one row per item:
its thumbnail and type, the author's name and @handle, the post's link (it opens the post in X), and how it's doing: a
bar with the percentage, "Saved to Photos · 23 MB", or that it failed. Each row has one button: cancel while it
downloads, Retry once it failed, **Share** once it's saved. While the file goes to Photos there is none. When the post
has text, Share asks whether to send it along as the caption or the file alone.

A finished row leaves the list with a swipe or a long press, and **Clear** takes all of them off, both with Undo.
Neither ever deletes anything from Photos or the gallery.

Below it is the **History**: what was saved before this visit, one card per day ("Today", "Yesterday", "Dec 28"). It's what
the app opens on, once something has been saved. Each row has its thumbnail, who posted it, and its type, length and size. A
tap opens the post again. **Share** sends the file on where the app can reach it: on Android from the gallery, on an iPhone
until the app is closed. Rows leave as above, and the history has a **Clear** of its own. The app remembers the last 200
items, on the phone only, and says so at the end of the list.

### G. First run

There is nothing to set up. Opened from its icon for the first time, the app shows "How it works", a tour of three small
moving pictures: share a post from X, or copy its link, then tap Save. It teaches the best way to use the app, sharing,
which the screen itself can't show. **Skip** leaves it at any time, and it comes by itself only once. Whoever opens the
app with a share or a link knows already, and never gets it. **How it works**, on the empty home screen and at the end of
the history, opens it again. Its last step links to the privacy policy.

The app follows the phone's light or dark theme. Permissions are requested **in context** (Photos access only at the
first save), never upfront.

## Saving and permissions

- iOS: request **add-only** Photos permission at the first save (`NSPhotoLibraryAddUsageDescription`).
  Add-only access cannot create albums, so items land in Recents. Never request full library access.
- Android: save into the shared gallery as an "X Downloader" album (`Pictures/X Downloader`, videos included); Android
  11+ needs no permission for this (Android 10 and older ask for storage access at the first save).
- If permission is denied: explain, and offer **Allow access** (the system's question again where it can still be asked,
  otherwise the phone's settings; the save finishes by itself once access is on). iOS ends an app whose Photos access is
  changed in Settings, so on iPhone the app says beforehand to save the post again. A single item can also be shared
  instead (share sheet, Save to Files).
- The app keeps no copies of its own. A downloaded file stays in its cache only for Share and Retry, until its row
  leaves the list or the app is next launched. The history holds facts about the items, never their files.

## Error taxonomy

Every error has a code, a calm title, one sentence of explanation and a primary action. Messages never blame the user,
never mention signing in and never show technical details. A link that can't be opened gets an inline hint when it was
typed or pasted, and a card when it was shared or hid behind a short link.

| Code                 | When                                                                                                                | User-facing intent                                                                        | Actions, the primary first                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `invalid_link`       | Input holds no link we recognize                                                                                    | "Paste a link to a post on X"; as a card, "No X link found"                               | None; on the card, Paste                        |
| `not_x_link`         | Link to another site (YouTube, Instagram, …)                                                                        | "X Downloader can't open YouTube links"; as a card, "X Downloader only works with X"      | None; on the card, Try another link             |
| `unsupported_x_link` | X link that isn't a post (profile, list, Space, broadcast, Article)                                                 | "That's a profile, not a post"; as a card, "This link isn't a post"                       | None; on the card, Try another link             |
| `not_found`          | Post doesn't exist, or a short link leads nowhere                                                                   | "This post doesn't exist anymore", "This link doesn't work"                               | Try another link                                |
| `unavailable`        | X doesn't show the post or its media: protected, sensitive, age-restricted, suspended, withheld, deleted or removed | The reason, framed kindly; no sign-in CTA                                                 | Try another link, Open in X                     |
| `no_media`           | Nothing to save or read, or a broadcast, Space or stream that has no file                                           | "No video in this post" (+ what it does contain)                                          | Try another link, Open in X                     |
| `rate_limited`       | Too many requests (HTTP 429)                                                                                        | "X needs a short break" + auto-retry countdown                                            | Retry now                                       |
| `offline`            | No connectivity                                                                                                     | "You're offline"; retries by itself when back online                                      | Retry                                           |
| `network`            | Timeout / DNS / TLS / 5xx                                                                                           | "Couldn't reach X"; retries by itself when a lost connection returns                      | Retry                                           |
| `x_changed`          | No source gave an answer we can read: unknown format, refused request, media missing or off X's servers             | "X changed something on their side"; if trying again doesn't help, an update usually does | Retry, Check for updates                        |
| `download_failed`    | Media download failed or broke mid-way                                                                              | "Download stopped at 42%"; Android goes on from there, iOS starts again                   | Retry                                           |
| `storage_full`       | The file won't fit, or the device ran out of space                                                                  | "Not enough space", and how much to free up                                               | Save in a smaller quality that fits, else Retry |
| `permission_denied`  | Photos access denied                                                                                                | Explain; Android finishes the save once access is on; on iPhone it has to be made again   | Allow access, Share                             |
| `save_failed`        | Writing to Photos failed                                                                                            | "Couldn't save to Photos"; the file can still be shared                                   | Share instead                                   |
| `unknown`            | Anything else                                                                                                       | "Something went wrong"                                                                    | Try again, Known problems                       |

When a post seems to be gone but X itself couldn't be asked, the app doesn't claim to know: "Couldn't find this post",
with Retry first. Open in X is left out for a deleted post. The share sheet takes one file, so there's no Share for a
save of several items: when Photos refuses them, the action is Retry. When only some items fail, the others stay saved:
"Saved 3 of 4 · 1 couldn't download", with **Retry 1 item**.

Global safety nets: two crash screens, one for the screen and one for the whole app (Try again, Copy error details,
Known problems); an "Offline" status in the header; and graceful handling of every async failure. The details a crash
screen copies hold the app's and the phone's version and the error, without links, handles or addresses.

## Quality bar

- Perceived speed: link detection < 16 ms (local), skeleton within 100 ms, haptic on every meaningful step. On long
  shared or copied text, detection time grows only linearly with its length (in Node, about 20 ms at worst for 100,000
  characters); the Android clipboard is read up to 4,000 characters, and the iOS share extension passes at most 2,000 in
  its link.
- Motion: 60/120 fps on the UI thread (Reanimated); respects Reduce Motion.
- Accessibility: VoiceOver/TalkBack labels and hints, Dynamic Type up to at least 200% without clipping key actions,
  44×44 pt minimum targets, WCAG AA contrast in both themes, progress announced at meaningful milestones.
- Both light and dark themes are first-class; the app follows the system.
- No layout jank: skeletons match final layout; images fade in; nothing jumps.

## Non-goals (v1)

Accounts or sign-in of any kind · other platforms (YouTube, Instagram, TikTok…) · Spaces, broadcasts, live video · a
library of files, a player or settings of its own · audio-only extraction or GIF conversion (needs ffmpeg) · cloud sync ·
ads, analytics, tracking · Apple's App Store.
