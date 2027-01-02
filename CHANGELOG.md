# Changelog

All notable changes to X Downloader are documented here. The format follows [Keep a
Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic
Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **History.** What you saved is still there when you open the app again: on the same screen, below the downloads, one card
  per day. Tap an entry to open its post again. On Android you can share the file right from there. Swipe an entry away, or
  clear them all, with Undo. The history stays on your phone.
- A [privacy policy](https://github.com/jyflix/twitter-media-downloader/blob/main/PRIVACY.md), linked on the last step of
  **How it works**.

### Changed

- **How it works** is at the top right now, whatever the screen shows.

### Fixed

- iPhone: the cover over sensitive pictures now really hides them until you tap **Show**.
- The picture of a post that X marks as sensitive is now blurred in the list of downloads and in the quality sheet, too.
- Android: the offer of a link you copied is still there after a look at **How it works**.
- Saving several items when one doesn't fit on the phone: the others now stop with it, as the message says.
- Saving three or more files at once: the button no longer drops back to 0% for a moment.
- Saving photos: their bars in the list no longer look almost full for a moment at the start.
- On very narrow screens, the sign for a missing connection no longer cuts off the app's name.

## [1.0.1] - 2026-12-25

### Changed

- The app is called **X Downloader** now: under its icon, in the share sheet and in the names of the files here. It
  installs over the old one, like any update.
- On Android it saves to an album called "X Downloader". What you've saved before stays in the "Downloader" album.

### Fixed

- Android: **Share** in the list now works even after the phone has cleared the app's cache: it takes the file from the
  gallery.

## [1.0.0] - 2026-12-25

The first release. Downloader saves videos, GIFs and photos from public X posts to your phone, with no accounts and no
sign-in.

### Added

- Share a post from the X app to Downloader, on Android and iPhone, and it opens ready to save.
- A short tour at the first start shows how it works, in three small moving pictures. **How it works** on the home
  screen opens it again.
- Copied links: open the app, and on Android it shows the X link you copied, one tap away. On iPhone you use the
  system's Paste button, so there is no paste alert.
- One box for any link to an X post: x.com, twitter.com, mobile links, short links, fxtwitter/vxtwitter-style links,
  links inside other text, bare post IDs. Links to profiles or other sites get a short hint.
- A preview of the post with its author, its text and every video, GIF and photo, or those of the post it quotes when it
  has none. Leave out the ones you don't want.
- Every quality X has for a video, with the size of each file. Videos start at the best one.
- Real progress (percentage, size, speed, time left), cancel with Undo, and retry.
- Saves to Photos on iPhone, and to a "Downloader" album in the gallery on Android.
- A list of what you saved while the app is open, with Share for each. When the post has text, Share asks whether to
  send it along as the caption.
- Posts of text only open too, with their whole text, Copy text and Share text.
- Several ways to look up a post, so one that stops working doesn't stop the app.
- A plain explanation for every problem: posts that are deleted, protected or age-restricted, X asking for a short break
  (it tries again by itself), no connection (it goes on by itself), not enough space, and more.
- Light and dark themes, haptics, Reduce Motion, VoiceOver and TalkBack support, large text.

### Privacy

- No accounts and no sign-in, ever. No analytics, no ads, no servers of our own. The app uploads nothing: what you save
  goes to your own Photos or gallery.
- The app talks only to the hosts it needs to find a post and download it: FxTwitter's public API, X's own page for
  embedded posts and VxTwitter's public API for the post, X's media servers for the files, and `t.co`, `pic.x.com` and
  `pic.twitter.com` to see where a short link points (one hop at a time, never followed off X). It looks posts up
  without cookies.
