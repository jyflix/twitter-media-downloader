/**
 * Every string Downloader shows or speaks, exactly as docs/DESIGN.md section 10.4 lists them, grouped by area.
 *
 * A key is the dotted path to a string, an `{ ios, android }` pair or a `{ one, other }` plural pair. UI code
 * reads them through t() and tp() (./t.ts), which pick the platform side and fill the {placeholders}; it never
 * spells copy itself. Placeholders always receive formatted text (9.4): {size} is "24 MB" or "~118 MB",
 * {percent} is "62%" (a bare "62" in the spoken a11y keys), {pair} is "14.9 of 24.0 MB", {handle} has no "@".
 *
 * "Photos" is the iOS app; Android says "Gallery" (10.3). Those strings are pairs, so the difference is reviewed
 * text rather than a search-and-replace. The media type "photos" never changes. Strings marked "iOS only" or
 * "Android only" exist on one platform (IOS_ONLY, ANDROID_ONLY below).
 *
 * The copy tests (./__tests__) hold every string to the no-sign-in rule (8.3) and the voice rules (10.1, 10.3),
 * and keep this file verbatim with the spec.
 */
import type { TextKey } from './t';

// Paragraphs are separated by a blank line (10.4, privacy).
const PRIVACY_BODY_IOS = `No accounts. Downloader never asks who you are, and it has no ads, no analytics and no tracking.

Downloader talks only to X and Telegram. When you share or paste a post, it asks X's public embed service or Telegram's public post preview for that post, then downloads the media from their servers. Nothing is uploaded, and nothing about you is sent anywhere else.

Your Library, history and settings stay on this phone. You can clear the Library and its history in Settings › Library storage.

Clipboard: Downloader only checks whether a link was copied, and reads it only when you tap Paste. You can turn this off with Clipboard suggestions in Settings.

Photos: Downloader can only add files to Photos. It can't see the photos and videos already there.

Known problems opens Downloader's public list of reported problems on GitHub, in your browser. Downloader sends nothing with it.`;

const PRIVACY_BODY_ANDROID = `No accounts. Downloader never asks who you are, and it has no ads, no analytics and no tracking.

Downloader talks only to X and Telegram. When you share or paste a post, it asks X's public embed service or Telegram's public post preview for that post, then downloads the media from their servers. Nothing is uploaded, and nothing about you is sent anywhere else.

Your Library, history and settings stay on this phone. You can clear the Library and its history in Settings › Library storage.

Clipboard: when you open Downloader, it checks the clipboard for a copied X or Telegram link so it can offer it. Android 12 and later show a short notice when it checks a new copy. Your clipboard never leaves your phone. You can turn this off with Clipboard suggestions in Settings.

Gallery: Downloader saves files to Pictures › Downloader. On Android 10 and older, it asks once for storage access to do this.

Known problems opens Downloader's public list of reported problems on GitHub, in your browser. Downloader sends nothing with it.`;

