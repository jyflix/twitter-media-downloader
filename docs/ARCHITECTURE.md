# Architecture

X Downloader is an Expo (SDK 58) app for Android and iOS. It has no backend of its own: the phone looks posts up,
downloads the files and saves them.

```
┌──────────────────────────────────────────────────────────────────────────┐
│ src/app            Expo Router routes: Save, the quality sheet, layout   │
│ src/features       what the Save screen is made of                       │
│   save · post · downloads · quality · errors · toast · transfers         │
│   tour · shell                                                           │
│ src/ui             UI building blocks          src/theme   design tokens │
│ src/components     the crash screens           src/copy    every string  │
├──────────────────────────────────────────────────────────────────────────┤
│ src/core           app services (React Native / Expo modules)            │
│   posts      load posts: cache, short links, slow hints, self-healing    │
│   downloads  job queue: download → save to Photos → keep for Share       │
│   history    what was saved, for the next time the app is opened         │
│   client · hidden-pages · downloader · files · saver · share             │
│   clipboard · haptics · network · pages · persist                        │
├──────────────────────────────────────────────────────────────────────────┤
│ src/engine         pure TypeScript, no React Native imports, unit-tested │
│   links      parse anything the user pastes, types or shares             │
│   client     looks a post up; follows short links (short-links · http)   │
│   sources    where a post can come from, and which one to ask when       │
│   normalize  raw post → Post / Media model; tombstones → errors          │
│   media · text · quality · format · filenames · errors · mock            │
└──────────────────────────────────────────────────────────────────────────┘
```

Dependencies only point down: screens and features use `core` and `engine`; `core` uses `engine` (and, in `share.ts`,
the strings of `src/copy`); `engine` uses nothing but what it is given: the platform `fetch`, and `openPage`, which
opens a web page out of sight.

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
- **`client.ts`**: `createXClient` looks posts up (`sources/`), asks for the sizes of their files (`file-sizes.ts`) and
  follows short links (`short-links.ts`).
- **`sources/`**: where a post can come from. X's embed endpoint (`cdn.syndication.twimg.com/tweet-result`) answers only
  X's own embed page and gives everyone else a 403, so the engine has several independent sources and none of them has
  to work:
  1. `fxtwitter.ts`: FxTwitter's public, documented API (`api.fxtwitter.com/2/status/{id}`). It knows the most: every
     quality, media inside cards, and why a post is gone.
  2. `embed-page.ts`: X's own page for one embedded post (`platform.twitter.com/embed/Tweet.html`), which the app opens
     out of sight (`src/core/hidden-pages.ts`). The page asks X for the post by itself, as on any website. A small
     script takes the answer and hands it to the app, and the page never gets it: with nothing to draw, it contacts only
     `platform.twitter.com` and `cdn.syndication.twimg.com`. The script also keeps the page's usage reports from being
     sent. Android can run it too late, after the page has asked; then the page starts over, once. X leaves the files of
     an app or video card out of the post's own list, so they are read from the card's description, in a quoted post too.
     Older cards only name a playlist: then the answer lacks the video, and the next source is asked.
  3. `vxtwitter.ts`: VxTwitter's public API (`api.vxtwitter.com/i/status/{id}`). It sees some posts the others can't,
     posts that X hides from signed-out people among them. It gives each video in its best quality only, gives one of the
     videos in a card, and never says why a post is missing.

  Each one turns its answer into the shape X's embedded posts have, so everything after it is the same code.
