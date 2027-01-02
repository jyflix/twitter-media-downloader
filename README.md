<p align="center">
  <img src="docs/images/icon.webp" width="96" alt="">
</p>

<h1 align="center">X Downloader</h1>

<p align="center">
  <b>Save videos, GIFs and photos from public X (Twitter) posts to your phone.</b><br>
  One or two taps. No account, no ads, no tracking.
</p>

<p align="center">
  <a href="https://github.com/jyflix/twitter-media-downloader/releases/latest"><img alt="Download the latest version" src="https://img.shields.io/github/v/release/jyflix/twitter-media-downloader?label=Download&color=446F00"></a>
  <img alt="For Android 7.0 and newer" src="https://img.shields.io/badge/Android-7.0%2B-3DDC84?logo=android&logoColor=white">
  <img alt="For iOS 16.4 and newer" src="https://img.shields.io/badge/iPhone-iOS%2016.4%2B-555?logo=apple&logoColor=white">
  <a href="https://github.com/jyflix/twitter-media-downloader/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/jyflix/twitter-media-downloader/actions/workflows/ci.yml/badge.svg?branch=main&event=push"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p align="center">
  <img src="docs/images/post.webp" width="190" alt="A post with a video, ready to save">
  &nbsp;
  <img src="docs/images/several.webp" width="190" alt="A post with a video, a GIF and a photo, all of them selected">
  &nbsp;
  <img src="docs/images/saving.webp" width="190" alt="A video being saved, with its progress, its speed and the time left">
  &nbsp;
  <img src="docs/images/history.webp" width="190" alt="The History in dark mode: what was saved before, day by day">
</p>
<p align="center"><sub>The posts in these pictures are made up.</sub></p>

## What it does

- **Share from X, tap Save.** In the X app, tap Share on a post and choose X Downloader. The post opens, ready to save.
- **Or bring a link.** Any link to an X post works: x.com, twitter.com, a short `t.co` link, an fxtwitter or vxtwitter
  link, a link inside other text, even just the post's number. On Android the app offers the link you've just copied.
- **Everything in the post.** Every video, GIF and photo, or those of the post it quotes when it has none itself. Tap one
  to leave it out.
- **The quality you want.** It starts with the best. The quality button shows every size X has, and how big each file is.
- **You see what happens.** Size, speed and time left. Cancel, undo, try again. Without a connection it waits, and goes on
  by itself.
- **Share what you saved** right from the list, with the post's text as the caption if you like.
- **Find it again.** What you saved before is on the same screen, day by day. Tap an entry to open its post again. The
  history stays on your phone, and you can clear it at any time.
- **The words, too.** Copy or share the text of a post, even of one without any pictures.
- **Plain answers when something is wrong:** a deleted, protected or age-restricted post, a full phone, X asking for a
  break.
- **At home on your phone.** Light and dark, haptics, large text, screen readers, reduced motion.

## Download

