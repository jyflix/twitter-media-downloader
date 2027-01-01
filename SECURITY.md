# Security

## Reporting a problem

Please report security problems privately through
[GitHub's private vulnerability reporting](https://github.com/jyflix/twitter-media-downloader/security/advisories/new),
not in a public issue. Include what you found, how to reproduce it, and which version you tested. You'll get a reply
within a week, and a fix or a plan soon after.

## What X Downloader does and doesn't do

These are the promises worth testing against:

- **No accounts.** X Downloader never asks for, stores or sends X credentials or account tokens. It looks up posts and
  short links without cookies.
- **No servers of its own.** The app talks only to these hosts:
  - `api.fxtwitter.com` (FxTwitter, a public service for X posts), for post data; then X's page for embedded posts
    (`platform.twitter.com`, or `platform.x.com`, X's other address for it, if X forwards it there; the page gets the
    post from `cdn.syndication.twimg.com`), and then `api.vxtwitter.com` (VxTwitter, a similar service), when the one
    before has no answer or takes too long;
  - `t.co`, `pic.x.com` and `pic.twitter.com`, to resolve short links, one redirect at a time and never followed off X;
  - `video.twimg.com` and `pbs.twimg.com`, for media, their file sizes and thumbnails.

  A link you tap (the post on X, this project's pages on GitHub, or the app's page on Google Play in the version from
  there) opens in the X app, your browser or the Play Store.
- **Files come from X only.** Whatever a lookup answers, the app loads videos, photos and pictures only over https and
  only from X's two media servers named above. It drops any other address.
- **X's page is closed in.** It opens in a web view of its own that starts without cookies, storage or cache. The app
  takes the post as it arrives and closes the page, so the page loads no pictures or videos, and it leaves no cookies.
  Its usage reports are blocked. The app refuses to open any other site in it, or another app from it.
- **Nothing extra is told.** The app adds nothing about its user to what it asks for. Like every app and browser, it sends a
  few technical details along, which can name the kind of phone and its system version. On an iPhone they also name the app
  and its version, except to X's page. Some versions of Android's web view tell that page the app's package name
  (com.jyflix.xvideo).
- **No analytics or tracking.** No SDKs that phone home. The web view opens nothing but X's page, so the app switches off
  what the system would do besides: usage statistics for Google on Android, and on both systems the check of addresses
  against a list of dangerous sites (on Android that's Google Safe Browsing). Should the view crash, Android can still send
  Google a report, as it can for every app, if the phone's owner shares diagnostics.
- **Minimal permissions.** iPhone: add-only Photos access, requested at the first save, so the app can't see what is
  already there. Android 11 and newer: it asks for nothing. Android 10 and older: storage access, requested at the first
  save, to write into the gallery.
- **The clipboard.** Android: the app reads it when you open the app or come back to it, to look for an X post link.
  iPhone: it only asks whether a link was copied, and reads it when you tap Paste. Nothing is looked up before you tap.
- **Little is kept, and nothing is uploaded.** The app keeps a record of three things only. The first is the history of the
  last 200 items that were saved: the author, the post's link and text, the picture's address, type, length, size and time,
  X's mark that a post is sensitive, and on Android which file in the gallery it is. **Clear**, above each of the two lists,
  deletes at once what that list shows. The others are the last 50 links the app offered or opened, so it doesn't offer them
  again, and that its short tour was seen. Files on their way to the system photo library pass through its cache, where
  pictures and answers it loaded may stay too. None of this goes into iCloud Backup or Android's backup to Google Drive.

Anything that breaks one of these promises is a security bug.

## Supported versions

Only the latest release gets fixes. Update from the
[Releases page](https://github.com/jyflix/twitter-media-downloader/releases/latest), or from Google Play if you got the
app there.

## Verifying downloads

Every release includes `SHA256SUMS.txt` with the SHA-256 of each APK and the IPA. The APKs on that page are all signed with
the same key, so Android refuses an "update" signed by anyone else.
