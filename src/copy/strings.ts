/**
 * Every string X Video shows or speaks, exactly as docs/DESIGN.md section 10.4 lists them, grouped by area.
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
const PRIVACY_BODY_IOS = `No accounts. X Video never asks who you are, and it has no ads, no analytics and no tracking.

X Video talks only to X. When you share or paste a post, it asks X's public embed service for that post, then downloads the media from X's servers. Nothing is uploaded, and nothing about you is sent anywhere else.

Your Library, history and settings stay on this phone. You can clear the Library and its history in Settings › Library storage.

Clipboard: X Video only checks whether a link was copied, and reads it only when you tap Paste. You can turn this off with Clipboard suggestions in Settings.

Photos: X Video can only add files to Photos. It can't see the photos and videos already there.

Known problems opens X Video's public list of reported problems on GitHub, in your browser. X Video sends nothing with it.`;

const PRIVACY_BODY_ANDROID = `No accounts. X Video never asks who you are, and it has no ads, no analytics and no tracking.

X Video talks only to X. When you share or paste a post, it asks X's public embed service for that post, then downloads the media from X's servers. Nothing is uploaded, and nothing about you is sent anywhere else.

Your Library, history and settings stay on this phone. You can clear the Library and its history in Settings › Library storage.

Clipboard: when you open X Video, it checks the clipboard for a copied X link so it can offer it. Android 12 and later show a short notice when it checks a new copy. Your clipboard never leaves your phone. You can turn this off with Clipboard suggestions in Settings.

Gallery: X Video saves files to Pictures › X Video. On Android 10 and older, it asks once for storage access to do this.

Known problems opens X Video's public list of reported problems on GitHub, in your browser. X Video sends nothing with it.`;

export const strings = {
  /** The Save tab: header, recents, the teaching block and the one-time tip. */
  save: {
    tab: 'Save',
    header: {
      title: 'X Video',
    },
    recents: {
      title: 'Recent',
      seeAll: 'See all in Library',
    },
    teach: {
      title: 'Save from X in two taps',
      link: 'How sharing works',
    },
    tip: {
      text: "Next time, share straight from X. It's one tap.",
      action: 'Show me',
    },
  },

  /** The SaveDock (6.1): notices, the primary button and the caption row. */
  dock: {
    notice: {
      nudge: 'Copied a link? Tap Paste to check it.', // iOS only
      suggestionEyebrow: 'COPIED FROM X', // Android only
      dedupe: 'Already in your Library · Play',
      autoSave: 'Auto-save is on for shared links',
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
      saveAgain: 'Save again',
      selectItems: 'Select items to save',
      chooseQuality: 'Choose quality',
      saveAnother: 'Save another',
      backToX: 'Back to X', // Android only
    },
    caption: {
      idle: { ios: "Copy a post's link in X, then tap Paste", android: "Copy a post's link in X, then tap Paste link" },
      suggestion: 'Tap Paste link to check this post', // Android only
      finding: 'Finding post…',
      stillLooking: 'Still looking…',
      slow: 'Slow connection. Still trying…',
      video: { ios: '{quality} · Saves to Photos', android: '{quality} · Saves to Gallery' },
      videoLibrary: '{quality} · Saves to Library',
      qualityBest: 'Best quality',
      qualitySaver: 'Data saver',
      gif: { ios: 'Saves to Photos as a looping video', android: 'Saves to Gallery as a looping video' },
      gifLibrary: 'Saves to Library as a looping video',
      photo: { ios: 'Full size · Saves to Photos', android: 'Full size · Saves to Gallery' },
      photoLibrary: 'Full size · Saves to Library',
      selected: '{selected} of {total} selected · {size}',
      selectedCount: '{selected} of {total} selected',
      fromLink: '{selected} of {total} selected · from your link',
      selectHint: 'Tap items to choose what to save',
      askQuality: 'Pick a quality to save',
      anotherRunning: 'Another save is still running',
    },
  },

  /** The SmartInput (6.2) and its live hints (10.2). */
  input: {
    placeholder: 'Paste an X link',
    placeholderNext: 'Paste the next link',
    lift: {
      byHandle: 'Post by @{handle}',
      noHandle: 'X post',
    },
    hint: {
      detected: 'Looks like an X post',
      shortLink: 'Looks like an X link',
      invalid: 'Paste a link to a post on X',
      notPost: "That's {thing}, not a post",
      otherSite: "X Video can't open {site} links",
      otherSiteUnknown: 'X Video works with X posts only',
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

  /** The PostCard family (6.7 to 6.13). */
  post: {
    handleTime: '@{handle} · {time}',
    replyingTo: 'Replying to @{handle}',
    more: 'more',
    quoted: {
      video: "Video from @{handle}'s quoted post",
      gif: "GIF from @{handle}'s quoted post",
      photo: "Photo from @{handle}'s quoted post",
    },
    menu: {
      openInX: 'Open in X',
      copyLink: { ios: 'Copy Link', android: 'Copy link' },
      copyText: { ios: 'Copy Text', android: 'Copy text' },
      shareLink: { ios: 'Share Link', android: 'Share link' },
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
    footnote: 'Sizes are estimates.',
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
    waitingX: 'Waiting for X…',
    waitingConnection: 'Waiting for connection…',
    savingPhotos: { ios: 'Saving to Photos…', android: 'Saving to Gallery…' },
    savingLibrary: 'Saving to Library…',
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

  /** The done state (6.17). */
  success: {
    notice: {
      photos: { ios: 'Saved to Photos · {size}', android: 'Saved to Gallery · {size}' },
      library: 'Saved to Library · {size}',
    },
    caption: {
      photos: { ios: 'In Photos › Recents', android: 'In Gallery › X Video' },
      library: 'In Library',
    },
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
      title: 'X needs a short break',
      body: 'X is limiting how often posts can load. X Video will try again by itself.',
      bodyLong: 'X is limiting how often posts can load. Try again in a few minutes.',
      caption: 'Retrying in {wait}',
      captionLong: 'Try again in {wait}',
      retryNow: 'Retry now · {countdown}',
      retryNowPlain: 'Retry now',
    },
    offline: {
      title: "You're offline",
      body: "X Video will find this post as soon as you're back online.",
    },
    network: {
      title: "Couldn't reach X",
      body: "X didn't answer. Check your connection, then try again.",
      bodyTimeout: 'X took too long to answer. Try again in a moment.',
      bodyServer: 'X is having trouble right now. Try again in a moment.',
    },
    xChanged: {
      title: 'X changed something on their side',
      body: "X Video can't read this post right now. An update usually fixes this.",
    },
    unknown: {
      title: 'Something went wrong',
      body: "X Video couldn't load this post. Try again in a moment.",
    },
    unavailable: {
      protected: {
        title: 'These posts are protected',
        body: "The author limits who can see their posts, so X Video can't get this one.",
      },
      suspended: {
        title: 'The author is suspended',
        body: "X has suspended the author, so this post and its media aren't available.",
      },
      ageRestricted: {
        title: 'X restricts this media',
        body: "X doesn't share restricted media with other apps, so X Video can't save it.",
      },
      sensitive: {
        title: 'X is hiding this media',
        body: "X marked this media as sensitive and doesn't make it available, so X Video can't save it.",
      },
      withheld: {
        title: 'Not available in your country',
        body: "X withheld this post where you are, so X Video can't get it.",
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
        body: "X isn't showing this post right now, so X Video can't get it.",
      },
    },
    fromX: {
      label: 'FROM X',
    },
    noMedia: {
      title: 'No video in this post',
      textOnly: "It's text only, so there's nothing to save.",
      linkCard: "It shares a link preview, which X Video can't save.",
      poll: "It's a poll, so there's nothing to save.",
      broadcast: "This post links to a live broadcast, which X doesn't offer as a file.",
      space: 'This post links to a Space. X Video saves videos, GIFs and photos.',
      streamOnlyTitle: "This video can't be saved",
      streamOnly: "X only streams it, so there's no file to download.",
    },
    cantSave: {
      space: "Spaces can't be saved",
      broadcast: "Live broadcasts can't be saved",
      article: "Articles can't be saved",
      body: 'X Video saves videos, GIFs and photos from posts.',
    },
    noLink: {
      title: 'No X link found',
      body: "The shared text doesn't include a link to a post on X.",
    },
    otherSite: {
      title: 'X Video works with X posts only',
      body: 'This link opens {site}. Try a link to a post on X instead.',
      bodyUnknown: 'This link opens another website. Try a link to a post on X instead.',
    },
    notPost: {
      title: "This link isn't a post",
      body: 'It opens {thing}. Try a link to a post instead.',
    },
    downloadStopped: {
      title: 'Download stopped at {percent}',
      body: 'The connection to X dropped.',
    },
    downloadNotStarted: {
      title: "Couldn't start the download",
      bodyRefused: "X didn't send the file.",
    },
    transferUnknown: {
      title: "Couldn't finish this save",
      body: 'X Video hit an unexpected problem.',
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
      title: { ios: "X Video can't add to Photos", android: "X Video can't add to Gallery" },
      bodyBlocked: { ios: 'Saving continues once Photos access is on.', android: 'Saving continues once Storage access is on.' },
      bodyAsk: 'X Video needs storage access to save.', // Android only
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
      howToSave: 'How to save from X',
      allowAccess: 'Allow access',
      shareInstead: 'Share instead',
      saveIn: 'Save in {label}',
      saveSmaller: 'Save smaller version',
      retryItems: {
        one: 'Retry 1 item',
        other: 'Retry {count} items',
      },
    },
    library: {
      loadTitle: "Couldn't open your Library",
      loadBody: 'Your saved files are still on this phone. Try again, or restart X Video.',
      reset: {
        ios: "Your Library couldn't be read, so X Video started a new one. Files in Photos aren't affected.",
        android: "Your Library couldn't be read, so X Video started a new one. Files in Gallery aren't affected.",
      },
      newerTitle: 'Your Library needs a newer X Video',
      newerBody:
        "A newer version of X Video saved it, and it's safe on this phone. Until you update, new saves stay in the Library only until X Video closes.",
      actionsUnavailable: 'Available once your Library opens',
    },
    settings: {
      loadTitle: "Couldn't load your settings",
      loadBody: "X Video is using the defaults. Changes won't be kept until they load.",
      newerTitle: 'Your settings need a newer X Video',
      newerBody: "A newer version of X Video saved them. Until you update, X Video uses the defaults and doesn't save changes.",
    },
  },

  /** The Library tab (6.25, 7.3). */
  library: {
    tab: 'Library',
    title: 'Library',
    search: 'Search by name or text',
    select: 'Select', // iOS only
    selectAll: { ios: 'Select All', android: 'Select all' },
    deselectAll: 'Deselect All', // iOS only
    done: 'Done', // iOS only
    selectedCount: '{count} selected', // Android only
    toolbar: {
      share: 'Share',
      saveToPhotos: { ios: 'Save to Photos', android: 'Save' },
      removeFiles: { ios: 'Remove Files', android: 'Remove files' },
      delete: 'Delete',
    },
    filter: {
      all: 'All',
      videos: 'Videos',
      gifs: 'GIFs',
      photos: 'Photos',
    },
    summary: {
      one: '1 item · {size} on this phone',
      other: '{count} items · {size} on this phone',
    },
    summaryNoFiles: {
      one: '1 item · no files on this phone',
      other: '{count} items · no files on this phone',
    },
    section: {
      today: 'Today',
      yesterday: 'Yesterday',
      thisWeek: 'Earlier this week',
      month: '{month} {year}',
    },
    row: {
      time: ' · {time}',
      meta: {
        video: 'Video · {quality} · {size}',
        gif: 'GIF · {size}',
        photo: 'Photo · {size}',
        position: ' · {index} of {total}',
      },
      fileRemoved: 'File removed · ',
      downloadAgain: 'Tap to download again',
      downloading: 'Downloading… {percent}',
      failed: "Couldn't download · Tap to retry",
      waiting: 'Waiting for connection',
      swipeDelete: 'Delete',
    },
    menu: {
      play: 'Play',
      share: 'Share',
      saveAgain: { ios: 'Save to Photos Again', android: 'Save to Gallery again' },
      openPost: { ios: 'Open Post in X', android: 'Open post in X' },
      copyLink: { ios: 'Copy Link', android: 'Copy link' },
      details: 'Details',
      removeFile: { ios: 'Remove File', android: 'Remove file' },
      delete: 'Delete',
    },
    empty: {
      title: 'Nothing saved yet',
      body: 'Videos, GIFs and photos you save from X show up here.',
      step1: 'Share a post from X to X Video',
      step2: { ios: 'Or copy its link and tap Paste', android: 'Or copy its link and tap Paste link' },
      howTo: 'How to save from X',
      goToSave: 'Go to Save',
    },
    filterEmpty: {
      videos: {
        title: 'No videos yet',
        body: 'Videos you save show up here.',
      },
      gifs: {
        title: 'No GIFs yet',
        body: 'GIFs you save show up here.',
      },
      photos: {
        title: 'No photos yet',
        body: 'Photos you save show up here.',
      },
      showAll: 'Show all',
    },
    noResults: {
      title: 'No matches for “{query}”',
      body: 'Search looks at names, handles and post text.',
    },
  },

  /** The Player (6.26, 7.4). */
  player: {
    time: ' · {time}',
    replay: 'Replay',
    cantPlay: {
      title: "Can't play this file",
      body: 'It may be damaged. Download it again to replace it.',
    },
    removed: {
      title: 'This file was removed',
      body: "It's still in your history. Download it again to watch.",
    },
    downloadAgain: 'Download again',
    counter: '{index} of {total}',
    menu: {
      copyLink: { ios: 'Copy Link', android: 'Copy link' },
      details: 'Details',
      openPost: { ios: 'Open Post in X', android: 'Open post in X' },
    },
  },

  /** Settings and its pages (6.27, 7.5). */
  settings: {
    tab: 'Settings',
    title: 'Settings',
    section: {
      saving: 'Saving',
      experience: 'Experience',
      storage: 'Storage',
      about: 'About',
    },
    quality: {
      title: 'Default quality',
      best: 'Best',
      dataSaver: 'Data saver',
      ask: 'Ask every time',
      footnote: 'Best picks the highest quality X offers. Data saver picks 480p or lower.',
    },
    current: ' (current)', // Android only
    saveToPhotos: {
      title: { ios: 'Save to Photos automatically', android: 'Save to Gallery automatically' },
    },
    keepCopy: {
      title: 'Keep a copy in Library',
      locked: { ios: 'Always on while Save to Photos is off', android: 'Always on while Save to Gallery is off' },
      footnote: 'Lets you replay and share saves in X Video. Uses space on this phone.',
    },
    autoSave: {
      title: 'Save automatically when shared',
      footnote: 'Posts you share to X Video start saving right away at your default quality. You can still cancel.',
    },
    clipboard: {
      title: 'Clipboard suggestions',
      footnote: {
        ios: 'When you copy a link, X Video offers a Paste shortcut. It only checks whether a link was copied, and reads it only when you tap Paste.',
        android:
          'When you copy an X link, X Video offers it when you open the app. Android 12 and later show a short notice when it checks a new copy. Your clipboard never leaves your phone.',
      },
    },
    haptics: {
      title: 'Haptics',
    },
    appearance: {
      title: 'Appearance',
      system: 'System',
      light: 'Light',
      dark: 'Dark',
    },
    storage: {
      title: 'Library storage',
    },
    clearFiles: {
      title: 'Clear library files',
      footnote: {
        ios: 'Removes saved files from X Video. Your history stays, and nothing in Photos is touched.',
        android: 'Removes saved files from X Video. Your history stays, and nothing in Gallery is touched.',
      },
    },
    clearHistory: {
      title: 'Clear history',
      footnote: 'Removes every item from the Library, including its files.',
    },
    about: {
      title: 'About X Video',
      name: 'X Video',
      version: 'Version {version} ({build})',
    },
    version: {
      value: '{version} ({build})',
    },
    whatsNew: {
      title: "What's new",
      version: 'Version {version}',
      v1_0_0: {
        '1': 'Save videos, GIFs and photos from public posts on X.',
        '2': 'Share a post from X to X Video, or paste its link.',
        '3': 'Choose a quality for each video, or let X Video pick.',
        '4': 'Replay, share and manage your saves in the Library.',
        '5': "Downloads pause when you're offline and continue when you're back.",
      },
    },
    howToSave: {
      title: 'How to save from X',
    },
    sourceCode: {
      title: 'Source code',
    },
    privacy: {
      title: 'Privacy',
    },
    licenses: {
      title: 'Open-source licenses',
    },
    knownProblems: {
      title: 'Known problems',
    },
    footer: "X Video is an independent app and isn't affiliated with X Corp.",
    storagePage: {
      caption: 'used by X Video on this phone',
      calculating: 'Calculating…',
      unknown: '—',
      failed: "Couldn't measure storage",
      videos: 'Videos',
      gifs: 'GIFs',
      photos: 'Photos',
      zero: '0 bytes',
      empty: 'Nothing stored yet',
      note: {
        ios: 'Files saved to Photos are managed in the Photos app.',
        android: 'Files saved to Gallery are managed in your gallery app.',
      },
    },
  },

  /** The privacy promise. Only the five keys in ALLOWED_NO_ACCOUNT_KEYS (forbidden.ts) may say "No account(s)" (8.3.3). */
  privacy: {
    savedPrivately: 'Saved privately. No account, no tracking.',
    promise: 'No accounts. No tracking.',
    promiseDetail: 'Everything stays on your phone.',
    footer: 'No accounts. No ads. No tracking.',
    tagline: 'Save videos from X. No accounts, no tracking.',
    title: 'Privacy',
    body: { ios: PRIVACY_BODY_IOS, android: PRIVACY_BODY_ANDROID },
  },

  /** The first-run page (6.28). */
  onboarding: {
    headline: 'Save X videos in two taps',
    tileLabel: 'X Video',
    tip: { ios: "Can't see X Video? Tap More.", android: "Can't see X Video? Scroll the list of apps." },
    step1: 'In X, tap Share on a post',
    step2: {
      ios: 'Choose X Video, or copy the link and tap Paste here',
      android: 'Choose X Video, or copy the link and tap Paste link here',
    },
    step3: { ios: 'It lands in Photos', android: 'It lands in Gallery' },
    howSharingWorks: 'How sharing works',
  },

  /** The "How to save from X" sheet (6.28, 7.6). Its footer is privacy.promise, privacy.promiseDetail and the version. */
  shareHelp: {
    title: 'How to save from X',
    /** What a screen reader hears for each numbered step (12.1). */
    stepLabel: 'Step {index} of {total}. {text}.',
    /** The last step of every way. */
    save: { ios: 'Tap Save, and find it in Photos', android: 'Tap Save, and find it in Gallery' },
    share: {
      title: 'Share from X',
      tag: 'Fastest',
      step1: 'Tap Share on a post',
      step2: { ios: 'Tap X Video in the app row', android: 'Choose X Video' },
      tip: { ios: "Can't see X Video? Tap More at the end of the row.", android: "Can't see X Video? Scroll the list of apps." },
    },
    copy: {
      title: 'Copy the link',
      step1: 'Tap Share, then Copy link',
      step2: { ios: 'Open X Video and tap Paste', android: 'Open X Video and tap Paste link' },
    },
    type: {
      title: 'Type or paste',
      step1: 'Type or paste a link in X Video',
      tip: 'Works with x.com, twitter.com and t.co links.',
    },
    version: 'X Video {version}',
    /** The words inside the illustration (6.28.1), which screen readers skip. */
    demo: {
      app: 'X Video',
      copyLink: 'Copy link',
      paste: { ios: 'Paste', android: 'Paste link' },
    },
  },

  /** The transfers sheet, DownloadCard and TransferPill (6.16, 6.20, 7.9). */
  transfers: {
    title: 'Transfers',
    inProgress: 'In progress',
    done: 'Done',
    doneRow: {
      one: '1 item · {savedAgo}',
      other: '{count} items · {savedAgo}',
    },
    failedRow: '{count} failed',
    clearFinished: 'Clear finished',
    empty: {
      title: 'No transfers right now',
      body: 'Saves in progress show up here.',
    },
    card: {
      header: {
        one: '@{handle} · 1 item',
        other: '@{handle} · {count} items',
      },
      cancelAll: 'Cancel all',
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

  /** The Details sheet (7.9). */
  details: {
    title: 'Details',
    label: {
      post: 'Post',
      author: 'Author',
      posted: 'Posted',
      saved: 'Saved',
      type: 'Type',
      quality: 'Quality',
      dimensions: 'Dimensions',
      duration: 'Duration',
      size: 'Size',
      file: 'File',
      inPhotos: { ios: 'In Photos', android: 'In Gallery' },
    },
    value: {
      author: '{name} (@{handle})',
      type: '{type} ({index} of {total} in the post)',
      video: 'Video',
      gif: 'GIF',
      photo: 'Photo',
      quality: '{label} · {bitrate}',
      dimensions: '{width} × {height}',
      yes: 'Yes',
      no: 'No',
    },
    copyLink: 'Copy link',
    openInX: 'Open in X',
    delete: 'Delete',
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
    deleted: 'Deleted',
    deletedItems: 'Deleted {count} items',
    fileRemoved: 'File removed',
    filesRemoved: '{count} files removed',
    libraryFilesCleared: 'Library files cleared',
    historyCleared: 'History cleared',
    transfersCleared: 'Finished transfers cleared',
    copied: 'Copied',
    linkCopied: 'Link copied',
    textCopied: 'Text copied',
    savedToPhotos: { ios: 'Saved to Photos', android: 'Saved to Gallery' },
    savedItemsToPhotos: { ios: 'Saved {count} items to Photos', android: 'Saved {count} items to Gallery' },
    savedSomeToPhotos: { ios: 'Saved {saved} of {total} to Photos', android: 'Saved {saved} of {total} to Gallery' },
    allowAccess: { ios: 'Allow Photos access to save', android: 'Allow storage access to save' },
    saveFailed: { ios: "Couldn't save to Photos", android: "Couldn't save to Gallery" },
    noSpace: 'Not enough space to save',
    itemMissing: "That item isn't in your Library anymore",
    linkFailed: "Couldn't open the link",
    shareUnavailable: "Sharing isn't available here",
  },

  /** The OfflineBanner (6.22). */
  offline: {
    title: "You're offline",
    detail: " · Saves continue when you're back",
    back: 'Back online',
  },

  /** The crash screens (7.7). src/components/app-error.tsx keeps this copy inline; a test keeps the two equal. */
  crash: {
    title: 'Something went wrong',
    appBody: 'X Video hit an unexpected problem. Your saved videos are safe.',
    screenBody: 'This screen hit an unexpected problem. Your saved videos are safe.',
    retry: 'Try again',
    copyDetails: 'Copy error details',
    copied: 'Copied',
    knownProblems: 'Known problems',
    details: 'X Video {version} ({build}) · {os} {osVersion} · {errorName}: {errorMessage}',
  },

  /** Spoken-only text: labels, hints, values and announcements. Units and times use the spoken forms of 9.4. */
  a11y: {
    save: {
      help: 'How to save from X',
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
      play: 'Play',
      share: 'Share',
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
    carousel: {
      page: '{type} {index} of {total}',
    },
    progress: {
      video: 'Downloading video',
      gif: 'Downloading GIF',
      photo: 'Downloading photo',
      items: 'Saving {count} items',
      value: '{percent} percent, {pair}',
      milestone: '{percent} percent',
      milestoneBatch: '{percent} percent, {saved} of {total} saved',
      stalled: 'Waiting for X',
      resumed: 'Download resumed',
      saving: { ios: 'Saving to Photos', android: 'Saving to Gallery' },
      savingLibrary: 'Saving to Library',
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
      undoDelete: 'Undo delete',
      undoCancel: 'Undo cancel',
      undoRemove: 'Undo remove',
      undoClear: 'Undo clear',
    },
    offline: {
      off: "You're offline. Saves continue when you're back.",
      back: 'Back online.',
    },
    skeleton: 'Loading post',
    success: {
      photos: { ios: 'Saved to Photos', android: 'Saved to Gallery' },
      library: 'Saved to Library',
    },
    partial: {
      download: "Saved {saved} of {total}. {failed} couldn't download.",
      save: "Saved {saved} of {total}. {failed} couldn't be saved.",
    },
    error: {
      card: '{title}. {body}',
    },
    library: {
      row: '{media}, by {name}, {time}. {snippet} {size}{inPhotos}.',
      inPhotos: { ios: ', saved to Photos', android: ', saved to Gallery' },
      rowHint: 'Opens the player',
      rowHintRemoved: 'Downloads it again',
      action: {
        share: 'Share',
        saveAgain: { ios: 'Save to Photos again', android: 'Save to Gallery again' },
        copyLink: 'Copy link',
        openPost: 'Open post in X',
        removeFile: 'Remove file',
        delete: 'Delete',
      },
      viewGrid: 'Show as grid',
      viewList: 'Show as list',
      select: 'Select', // Android only
      closeSelect: 'Done', // Android only
    },
    player: {
      video: 'Video by {name}, {duration}',
      gif: 'GIF by {name}',
      photo: 'Photo by {name}',
      scrubber: '{elapsed} of {total}',
      close: 'Close',
      mute: 'Mute',
      unmute: 'Unmute',
      pip: 'Picture in picture',
      fullScreen: 'Full screen',
      more: 'More options',
      play: 'Play',
      pause: 'Pause',
      share: 'Share',
      save: { ios: 'Save to Photos', android: 'Save to Gallery' },
      openInX: 'Open in X',
      delete: 'Delete',
    },
    settings: {
      choice: '{title}, {value}',
    },
    onboarding: {
      step: 'Step {index} of 3. {text}.',
    },
    tab: {
      saveBusy: 'Save, transfer in progress',
    },
    sheet: {
      close: 'Close',
    },
  },
} as const;

export type Strings = typeof strings;

/** Strings that exist only on iOS (10.4, "iOS only"). */
export const IOS_ONLY = [
  'dock.notice.nudge',
  'library.select',
  'library.deselectAll',
  'library.done',
  'a11y.notice.dismissNudge',
] as const satisfies readonly TextKey[];

/** Strings that exist only on Android (10.4, "Android only"). */
export const ANDROID_ONLY = [
  'dock.notice.suggestionEyebrow',
  'dock.primary.backToX',
  'dock.caption.suggestion',
  'input.hint.clipboardEmpty',
  'input.hint.clipboardFailed',
  'error.permission.bodyAsk',
  'library.selectedCount',
  'settings.current',
  'transfers.pill.paused',
  'a11y.notice.notNow',
  'a11y.pill.hintResume',
  'a11y.library.select',
  'a11y.library.closeSelect',
] as const satisfies readonly TextKey[];