- **`sources/lookup.ts`**: which source is asked, and when. They are asked in the order above (X's page only when the
  app can open it).
  - The next one joins in when a source fails, or hasn't answered within 3 s. The first full answer wins and the rest
    are cancelled.
  - An answer known to lack the post's media is a failure of that source: shown as it is, a video post would look like
    text only. X's page cuts long posts after 280 characters; such an answer without media is used only when nobody has
    the whole text.
  - What X or the author decided about a post ends the lookup, and no other source is asked to get around it. A reason
    counts whoever gives it: suspended, protected, age-restricted, sensitive media that X hides, withheld, against X's
    rules, deleted, media removed. X's own page saying that a post isn't available counts without a reason, too; another
    service may just have trouble with it. A broadcast, a Space or a video that only streams ends the lookup as well:
    there is no file to find. A post that isn't found does not end it: the next source is asked.
  - X hides some sensitive posts from people who aren't signed in, and the two services may have them all the same. So
    their answer for a sensitive post waits for X's own page, however slow that is, and the page decides whether the post
    is shown, and which of its media. Only the text still comes from the answer that waited, where the page has cut it.
    When the page has no such post, it isn't shown. When the page can't be asked, the post is shown only if neither
    service calls it unavailable.
  - `lookup-model.test.ts` runs the lookup through every combination of what a post can be, how each source is doing,
    what the services know, and who is asked first. A change to these rules belongs there first.
  - A source that kept a lookup waiting for 3 s, or that asked for a pause (429), is asked last for the next 2 minutes,
    or longer when the pause is. One that fails quickly keeps its place.
  - When all of them fail, the user sees the failure that says most about the post. When that is "not found" or "not
    available" and X itself didn't say so, the error is marked `EngineError.unsure`: the other services say the same
    when they can't reach X. Retry is then the main button.
  - An answer that another source may beat the next time is marked `Post.provisional`: a text that X's page cut, and
    everything from VxTwitter. It is good to show and to save from, but it isn't kept in the cache
    (`src/core/posts.ts`).
- **`http.ts`**: one request. It never sends or stores cookies (`credentials: 'omit'`; expo/fetch defaults to
  `'include'`), and every failure maps to one error code: 404 → `not_found`, 429 → `rate_limited` (with the server's
  retry delay), 5xx and transport errors → `network`, 400, 401, 403 and unparseable bodies → `x_changed`, other 4xx →
  `unknown`, timeouts after 15 s (reading the body included) → `network`, caller aborts → `cancelled`. An error status
  keeps its code even when its body is lost. Two answers mean something of their own: an empty one in X's page is
  `not_found`, and `"code": 401` in FxTwitter's is a protected account.
- **`short-links.ts`**: Short links are resolved one hop at a time, at most 3: a `HEAD` request to `t.co`, `pic.x.com`
  or `pic.twitter.com` that doesn't follow the redirect (`redirect: 'manual'`), whose `Location` is then classified
  locally. When the host answers with a page instead, as `t.co` does for browsers, a `GET` reads where that page would
  go. Resolving a link never contacts x.com, or anywhere a short link leads off X. That relies on expo/fetch being the
  global `fetch`: React Native's own (kept by `EXPO_PUBLIC_USE_RN_FETCH=1`) ignores `redirect` and would follow the link.
- **`normalize.ts`**: validates the raw response and builds the `Post`: author and verification, display text with
  expanded links and rich segments (`text.ts`), stats, every video/GIF/photo (`media.ts`: MP4 variants sorted best
  first with labels like `1080p`, original-size photos, sized thumbnails), and media from a quoted post when the post
  itself has none. Tombstones become `unavailable` errors with X's own explanation and a reason code; the explanation
  drops any sentence asking the reader to log in or sign up (`errors.ts`), while the reason code still comes from X's
  full text. A sensitive post whose media X hides is `unavailable` too, and so is any post whose media X has all
  disabled. A post without media that holds text (with a link preview or a poll, or on its own) is still a `Post`,
  whose text the Save screen offers to copy or share; other posts without media become `no_media` with what they do
  contain. Only `https` URLs on X's media servers reach a `Post`: `video.twimg.com` or `pbs.twimg.com` for media and
  thumbnails, and `pbs.twimg.com` alone for avatars (X's default avatar is on `abs.twimg.com`, so an author who kept
  it has no avatar URL). The host must match exactly: a port, user info or a look-alike such as
  `pbs.twimg.com.example.com` doesn't pass. A video's or GIF's thumbnail elsewhere is left empty and the item stays
  downloadable; photos, MP4 variants and streams elsewhere are dropped, and an item left with nothing to download is
  skipped. A post keeps whatever media are left, or else its quoted post's; when neither has any and some were dropped
  for their host, it fails as `x_changed`, with their origin in the details.
