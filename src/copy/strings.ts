/**
 * Every text the app shows or speaks, grouped by area. Code reads them through t() and tp() (./t.ts) and never spells a
 * text itself.
 *
 * **To change a text, change it in docs/DESIGN.md 10.4 as well:** a test keeps the two equal, and others check the
 * wording rules of 10.1 and 10.3, among them that nothing mentions signing in (8.3).
 *
 * - A value is a string, an `{ ios, android }` pair or a `{ one, other }` plural. Where files go is "Photos" on iOS and
 *   "Gallery" on Android.
 * - Placeholders receive formatted text: {size} is "24 MB", {percent} is "62%" (a bare "62" in the spoken `a11y` texts),
 *   {pair} is "14.9 of 24.0 MB", {handle} has no "@".
 * - Texts marked "iOS only" or "Android only" exist on one platform. They are listed at the end of the file.
 * - `\u00a0` is a space where no line ends. The app's name has one, and the tour's texts have it where a line end would
 *   tear apart what belongs together.
 */
import type { TextKey } from './t';

/** The app's name. No line ends in it: its first word alone is X, which is somebody else. */
const APP = 'X\u00a0Downloader';

export const strings = {
  /** The Save screen's header (6.30) and its idle canvas (7.1). */
  save: {
    header: {
      title: APP,
    },
    home: {
      offline: `You can still paste a link. ${APP} finds it when you're back online.`,
    },
  },

  /** The tour, "How it works" (7.10): what each step says, its buttons, and the words in its pictures. */
  tour: {
    title: 'How it works',
    skip: 'Skip',
    next: 'Next',
    done: 'Get started',
    privacy: 'Privacy policy',
    share: {
      title: 'Share a video from X',
      text: {
        ios: `Tap Share, then Share\u00a0via, and choose ${APP}.`,
        android: `Tap Share under the post, then choose ${APP}.`,
      },
      hint: {
        ios: 'Not there? Tap More at the end of the row.',
        android: 'Not there? Tap Share\u00a0via or More to see every app.',
      },
    },
    paste: {
      title: 'Or copy its link',
      text: {
        ios: `Tap Share, then Copy\u00a0link. In\u00a0${APP}, tap Paste.`,
        android: `Tap Share, then Copy\u00a0link. In\u00a0${APP}, tap Paste\u00a0link.`,
      },
    },
    save: {
      title: 'Then tap Save',
      text: {
        ios: 'Videos, photos and GIFs go to Photos, in the best quality X has.',
        android: 'Videos, GIFs and photos go to your gallery, in the best quality X has.',
      },
    },
    picture: {
      copyLink: 'Copy link',
      shareVia: 'Share via', // iOS only
      link: 'x.com/name/status/1234567890',
      paste: { ios: 'Paste', android: 'Paste link' },
    },
  },

  /** The Dock, the card at the bottom of the Save screen (6.1): notices, the primary button and the line above it. */
  dock: {
    notice: {
      nudge: 'Copied a link? Tap Paste.', // iOS only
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
    },
  },

  /** The link field (6.2) and its hints while typing (10.2). */
  input: {
    placeholder: 'Paste an X link',
    placeholderNext: 'Paste the next link',
    lift: {
      byHandle: 'Post by @{handle}',
      noHandle: 'X post',
    },
    hint: {
      invalid: 'Paste a link to a post on X',
      notPost: "That's {thing}, not a post",
      otherSite: `${APP} can't open {site} links`,
      otherSiteUnknown: `${APP} only works with X`,
      clipboardEmpty: 'No X link on your clipboard', // Android only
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
    },
  },

  /** The post's card (6.7 to 6.13). */
  post: {
    handleTime: '@{handle} · {time}',
    replyingTo: 'Replying to @{handle}',
    more: 'more',
    menu: {
      openInX: 'Open in X',
      copyLink: { ios: 'Copy Link', android: 'Copy link' },
      copyText: { ios: 'Copy Text', android: 'Copy text' },
      shareLink: { ios: 'Share Link', android: 'Share link' },
      shareText: { ios: 'Share Text', android: 'Share text' },
    },
    badge: {
      gif: 'GIF',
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

  /** The quality sheet (6.14) and the button that opens it (6.6). */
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

  /** The primary button while it shows progress (6.15), and the line above it. */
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

  /** What a saved row of the downloads list says (7.1), and what Share is called for each type. */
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
      unsureTitle: "Couldn't find this post",
      unsureBody: 'It may have been deleted, or X may be having trouble. Try again in a moment.',
    },
    brokenLink: {
      title: "This link doesn't work",
      body: "The short link doesn't open anything on X. Try copying the post's link again.",
    },
    rateLimited: {
      title: 'X needs a short break',
      body: `X is limiting how often posts can load. ${APP} will try again by itself.`,
      bodyLong: 'X is limiting how often posts can load. Try again in a few minutes.',
      caption: 'Retrying in {wait}',
      captionLong: 'Try again in {wait}',
      retryNow: 'Retry now · {countdown}',
      retryNowPlain: 'Retry now',
    },
    offline: {
      title: "You're offline",
      body: `${APP} will find this post as soon as you're back online.`,
    },
    network: {
      title: "Couldn't reach X",
      body: "X didn't answer. Check your connection, then try again.",
      bodyTimeout: 'X took too long to answer. Try again in a moment.',
      bodyServer: 'X is having trouble right now. Try again in a moment.',
    },
    xChanged: {
      title: 'X changed something on their side',
      body: `${APP} can't read this post right now. If trying again doesn't help, an update usually does.`,
    },
    unknown: {
      title: 'Something went wrong',
      body: `${APP} couldn't load this post. Try again in a moment.`,
    },
    unavailable: {
      protected: {
        title: 'These posts are protected',
        body: `The author limits who can see their posts, so ${APP} can't get this one.`,
      },
      suspended: {
        title: 'The author is suspended',
        body: "X has suspended the author, so this post and its media aren't available.",
      },
      ageRestricted: {
        title: 'X restricts this media',
        body: `X doesn't share restricted media with other apps, so ${APP} can't save it.`,
      },
      sensitive: {
        title: 'X is hiding this media',
        body: `X marked this media as sensitive and doesn't make it available, so ${APP} can't save it.`,
      },
      withheld: {
        title: 'Not available in your country',
        body: `X withheld this post where you are, so ${APP} can't get it.`,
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
        body: `X isn't showing this post right now, so ${APP} can't get it.`,
      },
    },
    fromX: {
      label: 'FROM X',
    },
    noMedia: {
      title: 'No video in this post',
      textOnly: "It's text only, so there's nothing to save.",
      linkCard: `It shares a link preview, which ${APP} can't save.`,
      poll: "It's a poll, so there's nothing to save.",
      broadcast: "This post links to a live broadcast, which X doesn't offer as a file.",
      space: `This post links to a Space. ${APP} saves videos, GIFs and photos.`,
      streamOnlyTitle: "This video can't be saved",
      streamOnly: "X only streams it, so there's no file to download.",
    },
    cantSave: {
      space: "Spaces can't be saved",
      broadcast: "Live broadcasts can't be saved",
      article: "Articles can't be saved",
      body: `${APP} saves videos, GIFs and photos from posts.`,
    },
    noLink: {
      title: 'No X link found',
      body: "The shared text doesn't include a link to a post on X.",
    },
    otherSite: {
      title: `${APP} only works with X`,
      body: 'This link opens {site}. Try a link to a post on X instead.',
      bodyUnknown: 'This link opens another website. Try a link to a post on X instead.',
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
      body: `${APP} hit an unexpected problem.`,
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
      title: { ios: `${APP} can't add to Photos`, android: `${APP} can't add to Gallery` },
      // iOS ends the app when its Photos access changes, so nothing continues there.
      bodyBlocked: { ios: 'Allow access, then save this post again.', android: 'Saving continues once Storage access is on.' },
      bodyAsk: `${APP} needs storage access to save.`, // Android only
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

  /** The downloads list with its rows and Share menu (6.16, 7.1), and saves that go on after the Dock moved to a new link. */
  transfers: {
    list: {
      title: 'Downloads',
      clear: 'Clear',
    },
    kind: {
      video: 'Video {index} of {total}',
      gif: 'GIF {index} of {total}',
      photo: 'Photo {index} of {total}',
    },
    status: {
      waiting: 'Waiting',
      saving: 'Saving…',
      failed: 'Failed',
      readyToSave: 'Ready to save',
    },
    action: {
      save: 'Save',
      remove: 'Remove',
    },
    /** The choice Share offers for an item whose post has text: the file with the text as its caption, or alone. */
    share: {
      withText: { ios: 'Share with Text', android: 'Share with text' },
      videoOnly: { ios: 'Share Video Only', android: 'Share video only' },
      gifOnly: { ios: 'Share GIF Only', android: 'Share GIF only' },
      photoOnly: { ios: 'Share Photo Only', android: 'Share photo only' },
    },
    /**
     * The media type, in the History's rows ("Video · 0:31 · 23 MB") and as the quality sheet's subtitle without a duration.
     * Spoken for an item in a row of either list, and lowercase inside sentences (`typeWord()`).
     */
    type: {
      video: 'Video',
      gif: 'GIF',
      photo: 'Photo',
    },
    pill: {
      savedVideo: 'Saved video',
      savedGif: 'Saved GIF',
      savedPhoto: 'Saved photo',
      savedItems: 'Saved {count} items',
      failed: {
        one: '1 save failed',
        other: '{count} saves failed',
      },
    },
  },

  /** What was saved before this visit, below the downloads (7.1). */
  history: {
    title: 'History',
    showMore: 'Show more',
    private: 'Your history stays on this device',
  },

  /** Toasts and the Undo bar (6.21). Other actions than Undo use `error.action`. */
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
    historyCleared: 'History cleared',
    rowRemoved: 'Removed from the list',
    fileGone: { ios: 'Share it from Photos instead', android: "Can't find it in Gallery" },
    linkCopied: 'Link copied',
    textCopied: 'Text copied',
    allowAccess: { ios: 'Allow Photos access, then save again', android: 'Allow storage access to save' },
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
    appBody: `${APP} hit an unexpected problem. Your saved videos are safe.`,
    screenBody: 'This screen hit an unexpected problem. Your saved videos are safe.',
    retry: 'Try again',
    copyDetails: 'Copy error details',
    copied: 'Copied',
    knownProblems: 'Known problems',
    linkFailed: "Couldn't open the link",
    details: 'X Downloader {version} ({build}) · {os} {osVersion} · {errorName}: {errorMessage}',
  },

  /** Texts for screen readers only: labels, hints, values and announcements. */
  a11y: {
    tour: {
      step: 'Step {step} of {total}. {title}. {text}',
    },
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
    },
    input: {
      label: 'X post link',
      hint: 'Paste or type a link to a post on X',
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
      stats: '{likes}, {replies}, posted {date}',
      likes: {
        one: '1 like',
        other: '{count} likes',
      },
      replies: {
        one: '1 reply',
        other: '{count} replies',
      },
    },
    media: {
      video: 'Video, {duration}',
      gif: 'GIF',
      photo: 'Photo',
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
      retry: 'Retry {type} {index}',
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
      clear: 'Clear downloads',
    },
    history: {
      open: 'Opens the post again',
      clear: 'Clear history',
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

/** The texts marked "iOS only". */
export const IOS_ONLY = ['tour.picture.shareVia', 'dock.notice.nudge', 'a11y.notice.dismissNudge'] as const satisfies readonly TextKey[];

/** The texts marked "Android only". */
export const ANDROID_ONLY = [
  'dock.notice.suggestionEyebrow',
  'dock.primary.backToX',
  'dock.caption.suggestion',
  'input.hint.clipboardEmpty',
  'input.hint.clipboardFailed',
  'error.permission.bodyAsk',
  'a11y.notice.notNow',
] as const satisfies readonly TextKey[];
