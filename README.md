# Downloader

**Save videos, GIFs and photos from public X posts to your phone in one or two taps. No accounts, no sign-in, ever.**

[![CI](https://github.com/jyflix/twitter-media-downloader/actions/workflows/ci.yml/badge.svg)](https://github.com/jyflix/twitter-media-downloader/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/jyflix/twitter-media-downloader?label=download)](https://github.com/jyflix/twitter-media-downloader/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

<p align="center">
  <img src="docs/images/post.jpg" width="240" alt="A post by NASA with a GIF, ready to save">
  <img src="docs/images/photos.jpg" width="240" alt="A post by NASA with seven photos, all of them selected">
  <img src="docs/images/saved.jpg" width="240" alt="The list of saved items, with a Share button">
</p>
<p align="center"><sub>Downloader on Android. Pictures in the posts: NASA.</sub></p>

## What it does

- **Share from X, tap Save.** In the X app, tap Share → Downloader. The post opens ready to save; one more tap and it's
  in your Photos or gallery.
- **Copied a link?** Open Downloader. On Android it shows the X link you copied, one tap away. On iPhone you use the
  system's Paste button, so there's no "paste from…" alert.
- **One box for any X post link.** Paste or type it: x.com, twitter.com, mobile links, `t.co` short links,
  fxtwitter/vxtwitter-style links, links buried in other text, even a bare post ID.
- **Every video, GIF and photo** in a post, or in the post it quotes when it has none of its own. All of them are
  selected; tap one to leave it out.
- **The quality you want.** Videos start at the best quality. The quality button shows every size X has, and how big
  each file is.
- **Real progress.** Percentage, size, speed and time left. Cancel (with Undo) or retry.
- **A list of what you saved,** with a **Share** button for each. When the post has text, Share asks whether to send it
  along as the caption. The list lasts until you close the app; your files stay in Photos or your gallery.
- **Text is yours too.** A post of text only opens with its whole text, ready to copy or share.
- **Clear answers when something's wrong.** A deleted, protected or age-restricted post, a full phone, no connection (it
  goes on by itself), X asking for a short break (it tries again by itself), and more, each explained plainly.
- **Feels native.** Light and dark themes, haptics, Reduce Motion, VoiceOver and TalkBack, large text.

## Download

Get the latest version from **[Releases](https://github.com/jyflix/twitter-media-downloader/releases/latest)**.
Downloader isn't in the App Store or Google Play: both stores reject apps that download media. It doesn't update itself
either: when there's a new version, download it and install it over the old one.

### Android

Android 7.0 or newer.

1. On your phone, open the [latest release](https://github.com/jyflix/twitter-media-downloader/releases/latest) and
   download **`Downloader-…-android-arm64-v8a.apk`** (right for almost every phone since 2017). Not sure? Take
   **`…-android-universal.apk`**, which works everywhere.
2. Open the downloaded file. If Android asks, allow your browser to install apps, then tap **Install**.

### iPhone and iPad

iOS 16.4 or newer. Download **`Downloader-…-ios-unsigned.ipa`** and install it with one of these:

- **[AltStore](https://altstore.io) or [SideStore](https://sidestore.io)** (free Apple ID): install the store, open the
  IPA with it. Free Apple IDs need a refresh every 7 days, which AltStore and SideStore do in the background.
- **[Sideloadly](https://sideloadly.io)** (Mac or Windows): connect your iPhone, drag the IPA in, sign in with your
  Apple ID *in Sideloadly* (Downloader itself never asks for any account), and start.
- **[TrollStore](https://github.com/opa334/TrollStore)** (supported iOS versions only): open the IPA with TrollStore. No
  refreshes needed.

Apps signed with your Apple ID (AltStore and SideStore themselves, and Downloader installed with them or with Sideloadly)
need two more steps before they open:

1. Turn on **Developer Mode**, which iOS needs for apps signed with your own Apple ID: go to
   **Settings → Privacy & Security → Developer Mode**, turn it on and tap **Restart**. When your iPhone is back, unlock
   it, tap **Turn On** and enter your passcode. (The switch only shows up once an app signed with your Apple ID is
   installed.)
2. Go to **Settings → General → VPN & Device Management** and trust your developer certificate.

TrollStore installs need neither. To get **Downloader** in the X app's share sheet, tap **Share → More** and turn it on.

Every release includes `SHA256SUMS.txt` if you want to verify your download.

## How to use it

| You're… | Do this |
| --- | --- |
| In the X app | Share → **Downloader** → **Save** |
| Holding a copied link | Open Downloader → **Paste** (iPhone) or **Paste link** (Android) → **Save** |
| Looking at a link anywhere else | Open Downloader → paste it in the box, or type it and tap **Find post** → **Save** |

Saved items go to **Photos** (iPhone) or the **Downloader** album in your gallery (Android). Taking one off the app's
list, or clearing the list, never deletes it there.

## Privacy

- No accounts and no sign-in, ever. Downloader never asks for your X login, and it looks posts up without cookies and
  without an account.
- No analytics, no ads, no tracking, no servers of our own. The app talks only to the hosts it needs to find a post and
  download it:
  - `api.fxtwitter.com` ([FxTwitter](https://docs.fxembed.com), a free public service that looks up X posts), for the
    post itself. When it has no answer or takes too long, the app opens X's own page for embedded posts out of sight
    (`platform.twitter.com`, or `platform.x.com` if X forwards it there; the page gets the post from
    `cdn.syndication.twimg.com`), and then asks `api.vxtwitter.com` (VxTwitter, a similar service);
  - `t.co`, `pic.x.com` and `pic.twitter.com`, to see which post a short link points to, one step at a time and never
    following a link off X;
  - `video.twimg.com` and `pbs.twimg.com`, X's media servers, for the videos (and how big they are), photos and
    thumbnails.

  Like any website you open, each of them sees your IP address and what it's asked for. FxTwitter and VxTwitter are
  independent open-source projects, not part of X or of Downloader. The app uses them because X answers requests for a
  post only from its own page.
- Your clipboard: on Android, the app looks for a copied X link when you open it or come back to it. On iPhone, it only
  asks whether a link was copied, and reads it when you tap **Paste**. Nothing is looked up before you tap.
- Few permissions: on iPhone, add-only access to Photos when you first save (Downloader can't see your photos). On
  Android 11 and newer it asks for none; on older versions, for storage access when you first save.
- The app uploads nothing. What you save goes to your own Photos or gallery and is treated like your other pictures
  there: if iCloud Photos or Google Photos copies those, it copies these too.
- On your phone, the app remembers the last 50 links it offered or opened, so it doesn't offer them again. Its cache
  holds the files that are still in the list, and may hold pictures and post details it loaded. None of this goes into
  iCloud Backup or Android's backup to Google Drive.

## FAQ

**Why can't it download some posts?**
Usually because X hides them from people who aren't signed in: posts of protected accounts, and media it limits as
sensitive or age-restricted. Others were deleted, come from a suspended account, or are blocked in your country. The app
tells you which it is and stops there. It doesn't ask another service to get around it, and it will never ask you to
sign in.

A post that is only marked as sensitive, and whose media X still gives out, does open, with its media covered until you
tap **Show**. Live broadcasts and Spaces can't be saved.

**Why does it use FxTwitter and VxTwitter?**
Without an account, X hands out a post only to its own web page, so the app can't simply ask X for it.
[FxTwitter](https://docs.fxembed.com) and [VxTwitter](https://github.com/dylanpdx/BetterTwitFix) are free public
services that look up X posts, run by independent open-source projects. Downloader asks FxTwitter first because its
answers say the most about a post. X's own page and VxTwitter are there for when it has none, so the app doesn't depend
on a single service. They see which post is asked for and your IP address, like any website you open. The files
themselves come straight from X.

**Posts have stopped loading. What can I do?**
Downloader depends on X and on the services above, and any of them can change or go down without notice.

1. Try a different post. If that one opens, the trouble is most likely with the first post.
2. Wait a few minutes and try again.
3. Look for a [newer version](https://github.com/jyflix/twitter-media-downloader/releases/latest) (**Check for updates**
   in the app opens the same page). When X changes something, the fix comes as a new version that you install yourself.
4. Look through the [known problems](https://github.com/jyflix/twitter-media-downloader/issues), or
   [report yours](https://github.com/jyflix/twitter-media-downloader/issues/new/choose) with the post's link.

Until someone has written a fix, there may be days when nothing loads.

**Is it legal?**
Downloading is for content you have the right to keep: your own posts, or media you have permission to use. Respect
creators' copyright.

**Where are my files?**
On iPhone, in Photos. On Android, in the "Downloader" album of your gallery. Use **Share** there, or in the app's list,
to save a copy to Files or send it elsewhere.

**Does it work with YouTube or Instagram?**
No, X only, and it'll tell you so if you paste another site's link.

## Building from source

You need Node 22 and npm. For device builds: Android Studio (Android) or Xcode on a Mac (iOS).

```bash
npm install
npm run web          # design preview in the browser, with demo posts
npx expo run:android # development build on an Android device or emulator
npx expo run:ios     # development build on an iPhone or the simulator
```

The web preview and `EXPO_PUBLIC_ENGINE=mock` builds use built-in demo posts instead of X (try
`https://x.com/demo/status/1002`, or `…/status/4040` for an error). Checks:

```bash
npm run lint && npm run typecheck && npm test
npm run check:x      # looks up real posts; needs the network and, once, `npx playwright install chromium`
```

More: [architecture](docs/ARCHITECTURE.md) · [product brief](docs/PRODUCT.md) · [design](docs/DESIGN.md) ·
[releasing](docs/RELEASING.md) · [contributing](CONTRIBUTING.md) · [security](SECURITY.md).

## License

[MIT](LICENSE). Downloader is an independent project, not affiliated with or endorsed by X Corp. "X" is a trademark of
X Corp.