- **`file-sizes.ts`**: how big a post's videos and GIFs are. X names a bitrate for each quality, but it's a ceiling:
  bitrate × duration comes out 2 to 12 times bigger than the file. So X's file server is asked with a `HEAD` request for
  each, and each answer counts as it comes. A size it doesn't tell stays unknown.
- **`quality.ts`**: picks the variant for "Best", where every save starts, or "Data saver" (480p at most, or the
  smallest there is), and finds the one the user picked by hand, by its URL or label.
- **`mock.ts`**: a drop-in client with canned posts and error scenarios, keyed by post ID: `1001`–`1013` posts with
  media (`1009`: disabled by X), `4040` and `4041` posts that aren't there, `4100`–`4107` posts X doesn't show, `4200`–`4205` posts
  without media, `4290` and `4291` rate limits, `5000`–`5016` trouble with the network, the download, the space or the
  save, and `9000` a screen that crashes. The web preview and `EXPO_PUBLIC_ENGINE=mock` builds use it.

Tests (`src/engine/__tests__`, `src/engine/sources/__tests__`) run every fixture in `src/engine/__fixtures__` through the
normalizer and cover link parsing (its time on long input, and its answers against the parser it replaced), the host of
every image and media URL in a `Post`, each source against answers recorded from it, when the lookup asks which source,
error mapping and formatting.

They only ever see recorded answers, so they can't notice X or a service changing. **`npm run check:x`**
(`src/engine/__live__`) can: it loads real public posts through the engine, from all sources together and from each one
alone, fetches the start of every file, looks up a post that doesn't exist and a link on each of the three
short-link hosts, and opens X's page in Chromium to check that it contacts only the hosts the README lists for it,
leaves no cookies, and starts over when the script came too late. It needs a network and Playwright's Chromium, and
isn't part of CI. Run it whenever posts stop loading, and before a release.

## App services (`src/core`)

- **`client.ts`**: chooses the real client (with the platform `fetch` and `openPage`) or the mock client. `client.web.ts`
  always uses the mock with local placeholder images.
- **`hidden-pages.ts`**: `openPage` opens a web page out of sight for the engine and resolves with what its script
  posts. `HiddenPages` (`src/features/shell/components/hidden-pages.tsx`), mounted once under the whole app, draws each
  open page in a web view of its own: 1 × 1 pt, transparent, no touches, hidden from screen readers, without cookies,
  storage or cache, kept on the sites it was opened for (X has this page at two addresses, `platform.twitter.com` and
  `platform.x.com`), and gone as soon as the page has answered. Android's web views come from another app, which can be
  turned off or missing, and making one then would close X Downloader. So `openPage` first asks the native module in
  `modules/web-view-check` whether one can be made. If not, or when nothing draws the pages, it fails at once and the
  lookup goes on without that source.
