# Security

## Reporting a problem

Please report security problems privately through
[GitHub's private vulnerability reporting](https://github.com/jyflix/x-insta-video-downloader/security/advisories/new),
not in a public issue. Include what you found, how to reproduce it, and which version you tested. You'll get a reply
within a week, and a fix or a plan soon after.

## What Downloader does and doesn't do

These are the promises worth testing against:

- **No accounts.** Downloader never asks for, stores or sends X credentials or account tokens: its requests carry no
  cookies and no account.
- **No servers of its own.** The app talks only to these X and Telegram hosts:
  - `cdn.syndication.twimg.com`, X's public embed endpoint, for post data;
  - `t.co`, `pic.x.com` and `pic.twitter.com`, to resolve short links, one redirect at a time and never followed off X;
  - `video.twimg.com` and `pbs.twimg.com`, for media and thumbnails;
  - `t.me`, Telegram's public post preview, for Telegram post data (only public channels and groups: the app never
    signs in to Telegram);
  - the numbered `cdn` hosts of `telesco.pe` and `cdn-telegram.org`, Telegram's media servers, for media and
    thumbnails.
- **No analytics or tracking.** No SDKs that phone home.
- **Minimal permissions.** iPhone: add-only Photos access, requested at the first save. Android: no permissions on
  Android 11 and newer; storage access only on Android 10 and older, to save into the gallery.
- **Local data only.** Settings, the Library list and saved files stay in the app's own storage and the system photo
  library.

Anything that breaks one of these promises is a security bug.

## Supported versions

Only the latest release gets fixes. Update from the
[Releases page](https://github.com/jyflix/x-insta-video-downloader/releases/latest).

## Verifying downloads

Every release includes `SHA256SUMS.txt` with the SHA-256 of each APK and the IPA. Android APKs from the same project
are signed with the same key, so Android refuses an "update" signed by anyone else.
