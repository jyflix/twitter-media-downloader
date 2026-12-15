# Downloader

**Save videos, GIFs and photos from X and Telegram posts to your phone in one or two taps, and copy a Telegram post's
text in one. No accounts, no sign-in, ever.**

[![CI](https://github.com/jyflix/x-insta-video-downloader/actions/workflows/ci.yml/badge.svg)](https://github.com/jyflix/x-insta-video-downloader/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/jyflix/x-insta-video-downloader?label=download)](https://github.com/jyflix/x-insta-video-downloader/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

<!-- SCREENSHOTS -->

## What it does

- **Share from X → saved.** In the X app, tap Share → Downloader. The post opens ready to save; one more tap and it's in
  your Photos. (Turn on *Save automatically when shared* and it's zero taps.)
- **Copied a link?** Open Downloader and it offers the link you copied. On iPhone this uses the system paste button, so
  there's never a "paste from…" alert.
- **One smart box.** Paste or type any X post link: x.com, twitter.com, mobile links, `t.co` short links,
  fxtwitter/vxtwitter-style links, links buried in other text, even a bare post ID. It knows instantly.
- **Telegram too.** Paste or share a link to a post in a public Telegram channel or group (`t.me/channel/123`): its
  videos and photos save just like X's, albums included, and **Copy text** sits beside Save. A post of text only
  shows its whole text with one big Copy text button. Private channels and groups (`t.me/c/…`, invite links) need a
  Telegram login, so Downloader can't open them, and says so.
- **Text is yours too.** A post of text only (X or Telegram) opens with its whole text and **Copy text** and **Share**.
  Sharing a saved video, GIF or photo whose post has text asks whether to send the text with it as the caption.
- **Every video, GIF and photo** in a post, including media in a quoted post, with the quality you want: every
  available resolution with its size, or simply Best or Data saver.
- **Real progress.** Percentage, size, speed and time left; cancel or retry anytime; several items at once.
- **A Library** of everything you've saved: play it, share it, save it again, open the post, or free up space.
- **Clear answers when something's wrong.** Deleted, protected, age-restricted or sensitive posts, posts without video,
  X rate limits (it retries by itself), no connection (it resumes by itself), and more, each explained plainly.
- **Feels native.** Light and dark themes, haptics, Reduce Motion, VoiceOver and TalkBack, large text.

## Download

Get the latest version from **[Releases](https://github.com/jyflix/x-insta-video-downloader/releases/latest)**. Downloader
isn't in the App Store or Google Play: both stores reject apps that download media.

### Android

Android 7.0 or newer.

1. On your phone, open the [latest release](https://github.com/jyflix/x-insta-video-downloader/releases/latest) and
   download **`XVideo-…-android-arm64-v8a.apk`** (right for almost every phone since 2017). Not sure? Take
   **`…-android-universal.apk`**, which works everywhere.
2. Open the downloaded file. If Android asks, allow your browser to install apps, then tap **Install**.
3. Updates install over the old version; your Library stays.

### iPhone and iPad

iOS 16.4 or newer. Download **`XVideo-…-ios-unsigned.ipa`** and install it with one of these:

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
| In the X app | Share → **Downloader** → Save |
| Holding a copied link | Open Downloader → tap the suggestion → Save |
| Looking at a link anywhere else | Open Downloader → paste it in the box → Save |

Saved items go to **Photos** (iPhone) or the **Downloader** album in your gallery (Android), and to the app's **Library**
unless you turn that off in Settings.

## Privacy

- No accounts and no sign-in, ever. Downloader never asks for your X login, and its requests carry no cookies and no
  account.
- No analytics, no ads, no tracking, no servers of our own. The app talks only to X and Telegram:
  - `cdn.syndication.twimg.com`, X's public embed endpoint, for the post itself;
  - `t.co`, `pic.x.com` and `pic.twitter.com`, to see which post a short link points to, one step at a time and never
    following a link off X;
  - `video.twimg.com` and `pbs.twimg.com`, for the videos, photos and thumbnails;
  - `t.me`, Telegram's public post preview (the page Telegram's own post widget shows on websites), for a Telegram post;
  - Telegram's media servers, the numbered `cdn` hosts of `telesco.pe` and `cdn-telegram.org`, for its videos, photos
    and thumbnails.
- Minimal permissions: on iPhone, add-only access to Photos when you first save (Downloader can't see your photos); on
  Android 11 and newer, none at all.
- Everything you save stays on your device. Only your phone's own backup can copy it (iCloud Backup on iPhone, if you
  use it); Downloader turns Android's backup to Google Drive off.

## FAQ

**Why can't it download some posts?**
Downloader only sees what X shows to everyone without signing in. Posts from protected accounts, and posts X limits to
signed-in viewers (age-restricted or marked sensitive), aren't available to it, and it will never ask you to sign in.
The app tells you which case it is.

**Is it legal?**
Downloading is for content you have the right to keep: your own posts, or media you have permission to use. Respect
creators' copyright.

**Where are my files?**
In Photos / your gallery (the "Downloader" album on Android), and in the app's Library. Use Share in the Library to save a
copy to Files or send it elsewhere.

**Something stopped working after X changed something.**
X occasionally changes how its data looks. The app says so when it can't understand X's answer; update to the latest
release, or [open an issue](https://github.com/jyflix/x-insta-video-downloader/issues/new/choose).

**Does it work with YouTube or Instagram?**
No, X and Telegram only, and it'll tell you so if you paste another site's link.

**Why can't it open some Telegram links?**
Downloader only sees what Telegram's public post preview shows to everyone. Posts in private channels and groups, and
videos too large for that preview, stay in Telegram, and the app tells you which case it is.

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
```

More: [architecture](docs/ARCHITECTURE.md) · [product brief](docs/PRODUCT.md) · [design](docs/DESIGN.md) ·
[releasing](docs/RELEASING.md) · [contributing](CONTRIBUTING.md) · [security](SECURITY.md).

## License

[MIT](LICENSE). Downloader is an independent project, not affiliated with or endorsed by X Corp. "X" is a trademark of
X Corp.