- **`posts.ts`**: `loadPost()` loads a post for the Save flow and reports each step. It follows short links, keeps the
  last 40 posts for 10 minutes (`provisional` ones aren't kept), and raises a `slow` hint after 4 s and a `verySlow` one
  after 7 s so the UI can say it's still working. A `network` failure within 10 s is tried once more, 1.5 s later,
  without the user seeing it; a timeout isn't. A lookup during which the app was left is tried once more after a timeout
  too, as soon as the app is back: the system suspends the app, and the lookup's requests and time run out. A post it has
  found waits up to 400 ms for the sizes of its files, and is reported once more for each one that comes later. Two kinds
  of error heal themselves: a rate limit starts the load over when its wait is up (for waits up to 90 s, three times in a
  row at most), and an offline or network error half a second after the connection comes back. It reports `offline`
  instead of a network error or a timeout when the OS says the device is offline. Once a post has loaded, its images are
  fetched ahead, into the image cache in memory and on disk.
- **`downloads.ts`**: a zustand store of download jobs grouped in batches (one batch per Save action). It lives in
  memory only: a job the app is killed in is gone, and the next launch deletes the files it left. Jobs go
  `queued → downloading → saving → done`, or `failed` / `cancelled`. At most two run at once, the newest save first.
  iOS gets them all at once, because it may put off what an app starts in the background.
  Progress is throttled to about 8 updates a second with a smoothed speed for time-left estimates. An iOS download that
  finishes while the app is in the background waits as `ready`. On return it is saved by itself, or, when that could
  bring up the Photos prompt for a post no longer on screen, its row offers Save.
  - Space: when both the size and the free space are known, a download that wouldn't fit (with a 10 % + 50 MB margin,
    and what the other running downloads still need) fails with `storage_full` before it starts. Free space is measured
    again when the user comes back to the app.
  - Connection: when the phone goes offline, running downloads pause with their bytes kept, and go on half a second
    after the connection is back. Online, a download without new bytes is resumed once after 20 s and fails after 40 s.
    A transfer that drops is tried once more after 1.5 s when nothing is lost by it: on Android, which goes on from the
    bytes it has, and before the first byte. iOS keeps nothing of a transfer that fails part-way. Only time in the app
    counts, and each return allows both once more: iOS goes on with a download while it suspends the app, which hears of
    the bytes on return, and Android freezes an app that's left and may cut its connections.
  - Refusals: when a media URL is refused (403, 404 or 410) before the first byte, the post is looked up again, once,
    for a fresh one, and the space is checked again, since the new file may be another quality. A file that Photos
    refuses is offered to it once more after 1 s.
  - No space and no Photos access stop the rest of the batch. A failed job remembers its stage, so retrying after a
    Photos problem doesn't download again, and saves blocked by Photos access run by themselves once the user comes back
    with access turned on. iOS rarely lets it come to that: it ends an app whose Photos access is changed in Settings.
  - Cancelling holds the job, bytes kept, for as long as Undo is offered; its slot is free at once. When that time is
    up, or the app goes to the background, the job is cancelled for good, however long the native transfer takes to
    stop: each run checks that it is still the job's current one before it changes anything. A save to Photos that has
    started can't be cancelled: the job finishes.
  - The finished file stays for Share while its row is on the downloads list, and goes when the row has left it for
    good.
- **`downloader.ts`**: one download with `expo-file-system` download tasks: real byte progress, pause and resume,
  cancellation, and on iOS a background URL session so a short trip out of the app doesn't kill it. A cancel settles at
  once, even when the native task never does (a cancelled Android task can stay pending forever); the task is released
  only once it settles, and anything it leaves behind is deleted. Only our own cancel counts as `cancelled`: a dropped
  connection (Android reports "Software caused connection abort") is a retryable `download_failed`, which `downloads.ts`
  turns into a pause when the device is offline. A full disk mid-download is `storage_full`.
- **`saver.ts`**: saves to the system photo library with `expo-media-library`. iOS asks for add-only access at the first
  save and never for full access. Android writes to `Pictures/X Downloader` through MediaStore (no permission on Android
  11+), and finds a saved file again when Share needs it and the app's own copy is gone. On iOS the app may only add to
  Photos, so it never looks there.
- **`files.ts`**: the app's own files, all in `Caches/downloads`, which the system may empty. Each download attempt
  writes into a folder of its own (`Caches/downloads/<job>-<attempt>/`), so two attempts never share a file. Free space
  comes from the legacy `getFreeDiskStorageAsync` on iOS, which counts the purgeable space iOS frees for a save like
  this, and from `Paths.availableDiskSpace` on Android. `removeLegacyFiles()` deletes what earlier versions kept in
  documents. `deleteCookies()` deletes the cookies iOS keeps when a server sends some with a file or a picture, at
  launch and each time the app is left. Android's clients for those keep none.