export const strings = {
  /** The Save screen's header (6.30) and its idle canvas (7.1). */
  save: {
    header: {
      title: 'Downloader',
    },
    home: {
      offline: "You can still paste a link. Downloader finds it when you're back online.",
    },
  },

  /** The SaveDock (6.1): notices, the primary button and the caption row. */
  dock: {
    notice: {
      nudge: 'Copied a link? Tap Paste to check it.', // iOS only
      suggestionEyebrow: 'COPIED LINK', // Android only
      offlineTitle: "You're offline",
      offlineBody: "Your download continues when you're back",
    },
    primary: {
      pasteLink: 'Paste link',
      findPost: 'Find post',
      findingPost: 'Finding post…',
      openingLink: 'Opening link…',
      saveVideo: {
        one: 'Save video',
        other: 'Save {count} videos',
      },
      saveGif: {
        one: 'Save GIF',
        other: 'Save {count} GIFs',
      },
      savePhoto: {
        one: 'Save photo',
        other: 'Save {count} photos',
      },
      saveItems: 'Save {count} items',
      sizeSuffix: ' · {size}',
      selectItems: 'Select items to save',
      copyText: 'Copy text',
      backToX: 'Back to X', // Android only
      backToTelegram: 'Back to Telegram', // Android only
    },
    caption: {
      suggestion: 'Tap Paste link to check this post', // Android only
      finding: 'Finding post…',
      stillLooking: 'Still looking…',
      slow: 'Slow connection. Still trying…',
      video: { ios: '{quality} · Saves to Photos', android: '{quality} · Saves to Gallery' },
      qualityBest: 'Best quality',
      qualitySaver: 'Data saver',
      gif: { ios: 'Saves to Photos as a looping video', android: 'Saves to Gallery as a looping video' },
      photo: { ios: 'Full size · Saves to Photos', android: 'Full size · Saves to Gallery' },
      selected: '{selected} of {total} selected · {size}',
      selectedCount: '{selected} of {total} selected',
      fromLink: '{selected} of {total} selected · from your link',
      selectHint: 'Tap items to choose what to save',
      anotherRunning: 'Another save is still running',
      textOnly: 'Text only · Copies to your clipboard',
      mediaInApp: 'Its media stays in Telegram · Copies the text',
    },
  },

  /** The SmartInput (6.2) and its live hints (10.2). */
  input: {
    placeholder: 'Paste an X or Telegram link',
    placeholderNext: 'Paste the next link',
    lift: {
      byHandle: 'Post by @{handle}',
      noHandle: 'X post',
    },
    hint: {
      invalid: 'Paste a link to an X or Telegram post',
      notPost: "That's {thing}, not a post",
      otherSite: "Downloader can't open {site} links",
      otherSiteUnknown: 'Downloader works with X and Telegram posts',
      privateChat: "Private Telegram chats can't be opened",
      clipboardEmpty: 'No X or Telegram link on your clipboard', // Android only
      clipboardFailed: "Couldn't read the clipboard", // Android only
    },
    thing: {
      profile: 'a profile',
      list: 'a list',
      community: 'a community',
      search: 'a search',
      hashtag: 'a hashtag page',
      messages: 'Messages',
      home: "X's home page",
      other: 'an X page',
      channel: 'a Telegram channel',
      telegramOther: 'a Telegram page',
    },
  },

  /** The PostCard family (6.7 to 6.13). */
  post: {
    handleTime: '@{handle} · {time}',
    replyingTo: 'Replying to @{handle}',
    more: 'more',
    menu: {
      openInX: 'Open in X',
      openInTelegram: 'Open in Telegram',
      copyLink: { ios: 'Copy Link', android: 'Copy link' },
      copyText: { ios: 'Copy Text', android: 'Copy text' },
      shareLink: { ios: 'Share Link', android: 'Share link' },
      shareText: { ios: 'Share Text', android: 'Share text' },
    },
    badge: {
      gif: 'GIF',
      saved: 'Saved',
    },
    tile: {
      unavailable: 'Unavailable',
    },
    list: {
      video: 'Video {index} · {duration}',
      gif: 'GIF {index}',
      photo: 'Photo {index}',
      detail: '{quality} · {size}',
    },
    sensitive: {
      title: 'Sensitive content',
      body: 'X marked this post as sensitive',
      show: 'Show',
    },
    skeleton: {
      slow: 'This is taking longer than usual. Your connection might be slow.',
    },
  },

  /** The /quality sheet (6.14) and the QualityChip (6.6). */
  quality: {
    title: 'Quality',
    subtitle: {
      video: 'Video · {duration}',
      selected: {
        one: '1 video selected',
        other: '{count} videos selected',
      },
    },
    tag: {
      best: 'BEST',
      dataSaver: 'DATA SAVER',
    },
    row: {
      detail: '{width} × {height} · {bitrate}',
    },
    segment: {
      best: 'Best',
      dataSaver: 'Data saver',
    },
    overrides: {
      one: '1 video set separately',
      other: '{count} videos set separately',
    },
    section: 'VIDEO {index} · {duration}',
    chip: {
      best: 'Best',
      saver: 'Saver',
      mixed: 'Mixed',
    },
  },

  /** The Charge and transfer captions (6.15, 9.5). */
  progress: {
    starting: 'Starting…',
    waitingX: 'Waiting for the file…',
    waitingConnection: 'Waiting for connection…',
    savingPhotos: { ios: 'Saving to Photos…', android: 'Saving to Gallery…' },
    downloaded: '{size} downloaded',
    paused: 'Paused · {percent}',
    stopped: 'Stopped at {percent}',
    batchSaved: '{saved} of {total} saved',
    caption: {
      speedEta: '{speed} · {eta}',
      batch: '{pair} · {speed} · {eta}',
      batchSpeed: '{pair} · {speed}',
      waiting: '{pair} · waiting',
      paused: 'Paused at {percent} · {pair}',
    },
  },

  /** The done state (6.17), and the saved media on the canvas. */
  success: {
    saved: { ios: 'Saved to Photos', android: 'Saved to Gallery' },
    savedSize: { ios: 'Saved to Photos · {size}', android: 'Saved to Gallery · {size}' },
    shareTitle: {
      video: 'Share video',
      gif: 'Share GIF',
      photo: 'Share photo',
    },
  },

  /** Every error (section 8 decides when each shows). */
  error: {
    notFound: {
      title: "This post doesn't exist anymore",
      body: 'It may have been deleted, or the link may be incomplete.',
    },
    brokenLink: {
      title: "This link doesn't work",
      body: "The short link doesn't open anything on X. Try copying the post's link again.",
    },
    rateLimited: {
      title: '{site} needs a short break',
      body: '{site} is limiting how often posts can load. Downloader will try again by itself.',
      bodyLong: '{site} is limiting how often posts can load. Try again in a few minutes.',
      caption: 'Retrying in {wait}',
      captionLong: 'Try again in {wait}',
      retryNow: 'Retry now · {countdown}',
      retryNowPlain: 'Retry now',
    },
    offline: {
      title: "You're offline",
      body: "Downloader will find this post as soon as you're back online.",
    },
    network: {
      title: "Couldn't reach {site}",
      body: "{site} didn't answer. Check your connection, then try again.",
      bodyTimeout: '{site} took too long to answer. Try again in a moment.',
      bodyServer: '{site} is having trouble right now. Try again in a moment.',
    },
    xChanged: {
      title: '{site} changed something on their side',
      body: "Downloader can't read this post right now. An update usually fixes this.",
    },
    unknown: {
      title: 'Something went wrong',
      body: "Downloader couldn't load this post. Try again in a moment.",
    },
    unavailable: {
      protected: {
        title: 'These posts are protected',
        body: "The author limits who can see their posts, so Downloader can't get this one.",
      },
      suspended: {
        title: 'The author is suspended',
        body: "X has suspended the author, so this post and its media aren't available.",
      },
      ageRestricted: {
        title: 'X restricts this media',
        body: "X doesn't share restricted media with other apps, so Downloader can't save it.",
      },
      sensitive: {
        title: 'X is hiding this media',
        body: "X marked this media as sensitive and doesn't make it available, so Downloader can't save it.",
      },
      withheld: {
        title: 'Not available in your country',
        body: "X withheld this post where you are, so Downloader can't get it.",
      },
      violatedRules: {
        title: 'X removed this post',
        body: "X says it broke the X Rules, so its media isn't available anymore.",
      },
      deleted: {
        title: 'This post was deleted',
        body: "It isn't on X anymore, so there's nothing to save.",
      },
      mediaRemoved: {
        title: 'X removed this media',
        body: 'X disabled the media in this post, usually after a copyright report. The post itself is still up.',
      },
      other: {
        title: "This post isn't available",
        body: "{site} isn't showing this post right now, so Downloader can't get it.",
      },
      telegramTooLarge: {
        title: 'This video stays in Telegram',
        body: "It's too large for Telegram's public preview, so there's no file to download.",
      },
      telegramAppOnly: {
        title: 'Only in the Telegram app',
        body: "Telegram doesn't show this post on the web, so Downloader can't get it.",
      },
      privateChat: {
        title: 'This is a private Telegram chat',
        body: 'Downloader only sees posts Telegram shows to everyone. Try a link to a post in a public channel.',
      },
    },
    fromX: {
      label: 'FROM X',
      labelTelegram: 'FROM TELEGRAM',
    },
    noMedia: {
      title: 'No video in this post',
      textOnly: "It's text only, so there's nothing to save.",
      linkCard: "It shares a link preview, which Downloader can't save.",
      poll: "It's a poll, so there's nothing to save.",
      broadcast: "This post links to a live broadcast, which X doesn't offer as a file.",
      space: 'This post links to a Space. Downloader saves videos, GIFs and photos.',
      streamOnlyTitle: "This video can't be saved",
      streamOnly: "X only streams it, so there's no file to download.",
    },
    cantSave: {
      space: "Spaces can't be saved",
      broadcast: "Live broadcasts can't be saved",
      article: "Articles can't be saved",
      body: 'Downloader saves videos, GIFs and photos from posts.',
    },
    noLink: {
      title: 'No post link found',
      body: "The shared text doesn't include a link to an X or Telegram post.",
    },
    otherSite: {
      title: 'Only X and Telegram posts work',
      body: 'This link opens {site}. Try a link to an X or Telegram post instead.',
      bodyUnknown: 'This link opens another website. Try a link to an X or Telegram post instead.',
    },
    notPost: {
      title: "This link isn't a post",
      body: 'It opens {thing}. Try a link to a post instead.',
    },
    downloadStopped: {
      title: 'Download stopped at {percent}',
      body: 'The connection dropped.',
    },
    downloadNotStarted: {
      title: "Couldn't start the download",
      bodyRefused: "The file didn't come through.",
    },
    transferUnknown: {
      title: "Couldn't finish this save",
      body: 'Downloader hit an unexpected problem.',
    },
    storage: {
      title: 'Not enough space',
      body: {
        video: 'Free up about {size} to save this video.',
        gif: 'Free up about {size} to save this GIF.',
        photo: 'Free up about {size} to save this photo.',
        batch: 'Free up about {size} to save these items.',
        batchSome: 'Saved {saved} of {total}. Free up about {size} more.',
      },
    },
    permission: {
      title: { ios: "Downloader can't add to Photos", android: "Downloader can't add to Gallery" },
      bodyBlocked: { ios: 'Saving continues once Photos access is on.', android: 'Saving continues once Storage access is on.' },
      bodyAsk: 'Downloader needs storage access to save.', // Android only
    },
    saveFailed: {
      title: { ios: "Couldn't save to Photos", android: "Couldn't save to Gallery" },
      body: {
        video: 'You can still share the video.',
        gif: 'You can still share the GIF.',
        photo: 'You can still share the photo.',
        batch: 'The downloads are kept for a retry.',
      },
    },
    partial: {
      download: "Saved {saved} of {total} · {failed} couldn't download",
      save: "Saved {saved} of {total} · {failed} couldn't be saved",
    },
    action: {
      tryAnotherLink: 'Try another link',
      openInX: 'Open in X',
      openInTelegram: 'Open in Telegram',
      retry: 'Retry',
      tryAgain: 'Try again',
      checkUpdates: 'Check for updates',
      knownProblems: 'Known problems',
      allowAccess: 'Allow access',
      shareInstead: 'Share instead',
      saveIn: 'Save in {label}',
      saveSmaller: 'Save smaller version',
      retryItems: {
        one: 'Retry 1 item',
        other: 'Retry {count} items',
      },
    },
  },

  /** The privacy promise. Only the five keys in ALLOWED_NO_ACCOUNT_KEYS (forbidden.ts) may say "No account(s)" (8.3.3). */
  privacy: {
    savedPrivately: 'Saved privately. No account, no tracking.',
    promise: 'No accounts. No tracking.',
    promiseDetail: 'Everything stays on your phone.',
    footer: 'No accounts. No ads. No tracking.',
    tagline: 'Save videos from X and Telegram. No accounts, no tracking.',
    title: 'Privacy',
    body: { ios: PRIVACY_BODY_IOS, android: PRIVACY_BODY_ANDROID },
  },

  /** The transfers sheet, DownloadCard and TransferPill (6.16, 6.20, 7.9). */
  transfers: {
    list: {
      title: 'Downloads',
      clear: 'Clear',
    },
    doneRow: {
      one: '1 item · {savedAgo}',
      other: '{count} items · {savedAgo}',
    },
    failedRow: '{count} failed',
    card: {
      header: {
        one: '@{handle} · 1 item',
        other: '@{handle} · {count} items',
      },
    },
    kind: {
      video: 'Video {index} of {total}',
      gif: 'GIF {index} of {total}',
      photo: 'Photo {index} of {total}',
    },
    row: {
      video: 'Video {index} · {quality}',
      videoSingle: 'Video · {quality}',
      gif: 'GIF',
      photo: 'Photo',
    },
    status: {
      waiting: 'Waiting',
      paused: 'Paused',
      saving: 'Saving…',
      saved: 'Saved',
      failed: 'Failed',
      canceled: 'Canceled',
      unavailable: 'Unavailable',
      interrupted: 'Interrupted',
      readyToSave: 'Ready to save',
    },
    action: {
      retry: 'Retry',
      save: 'Save',
      downloadAgain: 'Download again',
      resume: 'Resume',
      share: 'Share',
      remove: 'Remove',
    },
    /** The choice Share offers for an item whose post has text: the file with the text as its caption, or alone. */
    share: {
      withText: { ios: 'Share with Text', android: 'Share with text' },
      videoOnly: { ios: 'Share Video Only', android: 'Share video only' },
      gifOnly: { ios: 'Share GIF Only', android: 'Share GIF only' },
      photoOnly: { ios: 'Share Photo Only', android: 'Share photo only' },
    },
    /** The media type: lowered inside spoken sentences (`typeWord()`), and the quality sheet's subtitle with no duration (6.14). */
    type: {
      video: 'Video',
      gif: 'GIF',
      photo: 'Photo',
    },
    pill: {
      savingVideo: 'Saving video · {percent}',
      savingGif: 'Saving GIF · {percent}',
      savingPhoto: 'Saving photo · {percent}',
      savingItems: 'Saving {count} items · {percent}',
      offline: 'Waiting for connection · {percent}',
      paused: 'Paused · Resume', // Android only
      ready: {
        one: '1 download ready · Save',
        other: '{count} downloads ready · Save',
      },
      savedVideo: 'Saved video',
      savedGif: 'Saved GIF',
      savedPhoto: 'Saved photo',
      savedItems: 'Saved {count} items',
      failed: {
        one: '1 save failed · Review',
        other: '{count} saves failed · Review',
      },
      interrupted: {
        one: '1 save interrupted · Review',
        other: '{count} saves interrupted · Review',
      },
    },
  },

  /** Toasts and the Undo bar (6.21). Actions other than Undo reuse error.action.*. */
  toast: {
    undo: 'Undo',
    restored: 'Restored',
    downloadCanceled: 'Download canceled',
    canceledItems: {
      one: 'Canceled 1 item',
      other: 'Canceled {count} items',
    },
    canceledItemsSaved: {
      one: 'Canceled 1 item · {saved} saved',
      other: 'Canceled {count} items · {saved} saved',
    },
    listCleared: 'List cleared',
    rowRemoved: 'Removed from the list',
    fileGone: { ios: "Can't find it in Photos", android: "Can't find it in Gallery" },
    linkCopied: 'Link copied',
    textCopied: 'Text copied',
    allowAccess: { ios: 'Allow Photos access to save', android: 'Allow storage access to save' },
    noSpace: 'Not enough space to save',
  },

  /** The Save header's offline status (6.22). */
  offline: {
    status: 'Offline',
    back: 'Back online',
  },

  /** The crash screens (7.7). src/components/app-error.tsx keeps this copy inline; a test keeps the two equal. */
  crash: {
    title: 'Something went wrong',
    appBody: 'Downloader hit an unexpected problem. Your saved videos are safe.',
    screenBody: 'This screen hit an unexpected problem. Your saved videos are safe.',
    retry: 'Try again',
    copyDetails: 'Copy error details',
    copied: 'Copied',
    knownProblems: 'Known problems',
    linkFailed: "Couldn't open the link",
    details: 'Downloader {version} ({build}) · {os} {osVersion} · {errorName}: {errorMessage}',
  },

  /** Spoken-only text: labels, hints, values and announcements. Units and times use the spoken forms of 9.4. */
  a11y: {
    dock: {
      label: 'Save controls',
      saveSize: '{action}, {size}',
      postReady: 'Post ready. {name}. {action}.',
      cancel: {
        one: 'Cancel download',
        other: 'Cancel downloads',
      },
      cancelDisabled: { ios: "Saving to Photos can't be canceled", android: "Saving to Gallery can't be canceled" },
      share: 'Share',
      copyText: 'Copy text',
      shareText: 'Share text',
      dismiss: 'Dismiss',
      retryIn: {
        one: 'Tries again by itself in 1 second',
        other: 'Tries again by itself in {count} seconds',
      },
    },
    notice: {
      dismissNudge: 'Dismiss suggestion', // iOS only
      notNow: 'Not now', // Android only
      dismiss: 'Dismiss',
    },
    input: {
      label: 'Post link',
      hint: 'Paste or type a link to an X or Telegram post',
      clear: 'Clear link',
      cancel: 'Cancel',
    },
    quality: {
      chip: 'Quality: {label}',
      chipHint: 'Opens quality options',
      row: '{label}{tags}, {size}',
      tagBest: ', best',
      tagDataSaver: ', data saver',
    },
    post: {
      header: '{name}{badge}, at {handle}, {time}. {text}',
      badgeVerified: ', verified',
      badgeOrganization: ', verified organization',
      badgeGovernment: ', government',
      more: 'More options for this post',
      stats: '{likes}, {replies}, {views}, posted {date}',
      likes: {
        one: '1 like',
        other: '{count} likes',
      },
      replies: {
        one: '1 reply',
        other: '{count} replies',
      },
      views: {
        one: '1 view',
        other: '{count} views',
      },
    },
    media: {
      video: 'Video, {duration}',
      gif: 'GIF',
      photo: 'Photo',
      saved: ', saved',
    },
    tile: {
      video: 'Video {index} of {total}, {duration}',
      gif: 'GIF {index} of {total}',
      photo: 'Photo {index} of {total}',
      unavailable: ', unavailable',
      percent: '{percent} percent',
      saved: 'Saved',
    },
    progress: {
      video: 'Downloading video',
      gif: 'Downloading GIF',
      photo: 'Downloading photo',
      items: 'Saving {count} items',
      value: '{percent} percent, {pair}',
      milestone: '{percent} percent',
      milestoneBatch: '{percent} percent, {saved} of {total} saved',
      stalled: 'Waiting for the file',
      resumed: 'Download resumed',
      saving: { ios: 'Saving to Photos', android: 'Saving to Gallery' },
    },
    card: {
      header: {
        one: 'Saving 1 item from at {handle}, {percent} percent',
        other: 'Saving {count} items from at {handle}, {percent} percent',
      },
      row: '{label}, {status}',
      retry: 'Retry {type} {index}',
    },
    pill: {
      saving: {
        one: 'Transfers: saving {type}, {percent} percent. Opens transfers.',
        other: 'Transfers: saving {count} items, {percent} percent. Opens transfers.',
      },
      hintOpen: 'Opens transfers',
      hintResume: 'Resumes the download', // Android only
      hintSave: 'Saves the download',
    },
    toast: {
      undoAvailable: '{message}. Undo available.',
      undoCancel: 'Undo cancel',
      undoClear: 'Undo clear',
      undoRemove: 'Undo remove',
    },
    list: {
      row: '{kind} from {name}, {status}',
      savedSize: 'Saved, {size}',
    },
    offline: {
      off: "You're offline. Saves continue when you're back.",
      back: 'Back online.',
    },
    skeleton: 'Loading post',
    success: {
      photos: { ios: 'Saved to Photos', android: 'Saved to Gallery' },
    },
    partial: {
      download: "Saved {saved} of {total}. {failed} couldn't download.",
      save: "Saved {saved} of {total}. {failed} couldn't be saved.",
    },
    error: {
      card: '{title}. {body}',
    },
    sheet: {
      close: 'Close',
    },
  },
} as const;

export type Strings = typeof strings;

/** Strings that exist only on iOS (10.4, "iOS only"). */
export const IOS_ONLY = ['dock.notice.nudge', 'a11y.notice.dismissNudge'] as const satisfies readonly TextKey[];

/** Strings that exist only on Android (10.4, "Android only"). */
export const ANDROID_ONLY = [
  'dock.notice.suggestionEyebrow',
  'dock.primary.backToX',
  'dock.primary.backToTelegram',
  'dock.caption.suggestion',
  'input.hint.clipboardEmpty',
  'input.hint.clipboardFailed',
  'error.permission.bodyAsk',
  'transfers.pill.paused',
  'a11y.notice.notNow',
  'a11y.pill.hintResume',
] as const satisfies readonly TextKey[];
