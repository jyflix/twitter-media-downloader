# Privacy policy for X Downloader

This policy is for the app X Downloader on Android and iPhone (`com.jyflix.xvideo`), from Google Play and from
[this project's page](https://github.com/jyflix/twitter-media-downloader). The app is made by jyflix. The policy applies
from January 2, 2027.

**In short:** the app has no ads, no tracking and no account. We have no servers, and the app sends us nothing. What it
remembers stays on your phone.

## What stays on your phone

- **What you save.** Videos, GIFs and photos go to your own gallery. The app uploads nothing. If you let Google Photos,
  iCloud or another app copy your gallery, it copies these files too.
- **Your history.** For each of the last 200 files you saved, the app remembers who posted it, the post's link and text,
  the address of its picture, its type, length and size, when you saved it, whether X marks the post as sensitive, and on
  Android which file in your gallery it is. You can remove single entries, or all of them with **Clear**. What you've just
  saved is listed under Downloads, which has a **Clear** of its own. Once nothing is left, the app also deletes the
  pictures it has loaded.
- **The last 50 links** it offered or opened, so that it doesn't offer them again, and that you've seen its short tour.
  **Clear** doesn't delete these.
- **Temporary files.** The app's cache may hold pictures and post details it loaded, and the files that are still on its
  list.

What the app remembers is kept in its own storage, which other apps can't read. Neither that nor its temporary files go
into Android's backup to Google Drive or into iCloud Backup. When you move to a new phone, Android may take the history
along. All of it is deleted when you clear the app's data or uninstall the app. The files in your gallery stay until you
delete them there.

## Who the app talks to

To find a post and download it, the app sends the post's address to these services, over encrypted connections:

| Service | What for |
| --- | --- |
| FxTwitter (`api.fxtwitter.com`) and VxTwitter (`api.vxtwitter.com`), two independent public services | To look up the post |
| X (`platform.twitter.com`, `platform.x.com`, `cdn.syndication.twimg.com`) | To look up the post on X's own page for embedded posts, which the app opens out of sight |
| X (`t.co`, `pic.x.com`, `pic.twitter.com`) | To see which post a short link leads to |
| X (`video.twimg.com`, `pbs.twimg.com`) | To load the files and their pictures, including those in your history |

The app tells them nothing about you, and it looks posts up without cookies. If X's file servers send cookies to an
iPhone, the app deletes them each time you leave it and at every start. As with every website you open, these services see
your IP address, what they're asked for, and the technical details that apps and browsers send along, such as the kind of
phone and its system version. On an iPhone, and with some versions of Android's web view, that includes the app's name.

What they do with it is up to them: see the privacy policy of [X](https://x.com/en/privacy), and the pages of
[FxTwitter](https://docs.fxembed.com) and [VxTwitter](https://github.com/dylanpdx/BetterTwitFix).

**Share** hands a file, and the post's text if you like, to the app you choose. Links open in the X app, your browser or
the Play Store. From there on, their privacy policies apply.

If you get the app from Google Play, Google handles its download and updates under
[Google's privacy policy](https://policies.google.com/privacy). As it does for every developer, Google shows us how often
the app is installed, and crash reports from phones whose owners share diagnostics with Google. Neither says who you are.
On the app's page in Google Play, the section Data safety says that the app collects and shares "App activity". That means
the links of the posts you look up. They leave your phone and go to the services above, never to us.

## What the app may do on your phone

- **Clipboard.** On Android, the app looks for a copied link to a post on X when you open it or come back to it. On
  iPhone, it only asks whether a link was copied, and reads it when you tap **Paste**. A copied link goes nowhere before
  you tap.
- **Gallery.** On Android 11 and newer, the app needs no permission to save. On older versions it asks for access to the
  storage, only to write your files there. On iPhone it asks to add to Photos. It never looks through your pictures.

## Children

The app isn't made for children, and it knows nothing about who uses it.

## Changes and questions

If this policy changes, the new one appears on this page, with a new date. The
[history of the page](https://github.com/jyflix/twitter-media-downloader/commits/main/PRIVACY.md) shows every earlier version.

Questions about privacy? [Open an issue](https://github.com/jyflix/twitter-media-downloader/issues) here or, once the app
is on Google Play, write to the e-mail address on its page there.