- **`history.ts`**: what was saved, for the History below the downloads. It watches the downloads store: the moment
  Photos has an item, a few facts about it enter on top (author, link, text, the picture's address, type, length, size,
  time, X's mark that the post is sensitive, and on Android the id and name of the file in the gallery), never the file.
  The last 200 stay, one entry per item. What's removed leaves the storage at once, and an Undo writes it back. Writes
  run one after the other, and none before the stored list has been read.
- **`pages.ts`**: the web pages the app leads to, from `extra` in the app config: the repository's issues, the privacy
  policy, and where this build gets its updates.
- **`persist.ts`**: the keys the app uses in AsyncStorage. There are three. `xvideo.history` holds the History.
  `xvideo.clipboard` holds the last 50 links the clipboard suggestion doesn't offer again, because it already did, or
  because the user opened or copied them in the app. `xvideo.tour` says that the tour was seen. At launch,
  `removeLegacyKeys()` deletes what earlier versions stored.
- **`share.ts`**: the outgoing share sheet for a file, a file with its post's text, a text and a link, and parsing of
  incoming shares. A file and a text go out together through React Native's `Share` on iOS and the app's own module
  `modules/share-with-text` on Android, since expo-sharing sends a file alone. Where neither can, the text is copied and
  the file is shared alone.
- **`clipboard.ts`**: the copied-link suggestion. Android reads the clipboard when the Save screen is in front and its
  window has the focus, and offers each link once. iOS never reads it (that would trigger the paste alert); it only
  checks whether a link is there and lets the user paste with the system paste control.
- **`haptics.ts`**, **`network.ts`**: one haptic vocabulary (Android versions without the newer effects get the closest
  older one, or a vibration pattern for success and error below Android 11); connectivity helpers.
- **`timings.ts`**: how long the app waits before it shows, retries or gives up on something, in one place (the table in
  DESIGN.md 9.1; a test compares them). **`dev-aids.ts`** crashes the app on demand, in builds with the mock engine only.

Files ending in `.web.ts` are stand-ins used by the web preview, which has no file system or photo library.

Tests in `src/core/__tests__` run these services over fakes of the native modules, such as an in-memory file system that
keeps expo-file-system 58's behaviors (including an Android download task that never settles after a cancel), and check
what the config plugin does to the native projects. `src/__tests__` runs the release scripts and the Release workflow's
publish steps, and checks that the privacy promises in PRIVACY.md, the README, SECURITY.md, CHANGELOG.md, the release
notes and the engine section above match what the engine contacts. It also checks the versions and icons a build gets,
and a few design rules over the whole source.

## The screen (`src/app`, `src/features`)

The app is one screen, Save (`src/app/index.tsx`): a header, the canvas, and the Dock at the bottom with the input and
the main button. One sheet opens over it, to choose the quality (`src/app/quality.tsx`). What the canvas shows follows
the state of the Save flow (`src/features/save/screen/canvas.ts`):

| Canvas | When |
| --- | --- |
| The brand mark, with a line while the phone is offline | No post is open and nothing is listed |
| A skeleton | A post is being looked up |
| The post | The user chooses what to save, or copies or shares the text of a post without media |
| The downloads list, with the History below | From Save on, and whenever no post is open while something is listed |
| An error | The lookup failed |

Each folder of `src/features` is one part of it. Most rules are plain TypeScript, so unit tests cover them in Node, and
the components draw what the rules return.

- **`save`**: the Save flow. `machine.ts` is a pure reducer: a state and an event give the next state and a list of
  commands (load this link, start this download, play this haptic). `use-save-flow.ts` runs the commands, and turns
  shares, taps, the clipboard, loads and downloads into events. The state lives outside the screen, so the quality sheet
  reads it too. `dock-model.ts` says what the Dock shows in each state on each platform. `dock/` holds the Dock's
  measures, timing and looks, `screen/` the rules of the canvas, and `progress-announcer.ts` what a screen reader hears
  of a running download.
- **`post`**: the card of a post: author, text, numbers and media. One item is large, two to four make a grid, and more
  than four, large text or a screen reader make a list. Media that X marks as sensitive stays covered until Show. The
  `•••` menu has Open in X, Copy link, Copy text, Share link and Share text.
- **`downloads`**: the downloads list and the History, described below.
- **`quality`**: the rows of the quality sheet, and the store through which the sheet and the Save flow share the
  choice.
- **`errors`**: `errorView()` decides for every failure what the user sees: the words, the icon, the buttons, the
  haptic, and whether it retries by itself.
- **`toast`**: the toast and the Undo bar, one at a time. What Undo would bring back is only deleted or cancelled for
  good when the bar goes, or when the app goes to the background.
- **`transfers`**: what the rows of the downloads list build on: a download's words, what its buttons do, its thumbnail,
  and a clock that lets a row notice missing bytes. Also the announcer that tells a screen reader how a save ended that
  the Dock no longer follows.
- **`tour`**: "How it works", in three steps with small moving pictures. It shows once, at the first start, and again
  from the button at the top right. `store.ts` decides whether it's open. A share or a link always comes first: it
  ends the tour, or keeps it from showing, for good. While the tour covers the screen, `src/app/index.tsx` doesn't draw
  the Save screen at all, so nothing behind it can be reached, and nothing there reads the clipboard. Hardly any start
  shows the tour, so its code runs only when it does, and if it can't be drawn, the Save screen shows instead
  (`components/tour-host.tsx`). `scene.ts` holds the timing of the pictures: one clock runs each of them, and everything
  in it is drawn from where the clock is.
- **`shell`**: what surrounds the screen: the sheet's options, the offline status in the header, and the hidden pages.

**The downloads list** has a row for every item from Save on, the newest save first, the items of one post in their
order. A row shows the thumbnail with a badge (the length of a video, or "GIF"), the author's name and handle, and the
post's shortened link, which opens the post. Under them is a bar with the percent (or the size so far) while the item
downloads, "Saved to Photos · 23 MB" (Gallery on Android) once it is saved, or a word such as "Waiting" or "Failed". One
button follows the state: Cancel while it waits or downloads, nothing while the file goes to Photos, then Share, or
Retry after a failure. When the post has text, Share first asks whether to send it along. A finished row, saved or
failed, leaves with a swipe, a long press or the screen reader's Remove action, and Clear takes all of them. Both can be
undone, and neither deletes anything from Photos.

**The History** stands below it, or alone: what was saved before this visit, one card per day. A visit begins at launch, or
when the user comes back after half an hour (`visit.ts`). Until then a saved item stays among the downloads, and
`isListed()` (`list.ts`) is the one rule that says which of the two has it. A row of the History can still share its file on
Android, from the gallery, and a tap on it sends its link through the Save flow like a link from outside. The two lists read
different stores, so progress doesn't draw the History again. A post that is opened from there takes the list's place, so
`place.ts` keeps how far it was scrolled and how many rows it showed.

## Getting shared links into the app

| Platform | Mechanism |
| --- | --- |
| Android | `expo-sharing` adds a `SEND` `text/plain` intent filter. The plugin in `plugins/with-x-video.js` removes the unused `SEND_MULTIPLE` filter. The shared text arrives as `xvideo://expo-sharing`, read with `getSharedPayloads()`, whether the share starts the app or reaches it while it runs. When Android restores the app's task (after killing the process, or from Recents) with the share that started it, MainActivity swaps that intent for a plain launch, so an old share isn't replayed. A new share that arrives while such a restored app is still starting is picked up from expo-sharing (see below). |
| iOS | `expo-sharing` adds a share extension (`expo-sharing-extension`) that accepts text and one web URL. The plugin patches it to also put the shared text in the URL (`xvideo://expo-sharing?text=…`, up to 2,000 characters), so sharing still works in sideloaded builds where the app group isn't available. `share.ts` reads `text` to the end of the URL, so it must stay the last query item. The plugin also names the extension "X Downloader" in the share sheet. |

`src/app/+native-intent.tsx` turns that URL into an in-app route before anything renders: `routeForSystemPath` in
`share.ts` pulls the X link out of whatever text was shared and opens the Save screen with it
(`/?shared=<link>&at=<time>&via=share`; `at` makes sharing the same link twice a fresh navigation). Text without an X
link is passed on, cut to its first 500 characters, so the Save screen can explain what was shared instead. Any
unexpected failure opens the Save screen empty rather than crashing. A link that arrives while the quality sheet is open
closes the sheet first; the router would put a second Save screen on top of it.

The stored payloads are cleared when the Save screen has the share (`forgetShared`), not when they are read: on Android a
share can arrive while the app's screens are being made anew (after a change of the text size, for example), and the
route it leads to then reaches no one. Any other URL (the plain launch URL included) therefore first picks up a share
that expo-sharing still holds, and routes it the same way: whatever is left was never opened.

## App shell (`src/app/_layout.tsx`)

- The root layout wraps the app in gestures, the keyboard and the theme. Under them it mounts the hidden pages, the
  navigator with the Save screen and the quality sheet (Save is always under the sheet, so one opened from a link closes
  onto it), and the live region that TalkBack listens to (iOS takes announcements directly). `initDownloads()` starts the
  download manager: it follows the connection and the app's state, and deletes leftover files after the first frame.
  `startHistory()` reads the History as the app loads.
- The native splash screen stays up until the first screen has laid out (at most 2.5 s), so the first frame is already
  in place. Whether that is the Save screen or the tour is in the storage, which is asked as the app loads. The Save
  screen gets ready meanwhile, because nearly every start goes on with it; at the very first start the tour takes its
  place under the splash. A storage that fails or takes too long means no tour. The Save screen also waits for the History,
  or the brand mark would show for a moment in its place. An app opened on the sheet shows at once.
- The theme (`src/theme/theme-root.tsx`) follows the system while the app runs: light or dark, high contrast, Reduce
  Motion. It paints the root view, which shows behind the keyboard and modals, in the canvas color, and again whenever
  the app becomes active: an Android activity recreated meanwhile starts with its window's own background.
- Two error boundaries back everything up: a screen that throws while drawing shows a retry screen in its place and
  leaves the navigation usable; if the root itself fails, a whole-app retry screen replaces it. Both
  (`src/components/app-error.tsx`) are built from plain React Native views, without the app's theme, words or icons, so
  they can't be broken by whatever failed.
- Unknown routes (old links, typos) redirect to the Save screen.

## Native configuration

There are no committed `ios/` or `android/` folders. `npx expo prebuild` generates them from `app.config.ts` and config
plugins (Continuous Native Generation). The project's own plugin, `plugins/with-x-video.js`:

- adds a release signing config fed by `XVIDEO_UPLOAD_*` environment variables (the debug key when they're absent, which
  the Release workflow refuses);
- adds optional per-ABI APK splits plus a universal APK (`-Pxvideo.abiSplits=true`);
- limits the legacy storage permissions to Android 10 and older, and removes the `SEND_MULTIPLE` share filter;
- opts out of the usage statistics Android's web view would send to Google (`android.webkit.WebView.MetricsOptOut`), and
  switches off its check of addresses against Google's list of dangerous sites (`EnableSafeBrowsing`);
- refers to the string `share_into_scheme` from the manifest. expo-sharing looks it up by name when a share reaches the
  running app; shrinking the resources of a release build would drop it as unused, and the share would never arrive;
- adds a guard at the top of MainActivity's `onCreate`, before `super.onCreate`, that swaps a share intent replayed by
  a task restore (after the process was killed, or from Recents) for a plain launch;
- patches the iOS share extension as described above, and sets its `CFBundleDisplayName` to the app's name: expo-sharing
  leaves the target name (`expo-sharing-extension`), which the share sheet would show.

`modules/` holds the app's own native modules, both for Android: `share-with-text` opens the share sheet with a file and
a text together, and `web-view-check` tells whether the phone can make a web view.

`app.config.ts` keeps the permission surface minimal: add-only Photos access on iOS; on Android, read-media,
media-location, audio-recording, overlay and Wi-Fi-state permissions that libraries would otherwise add are explicitly
removed. It also turns Android Auto Backup off (`allowBackup: false`), which keeps the app's data (the History, the links
the clipboard suggestion remembers, and that the tour was seen) out of Google Drive backups.