Get it from **[Releases](https://github.com/jyflix/twitter-media-downloader/releases/latest)**. X Downloader isn't in
the App Store, whose rules are strict about apps that save media from other services. It doesn't update itself either:
when there's a new version, install it over the old one. To check a file, compare it with `SHA256SUMS.txt`, which comes
with every release.

### Android

Android 7.0 or newer.

1. On your phone, open the [latest release](https://github.com/jyflix/twitter-media-downloader/releases/latest) and tap
   **`X-Downloader-…-android-arm64-v8a.apk`**. It's the right one for almost every phone since 2017. Not sure? Take
   **`…-android-universal.apk`**, which works on all of them.
2. Open the file. If Android asks, allow your browser to install apps, then tap **Install**.

Android is careful with apps from outside Google Play. Your browser may warn you about the file: keep it. And Google Play
Protect may say that it hasn't seen this app before: tap **Scan app**, and install it when the scan is done.

### iPhone and iPad

iOS 16.4 or newer.

The iPhone app is new. It's built from the same code and saves real posts in Apple's simulator, but we haven't tried it on a
real iPhone yet. If you do, [tell us how it went](https://github.com/jyflix/twitter-media-downloader/issues).

iPhones take apps from outside Apple's store only by a detour: you need a helper, your Apple ID and, the first time, a
computer. Download **`X-Downloader-…-ios-unsigned.ipa`** (it's called unsigned because the helper signs it, with your
Apple ID) and use one of these:

- **[AltStore Classic](https://altstore.io) or [SideStore](https://sidestore.io):** put the store on your iPhone as its
  guide says, then open the file with it. If it asks about app extensions, keep them: that's what puts X Downloader into
  the share sheet. (AltStore *PAL* can't open files: it only has apps that Apple has checked.)
- **[Sideloadly](https://sideloadly.io)** (Mac or Windows): connect your iPhone, drag the file in, and sign in with your
  Apple ID *in Sideloadly*. X Downloader itself never asks for any account.
- **[TrollStore](https://github.com/opa334/TrollStore)** (only for iOS 16.4 to 16.6.1, 16.7 RC and 17.0): open the file with it.

Except with TrollStore, two more steps before the first app opens, be it the store or X Downloader:

1. Turn on **Developer Mode** under **Settings → Privacy & Security → Developer Mode**, which iOS wants for apps signed with
   your own Apple ID. Tap **Restart**, unlock your iPhone, tap **Turn On** and enter your passcode. (The switch only shows
   up once such an app is installed.)
2. Trust yourself as the developer under **Settings → General → VPN & Device Management**.

With a free Apple ID, an app installed like this stops opening after 7 days unless it's renewed. SideStore does that on the
iPhone itself, AltStore and Sideloadly with the help of your computer. With TrollStore nothing has to be renewed.

If X Downloader is missing from the share sheet (in the X app: **Share → Share via**), tap **More** at the end of the
row of apps and turn it on.

## How to use it

| You're… | Do this |
| --- | --- |
| In the X app | **Share** under the post, on an iPhone then **Share via** → **X Downloader** → **Save** |
| Holding a copied link | Open X Downloader → **Paste link** (Android) or **Paste** (iPhone) → **Save** |
| Looking at a link anywhere else | Open X Downloader → paste it in the box, or type it and tap **Find post** → **Save** |

What you save goes to the **X Downloader** album in your gallery (Android) or to **Photos** (iPhone). Taking an item off
the app's list or history, or clearing them, never deletes it there.

## Privacy

In short below, and in full in the [privacy policy](PRIVACY.md).

- **No accounts, ever.** X Downloader never asks for your X login. It looks posts up without an account and without
  cookies.
- **No analytics, no ads, no servers of our own.** To find a post and download it, the app talks only to these hosts:

  | For | Hosts |
  | --- | --- |
  | The post | `api.fxtwitter.com` ([FxTwitter](https://docs.fxembed.com), a free public service that looks up X posts). When it has no answer or takes too long, X's own page for embedded posts, opened out of sight (`platform.twitter.com`, or `platform.x.com` if X forwards it there; the page gets the post from `cdn.syndication.twimg.com`), and then `api.vxtwitter.com` (VxTwitter, a similar service) |
  | Short links | `t.co`, `pic.x.com` and `pic.twitter.com`, to see which post they point to, one step at a time and never following a link off X |
  | Videos, photos and thumbnails | `video.twimg.com` and `pbs.twimg.com`, X's media servers |

  Like any website you open, each of them sees your IP address and what it's asked for. FxTwitter and VxTwitter are
  independent open-source projects, not part of X or of X Downloader.
- **Your clipboard.** On Android, the app looks for a copied X link when you open it or come back to it. On iPhone, it only
  asks whether a link was copied, and reads it when you tap **Paste**. Nothing is looked up before you tap.
- **Few permissions.** On Android 11 and newer, it asks for none; on older versions, for storage access when you first save.
  On iPhone, it asks to add to Photos when you first save, without seeing what's in there.
- **Nothing is uploaded.** What you save goes to your own gallery and is treated like your other pictures there: if Google
  Photos or iCloud Photos copies those, it copies these too.
- **What it remembers stays on your phone.** Your history: who posted each of the last 200 items you saved, the post's link
  and text, the picture's address, the type, length, size and time, whether X marks the post as sensitive, and on Android
  which file in your gallery it is. **Clear** deletes it: there's one above your downloads and one above the older items.
  Then the last 50 links the app offered or opened, so it doesn't offer them again, and that you've seen its short tour. Its
  cache holds the files that are still in the list, and may hold pictures and post details it loaded. None of this goes into
  Android's backup to Google Drive or into iCloud Backup.

## Questions

### Why can't it download some posts?

Usually because X hides them from people who aren't signed in: posts of protected accounts, and media it limits as
sensitive or age-restricted. Others were deleted, come from a suspended account, or are blocked in your country. The app
tells you which it is and stops there. It doesn't ask another service to get around it, and it will never ask you to
sign in.

A post that is only marked as sensitive, and whose media X still gives out, does open, with its media covered until you
tap **Show**. Live broadcasts and Spaces can't be saved.

### Why does it use FxTwitter and VxTwitter?

Without an account, X hands out a post only to its own web page, so the app can't simply ask X for it.
[FxTwitter](https://docs.fxembed.com) and [VxTwitter](https://github.com/dylanpdx/BetterTwitFix) are free public
services that do that. X Downloader asks FxTwitter first because its answers say the most about a post. X's own page and
VxTwitter are there for when it has none, so the app doesn't depend on a single service. The files themselves come
straight from X.

### Posts have stopped loading. What can I do?

X Downloader depends on X and on the services above, and any of them can change or go down without notice.

1. Try a different post. If that one opens, the trouble is most likely with the first post.
2. Wait a few minutes and try again.
3. Look for a [newer version](https://github.com/jyflix/twitter-media-downloader/releases/latest) (**Check for updates**
   in the app opens the same page). When X changes something, the fix comes as a new version that you install yourself.
4. Look through the [known problems](https://github.com/jyflix/twitter-media-downloader/issues), or
   [report yours](https://github.com/jyflix/twitter-media-downloader/issues/new/choose) with the post's link.

Until someone has written a fix, there may be days when nothing loads.

### Is it legal?

Downloading is for content you have the right to keep: your own posts, or media you have permission to use. Respect
creators' copyright.

### Does it work with YouTube or Instagram?

No, X only, and it'll tell you so if you paste another site's link.

## For developers

X Downloader is written in TypeScript with [Expo](https://expo.dev) and React Native: one codebase for Android and
iPhone. You need Node 22.13 or newer and npm, and Android Studio or Xcode (26.4 or newer) to build for a device.

```bash
npm install
npm run web            # the app in your browser, with demo posts
npx expo run:android   # on an Android phone or emulator
npx expo run:ios       # in the iPhone simulator, or on an iPhone with --device (needs a Mac)
```

| Where | What |
| --- | --- |
| `src/engine` | Finds a post and its files. Plain TypeScript, tested without a phone |
| `src/core` | Downloads, saving to the gallery, sharing, the clipboard |
| `src/features`, `src/ui`, `src/theme` | What you see |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How it fits together, and why |
| [docs/PRODUCT.md](docs/PRODUCT.md) and [docs/DESIGN.md](docs/DESIGN.md) | What it should do, and how it looks, moves and speaks |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to try, test and change it |
| [docs/RELEASING.md](docs/RELEASING.md) | How a release is made |
| [SECURITY.md](SECURITY.md) | How to report a security problem |

## License

[MIT](LICENSE). X Downloader is an independent project, not affiliated with or endorsed by X Corp. "X" is a trademark of
X Corp.
