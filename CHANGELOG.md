# Changelog

All notable changes to X Video are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Telegram: paste or share a link to a post in a public Telegram channel or group (`t.me/…`) and save its videos and
  photos, albums included, the same way as from X. A Telegram post's text can be copied with one tap: Copy text sits
  beside Save, and a post of text only offers Copy text as its button.
- Posts of text only, from X or Telegram, open like any other post: their whole text, with Copy text and Share text.
  The `•••` menu has Share text too.
- Share on a saved item whose post has text asks first: share it with the text as its caption, or the file only.

### Changed

- The app is now called Downloader.

### Privacy

- Besides X, the app now contacts Telegram, and only for Telegram posts: `t.me`'s public post preview and Telegram's
  media servers. It never signs in to Telegram, so private channels and groups stay out of reach. Its requests carry
  no cookies.

## [1.0.0] - 2026-12-13

The first release.

### Added

- One smart input: paste, type or share any X post link (x.com, twitter.com, mobile links, short links, fixer/mirror
  domains, bare post IDs) and it is recognized instantly, with gentle hints for profile links and other sites.
- Share straight from the X app to X Video on Android and iPhone.
- Copied-link suggestions when you open the app (Android reads the clipboard on focus; iPhone uses the system paste
  button, so there is never a paste alert).
- Post preview with author, text and every video, GIF and photo in the post, including media from quoted posts.
- Quality picker with every available resolution and its estimated size; Best, Data saver or Ask every time.
- Real download progress (percentage, size, speed, time left), cancel and retry, several items at once.
- Saving to Photos (iPhone, add-only access) and to an "X Video" album in the gallery (Android), with a Share fallback.
- Library of everything you saved: play, share, save again, open the post, copy the link, delete or free up space.
- Clear, friendly screens for every problem: deleted, protected, age-restricted or sensitive posts, posts without
  video, rate limits with an automatic retry, offline mode that resumes on its own, and more.
- Light and dark themes, haptics, Reduce Motion, VoiceOver and TalkBack support, Dynamic Type.

### Privacy

- No accounts and no sign-in, ever. No analytics, no ads, no servers of our own, and everything you save stays on your
  device (only your phone's own backup can copy it; Android's backup to Google Drive is off).
- The app talks only to X: its public embed endpoint, its media servers, and `t.co`, `pic.x.com` and `pic.twitter.com` to
  see where a short link points (one hop at a time, never followed off X). Its requests carry no cookies.