## Builds and releases

See [RELEASING.md](./RELEASING.md). CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit tests, `expo-doctor`,
end-to-end tests against the web preview, and an Android build for every pull request and every push to `main`, except when
only Markdown files, the license or issue templates changed; iOS builds run on `main` and on demand. When Markdown
changes, `docs.yml` runs the unit tests, because some of them compare it with the code. Version tags
(`v1.2.3`, `v1.1.0-beta.1`) build signed APKs and an unsigned IPA and publish a GitHub release, marked as a prerelease
when the version has a `-` part. A final version's run also makes the bundle for Google Play.

A manual run of CI with its emulator option, or a push to `main` whose last commit has `[emulator]` in its message, also
saves real posts with the real APK on an Android emulator (`.github/workflows/check-android.yml`).
`scripts/check-android.mjs` shares a link with the app, waits for the post, taps Save, and looks for whole files in the
gallery; it works with any Android device connected over `adb`. Before that it opens the app for the first time and goes
through the tour. The first post is saved with FxTwitter and VxTwitter out of reach, so it has to come from X's own page
in the hidden web view. Then the phone's web view is turned off, and the app must stay open and say that it couldn't
reach X. With everything in reach again, a short link is shared while the app is open. The saved GIF is then shared from
the list, with the app's own copy of the file gone, so it has to come from the gallery. The app starts afresh, and the
GIF has to be in its History: it's shared from there, its post opens again, and once the History is cleared it stays
empty. A post goes from the app to the app itself through Android's share sheet. Another link is typed into the app's
own box, which has to take taps above the open keyboard, copied from there and opened with Paste link. Finally the app
is left and frozen in the middle of a long download, which has to go on when it's back.

CI's simulator option does nearly the same with the iPhone app, in the simulator of a Mac
(`.github/workflows/check-ios.yml`, `scripts/check-ios.mjs`, with WebDriverAgent to read the screen and tap). It also
shares a post through the app's own share extension, and saves one with large, bold text. Pictures of every step, in light
and in dark, are in the run's files.

Both checks depend on X, so they can fail for reasons outside this repository, and neither runs on every push.

There is no Metro configuration, on purpose. With `inlineRequires` the app would start a little sooner, but
react-native-gesture-handler then sets up its native side too late, and the first screen crashes on Android. Tree shaking is
still experimental in this SDK and saves 6% of the code.

`app.config.ts` derives the native versions from the `package.json` version, and refuses one that isn't `x.y.z`
(optionally with `-prerelease` and `+build`) or whose minor or patch is 1000 or more: every command that reads the app
config then fails. The build number packs x.y.z, 1.4.2 → 1004002, as Android's `versionCode` and iOS's
`CFBundleVersion` (the app's and its share extension's). A prerelease shares its final release's build number
(1.1.0-beta.1 → 1001000), so neither the final nor a later beta of it has a lower one than what it installs over
(Android refuses only a lower `versionCode`). iOS's version string (`CFBundleShortVersionString`) takes only x.y.z, so
a prerelease carries its final version there (1.1.0), in the share extension, and in `Constants.expoConfig.version`;
Android's `versionName` and `Constants.expoConfig.extra.releaseVersion` keep the whole version.
