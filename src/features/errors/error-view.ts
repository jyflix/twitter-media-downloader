/**
 * The error catalog of docs/DESIGN.md section 8 as one pure function. errorView(error, context) decides, for every
 * failure the user can see, where it shows (the 6.18 variant), its tone and icon, what it says, which actions it
 * offers, what retries by itself, which haptic plays and what a screen reader hears. The section 8 tables are its
 * unit-test oracle, one test per row.
 *
 * - Copy comes from src/copy for the context's platform (copyFor), so this runs in plain Node, like the engine.
 * - The engine's `message` and `detail` are never shown. `detail` is read only where section 8 classifies by it: a
 *   timeout (8.2), whether Photos can still ask (8.7), and where a short link led (8.5).
 * - When things happen (E + 60, F + 700), the countdown's ticks and the retries themselves belong to the UI. The
 *   view says which apply, and the UI re-renders it with the time left while a rate limit counts down.
 */
import { type Copy, copyFor, type Side, type TextKey } from '@/copy';
import type { haptics } from '@/core/haptics';
import type { LoadError } from '@/core/persist';
import { resolvePolicy, timings } from '@/core/timings';
import type { EngineErrorCode, ErrorPreview, MediaType, NoMediaKind, ParsedInput, UnavailableReason, XOtherKind } from '@/engine';
import { formatBytes, formatCountdown, formatInteger, formatPercent, formatWait } from '@/engine/format';
import { parseInput } from '@/engine/links';
import type { ColorToken, IconName } from '@/ui';

import { fromXText } from './from-x';

// --- What errorView returns ----------------------------------------------------------------------

/** A section 5 word. The UI plays it through @/core/haptics: `haptics[word]()`. */
export type HapticWord = keyof typeof haptics;

/**
 * Where the error shows (8.1, 6.18):
 * - `card`: A, the canvas card of a resolve error. Its primary sits in the Dock (row 23).
 * - `notice`: B, the Dock notice of a transfer on the Save screen (rows 24 and 25).
 * - `transferRow`: a transfer that isn't on screen. No notice: its Transfers row reads "Failed" with Retry (8.7).
 * - `hint`: C, the inline hint in the Dock's caption row (8.6).
 * - `toast`, `libraryRow` (line 3 of a Library row) and `player`: D, in the Library and the Player (8.9).
 * - `loadCard` and `resetCard`: the Library's and Settings' load cards (8.9).
 */
export type ErrorVariant = 'card' | 'notice' | 'transferRow' | 'hint' | 'toast' | 'libraryRow' | 'player' | 'loadCard' | 'resetCard';

/**
 * 3.1.5: `neutral` for facts about the post or the link, `warning` for conditions the user can fix, `danger` for
 * transfers that stopped part-way and saves Photos refused (Dock notices only: red never appears on a resolve error).
 */
export type ErrorTone = 'neutral' | 'warning' | 'danger';

/**
 * What an action does. The UI runs it.
 * - `tryAnotherLink`: back to `idle`, with the input cleared (8.1).
 * - `retry`: a resolve error runs the Recovery choreography (4.3). A transfer resumes from its kept bytes (Android)
 *   or starts again (iOS). A Library row downloads its file again.
 * - `openInX`: `Linking.openURL(url)`, the post. `checkUpdates` and `knownProblems`: `url` in the browser.
 * - `howToSave`: the share help (7.6).
 * - `pasteControl` (iOS): the system Paste control, or the Paste link fallback (6.1). `pasteLink` (Android): reads the
 *   clipboard on tap.
 * - `openSettings`: `Linking.openSettings()`. `allowAccess`: the system prompt for Photos (Gallery) access again.
 * - `manageStorage`: pushes Settings › Library storage. `shareInstead`: the share sheet with the file.
 * - `saveSmaller`: saves the transfer's `SpaceInfo.smaller` variant at once, deleting the bigger file's kept bytes.
 * - `retryItems`: retries only the failed items of a partial batch (8.8).
 * - `retryLoad`: `retryLoad()` of the store that couldn't load (8.9).
 * - `dismiss`: a notice's × (back to `ready`, or to `done` for a partial batch), the reset card's × (`dismissReset()`).
 * - `downloadAgain`: downloads the Player's file again.
 * - `showToast`: shows the view's `toast`.
 */
export type ErrorActionId =
  | 'tryAnotherLink'
  | 'retry'
  | 'openInX'
  | 'checkUpdates'
  | 'knownProblems'
  | 'howToSave'
  | 'pasteControl'
  | 'pasteLink'
  | 'openSettings'
  | 'allowAccess'
  | 'manageStorage'
  | 'shareInstead'
  | 'saveSmaller'
  | 'retryItems'
  | 'retryLoad'
  | 'dismiss'
  | 'downloadAgain'
  | 'showToast';

export interface ErrorAction {
  id: ErrorActionId;
  /** The visible text. */
  label: string;
  /** Set when the visible text carries something only visual: "Retry now" for "Retry now · 0:24" (12.1). */
  accessibilityLabel?: string;
  /** "Tries again by itself in 24 seconds" (8.2). It updates silently and is never announced on its own. */
  accessibilityHint?: string;
  icon?: IconName;
  /** Plays when it's pressed (section 5). */
  haptic?: HapticWord;
  /** Where `openInX`, `checkUpdates` and `knownProblems` go, when the context names the post or the repository. */
  url?: string;
}

/**
 * What retries by itself while the error shows (8.2, 8.7, 8.9). The silent retries that run before an error appears
 * belong to the core (8.11), so they never show here.
 * - `countdown`: a rate limit of 90 s or less, when its countdown ends (at most 3 in a row).
 * - `reconnect`: `afterMs` after expo-network reports a connection again.
 * - `foreground`: when the app returns to the foreground, space is measured again (the primary becomes Retry once it
 *   fits), or the save runs by itself once Photos access is on.
 */
export type AutoRetry =
  | { when: 'never' }
  | { when: 'countdown'; afterMs: number }
  | { when: 'reconnect'; afterMs: number }
  | { when: 'foreground'; check: 'space' | 'photosAccess' };

/** A rate limit's wait (8.2): the 64 pt ring drains over `totalMs`, and "Retry now · 0:24" shows `remainingMs`. */
export interface Countdown {
  totalMs: number;
  remainingMs: number;
  /** It retries by itself when it reaches 0. */
  auto: boolean;
}

/** The SmartInput while the error shows (8.1, 6.2). */
export interface InputLook {
  /** `link-2-off` when the link itself is the problem: a broken short link, another site, an X link that isn't a post. */
  icon: Extract<IconName, 'link' | 'link-2-off'>;
  color: Extract<ColorToken, 'text.tertiary' | 'text.secondary'>;
  /** The input is empty, with its placeholder: shared text without a link, or Android Paste link with nothing usable. */
  empty?: boolean;
  /** The 1.5 pt `status.warning` outline: "Paste a link to a post on X" after Find post, Go or a paste (8.6). */
  outline?: boolean;
}

export interface ErrorView {
  variant: ErrorVariant;
  tone: ErrorTone;
  /** The 3.7 icon: 28 pt in a card's disc, 20 pt in a notice, toast or row, 16 pt in a hint or a load card. */
  icon?: IconName;
  /** The title of a card, notice, Player state or load card, or the text of a toast or a row. */
  title?: string;
  body?: string;
  /** The caption under the input: row 23's ("Retrying in 24 s"), or the inline hint itself. */
  caption?: { text: string; icon?: IconName };
  /** The Dock primary, or the action of a toast or row. */
  primary?: ErrorAction;
  /** A card's one in-card tertiary button. */
  secondary?: ErrorAction;
  /** The × of a notice (the Dock's side slot) or of the reset card. */
  dismiss?: ErrorAction;
  retry: AutoRetry;
  /** Plays once, when the error first appears: at E + 60 for a card, at F for a notice (8.1). */
  haptic?: HapticWord;
  /** What `announce()` says when it appears (12.2). Cards say it at E + 200. */
  announcement?: string;
  /** The label of the card, notice or load card read as one element (12.1). */
  accessibilityLabel?: string;
  /** X's own words (8.3.6), shown under the label "FROM X". */
  fromX?: { label: string; text: string };
  /** The no-media mini preview above the title (8.5). Left out without one. */
  preview?: ErrorPreview;
  input?: InputLook;
  countdown?: Countdown;
  /** A notice's mini bar: the share of the file kept, 0 to 1. Undefined hides it. */
  kept?: number;
  /** A toast's duration in ms, before the screen-reader and Android timeout adjustments of 6.21. */
  duration?: number;
  /** The toast a tap shows: a Library row whose re-download can't succeed, a Transfers row whose recovery needs a decision. */
  toast?: ErrorView;
  /** While the Library can't be read: the subtitle and hint of the disabled Delete, Remove file and Clear controls. */
  actionsHint?: string;
}

// --- What errorView reads ------------------------------------------------------------------------

/**
 * The fields read from an EngineError, or from a transfer's JobError (src/core/downloads.ts), which keeps the same
 * names and adds `space`.
 */
export interface ErrorInfo {
  readonly code: EngineErrorCode;
  /** Never shown. Read for `'timeout'` (8.2), `'denied'` (Photos can still ask, 8.7) and "… → {where a short link led}". */
  readonly detail?: string;
  readonly status?: number;
  readonly retryAfterMs?: number;
  readonly unavailableReason?: UnavailableReason;
  readonly noMediaKind?: NoMediaKind;
  readonly xReason?: string;
  readonly preview?: ErrorPreview;
  /** `storage_full`: the space check. */
  readonly space?: SpaceInfo;
}

/** A transfer's space check (SpaceCheck in src/core/downloads.ts). */
export interface SpaceInfo {
  readonly fits: boolean;
  /** Bytes to free up. The copy never names less than 1 MB. */
  readonly shortfall: number;
  /** The largest smaller variant of the same video that fits. Without `shortSide` it has no resolution to name. */
  readonly smaller?: { readonly label: string; readonly shortSide?: number };
}

/** The failures of 8.9 that aren't engine errors. `loadFailed` reads the context: the Library's, or Settings'. */
export type AppProblem =
  | { readonly problem: 'loadFailed'; readonly loadError: LoadError }
  | { readonly problem: 'libraryReset' }
  | { readonly problem: 'unplayable' }
  | { readonly problem: 'fileRemoved' }
  | { readonly problem: 'itemMissing' }
  | { readonly problem: 'linkFailed' }
  | { readonly problem: 'shareUnavailable' };

export type ErrorInput = ErrorInfo | AppProblem;

/** How a link reached the Save screen. A share and a deep link are both `shared`: nothing was typed (8.5). */
export type LinkArrival = 'typed' | 'pasted' | 'shared';

interface ContextBase {
  /** Whose wording: "Photos" or "Gallery", the Paste control or Paste link (10.4). */
  readonly platform: Side;
  /**
   * Play no haptic: the same code came back from an automatic retry within 2 minutes, a new 429 restarted the
   * countdown, or the app was in the background when it arrived (8.1, 8.2).
   */
  readonly quiet?: boolean;
  /** `extra.repository` from the app config: Known problems and Check for updates link into it (8.2). */
  readonly repository?: string;
  /** The post's link, for Open in X. */
  readonly postUrl?: string;
}

/** Resolving a post on the Save screen: variant A, or C for text typed or pasted that isn't a post link (8.2–8.5). */
export interface ResolveContext extends ContextBase {
  readonly phase: 'resolve';
  readonly via: LinkArrival;
  /** The parsed link that was resolved. */
  readonly input?: ParsedInput;
  /**
   * It failed while following a short link, before any post was requested: a broken short link (8.2). Default: what
   * the embed client's detail says ("short link … (HTTP 404)", "more than 3 redirects from …").
   */
  readonly shortLink?: boolean;
  /** Where a short link led, when it led away from a post. Default: where the error's detail says it led. */
  readonly target?: ParsedInput;
  /** Rate limits: automatic retries in a row that hit the limit again. From 3, retrying is manual (8.2). */
  readonly autoRetries?: number;
  /** Rate limits: what's left of the wait, in ms. Default: all of it. */
  readonly remainingMs?: number;
}

/** The input's caption while typing, after Find post or Go, or after Android's Paste link (8.6, 10.2). */
export interface InputContext extends ContextBase {
  readonly phase: 'input';
  readonly input: ParsedInput;
  /** Find post, Go, or a paste (which counts as submitting) happened. */
  readonly submitted?: boolean;
  /** Android Paste link: what it read held nothing usable (`read`), or the read threw (`unreadable`). */
  readonly clipboard?: 'read' | 'unreadable';
}

interface TransferBase extends ContextBase {
  /** Bytes that arrived before the stop (the batch's, for a batch). 0: it failed before the first byte. */
  readonly received?: number;
  /** How far it got, 0 to 1: the job's share, or the whole batch's ("Download stopped at 18%"). */
  readonly progress?: number;
  /** The share of the file kept for Retry (`keptShare()`), for the mini bar. */
  readonly kept?: number;
  /** `storage_full`: the space check. Default: the error's own. For a batch, `batchSpace()`. */
  readonly space?: SpaceInfo;
  /** `storage_full`: bytes the Library's files take. Manage storage is offered from 50 MB. */
  readonly libraryBytes?: number;
  /** `permission_denied`: the system can still ask (Android 10 and older). Default: the error's detail is `'denied'`. */
  readonly canAskAgain?: boolean;
  /** The transfer's post is on the Save screen. Default true. Off screen there's no notice (8.1, 8.7). */
  readonly onScreen?: boolean;
}

/** One item downloading or saving (8.7). */
export interface TransferContext extends TransferBase {
  readonly phase: 'transfer';
  readonly media: MediaType;
}

/** A batch that ended with failures: partial (8.8), or the 8.7 notice with its batch copy. */
export interface BatchContext extends TransferBase {
  readonly phase: 'batch';
  readonly saved: number;
  readonly failed: number;
  /** Every item but the cancelled ones. */
  readonly total: number;
  /** `save` when any failure happened while saving (`batchOutcome().failedWhile`). Default `download`. */
  readonly failedWhile?: 'download' | 'save';
}

/** Library actions (8.9): Save to Photos Again on one item (the default) or on several, or downloading a removed file again. */
export interface LibraryContext extends ContextBase {
  readonly phase: 'library';
  readonly action?: 'saveAgain' | 'bulkSave' | 'redownload';
  /** `bulkSave`: items saved, of how many. */
  readonly saved?: number;
  readonly total?: number;
}

/** Settings, the Player and the app at large show only the problems of 8.9. */
export interface SettingsContext extends ContextBase {
  readonly phase: 'settings';
}

export interface PlayerContext extends ContextBase {
  readonly phase: 'player';
}

export interface AppContext extends ContextBase {
  readonly phase: 'app';
}

export type ErrorContext =
  ResolveContext | InputContext | TransferContext | BatchContext | LibraryContext | SettingsContext | PlayerContext | AppContext;

// --- Tables --------------------------------------------------------------------------------------

type Row = { readonly icon: IconName; readonly title: TextKey; readonly body: TextKey };

/** 8.4. */
const UNAVAILABLE = {
  protected: { icon: 'lock-keyhole', title: 'error.unavailable.protected.title', body: 'error.unavailable.protected.body' },
  suspended: { icon: 'ban', title: 'error.unavailable.suspended.title', body: 'error.unavailable.suspended.body' },
  age_restricted: { icon: 'eye-off', title: 'error.unavailable.ageRestricted.title', body: 'error.unavailable.ageRestricted.body' },
  sensitive: { icon: 'eye-off', title: 'error.unavailable.sensitive.title', body: 'error.unavailable.sensitive.body' },
  withheld: { icon: 'globe-lock', title: 'error.unavailable.withheld.title', body: 'error.unavailable.withheld.body' },
  violated_rules: { icon: 'gavel', title: 'error.unavailable.violatedRules.title', body: 'error.unavailable.violatedRules.body' },
  deleted: { icon: 'search-x', title: 'error.unavailable.deleted.title', body: 'error.unavailable.deleted.body' },
  media_removed: { icon: 'image-off', title: 'error.unavailable.mediaRemoved.title', body: 'error.unavailable.mediaRemoved.body' },
  other: { icon: 'circle-slash', title: 'error.unavailable.other.title', body: 'error.unavailable.other.body' },
} as const satisfies Record<UnavailableReason, Row>;

/** 8.5, `no_media`. */
const NO_MEDIA = {
  text_only: { icon: 'text', title: 'error.noMedia.title', body: 'error.noMedia.textOnly' },
  link_card: { icon: 'newspaper', title: 'error.noMedia.title', body: 'error.noMedia.linkCard' },
  poll: { icon: 'vote', title: 'error.noMedia.title', body: 'error.noMedia.poll' },
  broadcast: { icon: 'radio', title: 'error.cantSave.broadcast', body: 'error.noMedia.broadcast' },
  space: { icon: 'audio-lines', title: 'error.cantSave.space', body: 'error.noMedia.space' },
  stream_only: { icon: 'cast', title: 'error.noMedia.streamOnlyTitle', body: 'error.noMedia.streamOnly' },
} as const satisfies Record<NoMediaKind, Row>;

/** X pages with nothing a post could hold: their own card title and hint (8.5, 10.2). */
const CANT_SAVE = {
  space: { icon: 'audio-lines', title: 'error.cantSave.space' },
  broadcast: { icon: 'radio', title: 'error.cantSave.broadcast' },
  article: { icon: 'newspaper', title: 'error.cantSave.article' },
} as const satisfies Partial<Record<XOtherKind, { icon: IconName; title: TextKey }>>;

type CantSaveKind = keyof typeof CANT_SAVE;

/** `{thing}` for every other X page (10.2). */
const THINGS = {
  profile: 'input.thing.profile',
  list: 'input.thing.list',
  community: 'input.thing.community',
  search: 'input.thing.search',
  hashtag: 'input.thing.hashtag',
  messages: 'input.thing.messages',
  home: 'input.thing.home',
  other: 'input.thing.other',
} as const satisfies Record<Exclude<XOtherKind, CantSaveKind>, TextKey>;

const STORAGE_BODY = {
  video: 'error.storage.body.video',
  gif: 'error.storage.body.gif',
  photo: 'error.storage.body.photo',
} as const satisfies Record<MediaType, TextKey>;

const SAVE_FAILED_BODY = {
  video: 'error.saveFailed.body.video',
  gif: 'error.saveFailed.body.gif',
  photo: 'error.saveFailed.body.photo',
  batch: 'error.saveFailed.body.batch',
} as const satisfies Record<MediaType | 'batch', TextKey>;

/**
 * The repository pages X Video links to (8.2): its latest release and its public issue list, which anyone can read
 * without an account of any kind. Never `/issues/new`, which sends a signed-out visitor to GitHub's sign-in page.
 */
const REPOSITORY_PAGES = { checkUpdates: '/releases/latest', knownProblems: '/issues' } as const;

const NEVER: AutoRetry = { when: 'never' };
const RECONNECT: AutoRetry = { when: 'reconnect', afterMs: timings.reconnectDelay };
const LINK: InputLook = { icon: 'link', color: 'text.tertiary' };
const LINK_OFF: InputLook = { icon: 'link-2-off', color: 'text.secondary' };
/** Manage storage is offered when the Library's files take this much (50 MB, in the decimal units the app shows). */
const MANAGE_STORAGE_FROM = 50_000_000;
/** The smallest shortfall a storage body names: "about 1 MB" (8.7). */
const MIN_SHORTFALL = 1_000_000;
/** 6.21: toasts with an action, and without one. */
const TOAST_ACTION_MS = 5000;
const TOAST_MS = 2500;
/** No space and no Photos access stop the whole batch, so they never show as partial (8.8). */
const STOPS_BATCH: ReadonlySet<EngineErrorCode> = new Set(['storage_full', 'permission_denied']);
/** Re-downloads that fail for a reason that won't change (8.9). */
const GONE: ReadonlySet<EngineErrorCode> = new Set(['not_found', 'unavailable', 'no_media']);
/** The details src/engine/syndication.ts gives a `not_found` from following a short link. */
const SHORT_LINK_DETAIL = /^short link |redirects from /;

// --- errorView -----------------------------------------------------------------------------------

/** Known problems' and Check for updates' page of `repository` (8.2). */
export function repositoryUrl(repository: string, page: keyof typeof REPOSITORY_PAGES): string {
  return `${repository.replace(/\/+$/, '')}${REPOSITORY_PAGES[page]}`;
}

/**
 * What the UI shows for `error` in `context`. Null when nothing shows: `cancelled` (8.10), and engine errors in
 * Settings, the Player or the app at large, which show only the problems of 8.9.
 */
export function errorView(error: ErrorInput, context: ErrorContext): ErrorView | null {
  if ('problem' in error) return problemView(error, context);
  if (error.code === 'cancelled') return null;
  switch (context.phase) {
    case 'resolve':
      return resolveView(error, context);
    case 'input':
      return hintView(error, context);
    case 'transfer':
    case 'batch':
      return transferView(error, context);
    case 'library':
      return libraryView(error, context);
    default:
      return null;
  }
}

// --- Shared pieces -------------------------------------------------------------------------------

type T = Copy['t'];

/** A view's fields before the defaults of its variant. */
type Parts = Omit<ErrorView, 'variant' | 'retry'> & { retry?: AutoRetry };

/** "{title}. {body}" (a11y.error.card), or whichever of the two there is. */
function spoken(t: T, title: string | undefined, body: string | undefined): string | undefined {
  return title && body ? t('a11y.error.card', { title, body }) : (title ?? body);
}

function card(c: ContextBase, parts: Parts): ErrorView {
  const said = spoken(copyFor(c.platform).t, parts.title, parts.body);
  return {
    variant: 'card',
    retry: NEVER,
    announcement: said,
    accessibilityLabel: said,
    ...parts,
    haptic: c.quiet ? undefined : parts.haptic,
  };
}

function notice(c: TransferBase, parts: Parts): ErrorView {
  const { t } = copyFor(c.platform);
  const said = spoken(t, parts.title, parts.body);
  return {
    variant: 'notice',
    retry: NEVER,
    dismiss: { id: 'dismiss', label: t('a11y.dock.dismiss'), icon: 'x', haptic: 'tap' },
    announcement: said,
    accessibilityLabel: said,
    ...parts,
    haptic: c.quiet ? undefined : parts.haptic,
  };
}

/** Variant C: no tone color and no haptic. The caption is announced when it changes (8.6). */
function hint(text: string, icon: IconName | undefined, input: InputLook): ErrorView {
  return { variant: 'hint', tone: 'neutral', caption: { text, icon }, input, retry: NEVER, announcement: text };
}

/** Error toasts have no Undo, so they announce their text (6.21). Any toast action plays `tap` (section 5). */
function toast(c: ContextBase, icon: IconName | undefined, text: string, action?: ErrorAction, haptic?: HapticWord): ErrorView {
  return {
    variant: 'toast',
    tone: 'neutral',
    icon,
    title: text,
    primary: action && { ...action, haptic: 'tap' },
    retry: NEVER,
    haptic: c.quiet ? undefined : haptic,
    announcement: text,
    duration: action ? TOAST_ACTION_MS : TOAST_MS,
  };
}

function tryAnotherLink(t: T): ErrorAction {
  // Returning to idle plays nothing (8.1).
  return { id: 'tryAnotherLink', label: t('error.action.tryAnotherLink') };
}

/** Retry on a resolve error plays `tap`; on a transfer, `start` (8.1, section 5). */
function retryAction(t: T, haptic: HapticWord, label: string = t('error.action.retry')): ErrorAction {
  return { id: 'retry', label, icon: 'rotate-ccw', haptic };
}

function openInX(t: T, c: ContextBase & { readonly input?: ParsedInput }): ErrorAction {
  const url = c.postUrl ?? (c.input?.kind === 'post' ? c.input.url : undefined);
  return { id: 'openInX', label: t('error.action.openInX'), icon: 'arrow-up-right', url };
}

function repositoryAction(c: ContextBase, id: keyof typeof REPOSITORY_PAGES, label: string): ErrorAction {
  return { id, label, url: c.repository === undefined ? undefined : repositoryUrl(c.repository, id) };
}

/**
 * Where a short link led, from the "… → {url}" that src/core/posts.ts writes (src/engine/syndication.ts may add
 * " (HTTP {status})" after the URL).
 */
function destinationOf(detail: string | undefined): ParsedInput | undefined {
  const arrow = detail?.lastIndexOf(' → ') ?? -1;
  if (detail === undefined || arrow === -1) return undefined;
  const [url = ''] = detail
    .slice(arrow + 3)
    .trim()
    .split(/\s/);
  return parseInput(url);
}

function isCantSave(what: XOtherKind): what is CantSaveKind {
  return what in CANT_SAVE;
}

// --- Resolve errors (8.2, 8.4, 8.5) --------------------------------------------------------------

function resolveView(error: ErrorInfo, c: ResolveContext): ErrorView {
  const { t } = copyFor(c.platform);
  switch (error.code) {
    case 'not_found':
      return (c.shortLink ?? SHORT_LINK_DETAIL.test(error.detail ?? ''))
        ? card(c, {
            tone: 'neutral',
            icon: 'link-2-off',
            title: t('error.brokenLink.title'),
            body: t('error.brokenLink.body'),
            primary: tryAnotherLink(t),
            input: LINK_OFF,
          })
        : card(c, {
            tone: 'neutral',
            icon: 'search-x',
            title: t('error.notFound.title'),
            body: t('error.notFound.body'),
            primary: tryAnotherLink(t),
            input: LINK,
          });
    case 'rate_limited':
      return rateLimitView(error, c);
    case 'offline':
      return card(c, {
        tone: 'warning',
        icon: 'wifi-off',
        title: t('error.offline.title'),
        body: t('error.offline.body'),
        caption: { text: t('progress.waitingConnection') },
        // Retry checks checkOffline() first: still offline, it sends nothing and plays only this tap (8.2).
        primary: retryAction(t, 'tap'),
        retry: RECONNECT,
        haptic: 'warning',
        input: LINK,
      });
    case 'network':
      return card(c, {
        tone: 'warning',
        icon: 'cloud-off',
        title: t('error.network.title'),
        body: t(networkBody(error)),
        primary: retryAction(t, 'tap'),
        retry: RECONNECT,
        haptic: 'error',
        input: LINK,
      });
    case 'x_changed':
      return card(c, {
        tone: 'warning',
        icon: 'wrench',
        title: t('error.xChanged.title'),
        body: t('error.xChanged.body'),
        primary: repositoryAction(c, 'checkUpdates', t('error.action.checkUpdates')),
        secondary: repositoryAction(c, 'knownProblems', t('error.action.knownProblems')),
        haptic: 'error',
        input: LINK,
      });
    case 'unavailable':
      return unavailableView(error, c);
    case 'no_media':
      return noMediaView(error, c);
    case 'invalid_link':
    case 'not_x_link':
    case 'unsupported_x_link':
      return linkView(error, c);
    default:
      // `unknown`, and the transfer codes a resolve can't produce.
      return card(c, {
        tone: 'warning',
        icon: 'circle-help',
        title: t('error.unknown.title'),
        body: t('error.unknown.body'),
        primary: retryAction(t, 'tap', t('error.action.tryAgain')),
        secondary: repositoryAction(c, 'knownProblems', t('error.action.knownProblems')),
        haptic: 'error',
        input: LINK,
      });
  }
}

function networkBody(error: ErrorInfo) {
  if (error.detail === 'timeout') return 'error.network.bodyTimeout' as const;
  if (error.status !== undefined && error.status >= 500) return 'error.network.bodyServer' as const;
  return 'error.network.body' as const;
}

function rateLimitView(error: ErrorInfo, c: ResolveContext): ErrorView {
  const { t } = copyFor(c.platform);
  const totalMs = Math.max(resolvePolicy.rateLimitMinWait, error.retryAfterMs ?? resolvePolicy.rateLimitWait);
  const remainingMs = Math.min(totalMs, Math.max(0, c.remainingMs ?? totalMs));
  // Waits up to 90 s retry by themselves, 3 times in a row at most. Longer waits, and the 4th, are the user's call.
  const auto = totalMs <= resolvePolicy.rateLimitAutoWait && (c.autoRetries ?? 0) < resolvePolicy.rateLimitAutoRetries;
  let caption: string | undefined;
  if (auto) caption = t('error.rateLimited.caption', { wait: formatWait(remainingMs) });
  else if (remainingMs > 0) {
    // A wait over 90 s counts whole minutes, rounded up, to the end: the caption changes once a minute (8.2).
    const minutes = totalMs > resolvePolicy.rateLimitAutoWait;
    caption = t('error.rateLimited.captionLong', { wait: formatWait(remainingMs, { minutes }) });
  }
  const primary: ErrorAction =
    auto || remainingMs > 0
      ? {
          ...retryAction(t, 'tap', t('error.rateLimited.retryNow', { countdown: formatCountdown(remainingMs) })),
          accessibilityLabel: t('error.rateLimited.retryNowPlain'),
          accessibilityHint: auto ? t('a11y.dock.retryIn', { seconds: String(Math.ceil(remainingMs / 1000)) }) : undefined,
        }
      : retryAction(t, 'tap');
  return card(c, {
    tone: 'warning',
    icon: 'hourglass',
    title: t('error.rateLimited.title'),
    body: t(auto ? 'error.rateLimited.body' : 'error.rateLimited.bodyLong'),
    caption: caption === undefined ? undefined : { text: caption },
    primary,
    retry: auto ? { when: 'countdown', afterMs: remainingMs } : NEVER,
    haptic: 'warning',
    countdown: { totalMs, remainingMs, auto },
    input: LINK,
  });
}

function unavailableView(error: ErrorInfo, c: ResolveContext): ErrorView {
  const { t } = copyFor(c.platform);
  const reason = error.unavailableReason ?? 'other';
  const row = UNAVAILABLE[reason];
  const title = t(row.title);
  const body = t(row.body);
  const quote = fromXText(error, { title, body });
  return card(c, {
    tone: 'neutral',
    icon: row.icon,
    title,
    body,
    primary: tryAnotherLink(t),
    // A deleted post leaves nothing to open.
    secondary: reason === 'deleted' ? undefined : openInX(t, c),
    fromX: quote === undefined ? undefined : { label: t('error.fromX.label'), text: quote },
    input: LINK,
  });
}

function noMediaView(error: ErrorInfo, c: ResolveContext): ErrorView {
  const { t } = copyFor(c.platform);
  const row = NO_MEDIA[error.noMediaKind ?? 'text_only'];
  return card(c, {
    tone: 'neutral',
    icon: row.icon,
    title: t(row.title),
    body: t(row.body),
    primary: tryAnotherLink(t),
    secondary: openInX(t, c),
    preview: error.preview,
    input: LINK,
  });
}

/** `invalid_link`, `not_x_link` and `unsupported_x_link` (8.5, 8.6). */
function linkView(error: ErrorInfo, c: ResolveContext): ErrorView {
  // A card only when nothing was typed: a share, a deep link, or a short link that led elsewhere while resolving.
  // Text typed or pasted into the input gets an inline hint instead, and a resolve counts as submitting it.
  const viaShortLink = c.input?.kind === 'short_link' && error.code !== 'invalid_link';
  if (c.via !== 'shared' && !viaShortLink) {
    return hintView(error, { ...c, phase: 'input', input: c.input ?? { kind: 'invalid' }, submitted: true });
  }
  const { t } = copyFor(c.platform);
  if (error.code === 'invalid_link') {
    const paste: ErrorAction =
      c.platform === 'ios'
        ? { id: 'pasteControl', label: t('dock.primary.pasteLink') }
        : { id: 'pasteLink', label: t('dock.primary.pasteLink'), icon: 'clipboard-paste' };
    return card(c, {
      tone: 'neutral',
      icon: 'link-2-off',
      title: t('error.noLink.title'),
      body: t('error.noLink.body'),
      primary: paste,
      secondary: { id: 'howToSave', label: t('error.action.howToSave') },
      input: { ...LINK, empty: true },
    });
  }
  const places = [c.target, c.input, destinationOf(error.detail)];
  if (error.code === 'not_x_link') {
    const site = places.find((place) => place?.kind === 'other_site' && place.site !== undefined);
    return card(c, {
      tone: 'neutral',
      icon: 'link-2-off',
      title: t('error.otherSite.title'),
      body:
        site?.kind === 'other_site' && site.site !== undefined
          ? t('error.otherSite.body', { site: site.site })
          : t('error.otherSite.bodyUnknown'),
      primary: tryAnotherLink(t),
      input: LINK_OFF,
    });
  }
  const page = places.find((place) => place?.kind === 'x_other');
  const what = page?.kind === 'x_other' ? page.what : whatOf(error.noMediaKind);
  if (isCantSave(what)) {
    return card(c, {
      tone: 'neutral',
      icon: CANT_SAVE[what].icon,
      title: t(CANT_SAVE[what].title),
      body: t('error.cantSave.body'),
      primary: tryAnotherLink(t),
      input: LINK_OFF,
    });
  }
  return card(c, {
    tone: 'neutral',
    icon: 'link-2-off',
    title: t('error.notPost.title'),
    body: t('error.notPost.body', { thing: t(THINGS[what]) }),
    primary: tryAnotherLink(t),
    input: LINK_OFF,
  });
}

/** The engine may name a Space or a broadcast as the kind of an `unsupported_x_link`. */
function whatOf(kind: NoMediaKind | undefined): XOtherKind {
  return kind === 'space' || kind === 'broadcast' ? kind : 'other';
}

// --- Inline hints (8.6, 10.2) --------------------------------------------------------------------

function hintView(error: ErrorInfo, c: InputContext): ErrorView {
  const { t } = copyFor(c.platform);
  // Android Paste link with nothing usable stays in idle: the input stays empty, with its idle icon.
  const fromClipboard = c.clipboard !== undefined;
  const look = (linkOff: boolean): InputLook => (fromClipboard ? { ...LINK, empty: true } : linkOff ? LINK_OFF : LINK);
  if (c.clipboard === 'unreadable') return hint(t('input.hint.clipboardFailed'), 'info', look(false));
  const { input } = c;
  // The input decides; the code speaks only for an input that doesn't say what it is.
  if (input.kind === 'x_other' || (input.kind !== 'other_site' && error.code === 'unsupported_x_link')) {
    const what = input.kind === 'x_other' ? input.what : whatOf(error.noMediaKind);
    const text = isCantSave(what) ? t(CANT_SAVE[what].title) : t('input.hint.notPost', { thing: t(THINGS[what]) });
    return hint(text, 'info', look(true));
  }
  if (input.kind === 'other_site' || error.code === 'not_x_link') {
    const site = input.kind === 'other_site' ? input.site : undefined;
    return hint(site === undefined ? t('input.hint.otherSiteUnknown') : t('input.hint.otherSite', { site }), 'info', look(true));
  }
  if (c.clipboard === 'read') return hint(t('input.hint.clipboardEmpty'), 'info', look(false));
  if (c.submitted) return hint(t('input.hint.invalid'), 'info', { ...LINK, outline: true });
  // Text that isn't a link gets no hint until it is submitted: the idle caption stays.
  return hint(t('dock.caption.idle'), undefined, LINK);
}

// --- Transfer errors (8.7) and partial batches (8.8) ---------------------------------------------

function transferView(error: ErrorInfo, c: TransferContext | BatchContext): ErrorView {
  const partial = c.phase === 'batch' && c.saved > 0 && c.failed > 0 && !STOPS_BATCH.has(error.code);
  const view = partial ? partialView(c) : transferNotice(error, c);
  return c.onScreen === false ? offScreen(error, view, c) : view;
}

function partialView(c: BatchContext): ErrorView {
  const { t, tp } = copyFor(c.platform);
  const counts = { saved: formatInteger(c.saved), total: formatInteger(c.total), failed: formatInteger(c.failed) };
  const whileSaving = c.failedWhile === 'save';
  const said = t(whileSaving ? 'a11y.partial.save' : 'a11y.partial.download', counts);
  return notice(c, {
    tone: 'warning',
    icon: 'circle-alert',
    title: t(whileSaving ? 'error.partial.save' : 'error.partial.download', counts),
    primary: { id: 'retryItems', label: tp('error.action.retryItems', c.failed), icon: 'rotate-ccw', haptic: 'start' },
    haptic: 'warning',
    announcement: said,
    accessibilityLabel: said,
  });
}

function transferNotice(error: ErrorInfo, c: TransferContext | BatchContext): ErrorView {
  const { t } = copyFor(c.platform);
  const retry = retryAction(t, 'start');
  switch (error.code) {
    case 'download_failed':
      if ((c.received ?? 0) > 0 || (c.progress ?? 0) > 0) {
        return notice(c, {
          tone: 'danger',
          icon: 'circle-alert',
          title: t('error.downloadStopped.title', { percent: formatPercent(c.progress ?? 0) }),
          body: t('error.downloadStopped.body'),
          primary: retry,
          // iOS keeps nothing from a download that ends in an error, so its Retry starts again from 0.
          kept: c.platform === 'android' && c.kept ? c.kept : undefined,
          haptic: 'error',
        });
      }
      return notice(c, {
        tone: 'danger',
        icon: 'circle-alert',
        title: t('error.downloadNotStarted.title'),
        body: t(error.status === undefined ? 'error.downloadStopped.body' : 'error.downloadNotStarted.bodyRefused'),
        primary: retry,
        haptic: 'error',
      });
    case 'storage_full':
      return storageNotice(error, c);
    case 'permission_denied': {
      // Only Android 10 and older can ask again; iOS asks once.
      const canAsk = c.platform === 'android' && (c.canAskAgain ?? error.detail === 'denied');
      return notice(c, {
        tone: 'warning',
        icon: 'lock',
        title: t('error.permission.title'),
        body: t(canAsk ? 'error.permission.bodyAsk' : 'error.permission.bodyBlocked'),
        primary: canAsk
          ? { id: 'allowAccess', label: t('error.action.allowAccess') }
          : { id: 'openSettings', label: t('error.action.openSettings') },
        kept: 1,
        retry: canAsk ? NEVER : { when: 'foreground', check: 'photosAccess' },
        haptic: 'warning',
      });
    }
    case 'save_failed':
      return notice(c, {
        tone: 'danger',
        icon: 'triangle-alert',
        title: t('error.saveFailed.title'),
        body: t(SAVE_FAILED_BODY[c.phase === 'batch' ? 'batch' : c.media]),
        // A batch where nothing saved shows this notice with Retry (8.8): the share sheet takes one file.
        primary: c.phase === 'batch' ? retry : { id: 'shareInstead', label: t('error.action.shareInstead') },
        kept: 1,
        haptic: 'error',
      });
    default:
      // `unknown`: anything else src/core/downloads.ts catches. Only a complete file shows the bar.
      return notice(c, {
        tone: 'danger',
        icon: 'circle-help',
        title: t('error.transferUnknown.title'),
        body: t('error.transferUnknown.body'),
        primary: retry,
        kept: c.kept === 1 ? 1 : undefined,
        haptic: 'error',
      });
  }
}

function storageNotice(error: ErrorInfo, c: TransferContext | BatchContext): ErrorView {
  const { t } = copyFor(c.platform);
  const space = c.space ?? error.space;
  // Without a space check there's no size to name, and a guess would mislead: the notice keeps its title.
  const size = space === undefined ? undefined : formatBytes(Math.max(MIN_SHORTFALL, space.shortfall));
  let body: string | undefined;
  if (size !== undefined && c.phase === 'batch') {
    body =
      c.saved > 0
        ? t('error.storage.body.batchSome', { saved: formatInteger(c.saved), total: formatInteger(c.total), size })
        : t('error.storage.body.batch', { size });
  } else if (size !== undefined && c.phase === 'transfer') {
    body = t(STORAGE_BODY[c.media], { size });
  }
  return notice(c, {
    tone: 'warning',
    icon: 'hard-drive',
    title: t('error.storage.title'),
    body,
    primary: storagePrimary(t, c, space),
    kept: c.kept ? c.kept : undefined,
    retry: { when: 'foreground', check: 'space' },
    haptic: 'warning',
  });
}

function storagePrimary(t: T, c: TransferContext | BatchContext, space: SpaceInfo | undefined): ErrorAction {
  const retry = retryAction(t, 'start');
  // Measured again in the foreground and enough now.
  if (space?.fits) return retry;
  const smaller = c.phase === 'transfer' && c.media === 'video' ? space?.smaller : undefined;
  if (smaller) {
    const label = smaller.shortSide === undefined ? t('error.action.saveSmaller') : t('error.action.saveIn', { label: smaller.label });
    return { id: 'saveSmaller', label, haptic: 'start' };
  }
  return (c.libraryBytes ?? 0) >= MANAGE_STORAGE_FROM ? { id: 'manageStorage', label: t('error.action.manageStorage') } : retry;
}

/**
 * A transfer that isn't on the Save screen: no notice, haptic or announcement (the TransferPill speaks for it). Its
 * Transfers row reads "Failed" with Retry, which runs the Dock primary's recovery. A recovery that needs a decision
 * (Settings, storage) shows the matching 8.9 toast instead.
 */
function offScreen(error: ErrorInfo, view: ErrorView, c: TransferBase): ErrorView {
  const { t } = copyFor(c.platform);
  let decision: ErrorView | undefined;
  if (view.primary?.id === 'openSettings') {
    decision = toast(c, 'lock', t('toast.allowAccess'), { id: 'openSettings', label: t('error.action.openSettings') }, 'warning');
  } else if (error.code === 'storage_full' && view.primary?.id !== 'retry') {
    decision = toast(c, 'hard-drive', t('toast.noSpace'), { id: 'manageStorage', label: t('error.action.manageStorage') }, 'warning');
  }
  const label = t('transfers.action.retry');
  return {
    variant: 'transferRow',
    tone: 'danger',
    icon: 'circle-alert',
    title: t('transfers.status.failed'),
    primary: view.primary && (decision ? { id: 'showToast', label } : { ...view.primary, label }),
    retry: view.retry,
    toast: decision,
  };
}

// --- Library errors (8.9) ------------------------------------------------------------------------

function libraryView(error: ErrorInfo, c: LibraryContext): ErrorView {
  const { t } = copyFor(c.platform);
  if (c.action === 'redownload') return redownloadView(error, c);
  if (error.code === 'storage_full') {
    return toast(c, 'hard-drive', t('toast.noSpace'), { id: 'manageStorage', label: t('error.action.manageStorage') }, 'warning');
  }
  if (error.code === 'permission_denied') {
    return toast(c, 'lock', t('toast.allowAccess'), { id: 'openSettings', label: t('error.action.openSettings') }, 'warning');
  }
  if (c.action === 'bulkSave' && (c.saved ?? 0) > 0) {
    const counts = { saved: formatInteger(c.saved ?? 0), total: formatInteger(c.total ?? 0) };
    return toast(c, 'triangle-alert', t('toast.savedSomeToPhotos', counts), undefined, 'warning');
  }
  // Photos refused the file. The saver reports anything else it can't place the same way. The share sheet takes one
  // file, so a bulk save that saved none of several has nothing to offer.
  const several = c.action === 'bulkSave' && (c.total ?? 0) > 1;
  const share: ErrorAction | undefined = several ? undefined : { id: 'shareInstead', label: t('error.action.shareInstead') };
  return toast(c, 'triangle-alert', t('toast.saveFailed'), share, 'error');
}

function redownloadView(error: ErrorInfo, c: LibraryContext): ErrorView {
  const { t } = copyFor(c.platform);
  if (error.code === 'storage_full') {
    return toast(c, 'hard-drive', t('toast.noSpace'), { id: 'manageStorage', label: t('error.action.manageStorage') }, 'warning');
  }
  if (error.code === 'offline') return { variant: 'libraryRow', tone: 'neutral', title: t('library.row.waiting'), retry: RECONNECT };
  const text = t('library.row.failed');
  if (GONE.has(error.code)) {
    // A retry can't help: the tap says why, with the error's title from 8.2, 8.4 or 8.5.
    const why = resolveView(error, { phase: 'resolve', platform: c.platform, via: 'shared', postUrl: c.postUrl }).title ?? text;
    return {
      variant: 'libraryRow',
      tone: 'neutral',
      icon: 'circle-alert',
      title: text,
      primary: { id: 'showToast', label: text },
      retry: NEVER,
      toast: toast(c, 'circle-alert', why, openInX(t, c)),
    };
  }
  return {
    variant: 'libraryRow',
    tone: 'neutral',
    icon: 'circle-alert',
    title: text,
    primary: { id: 'retry', label: text },
    retry: NEVER,
    haptic: c.quiet ? undefined : 'error',
  };
}

// --- App-level problems (8.9) --------------------------------------------------------------------

function problemView(problem: AppProblem, c: ErrorContext): ErrorView {
  const { t } = copyFor(c.platform);
  switch (problem.problem) {
    case 'loadFailed':
      return c.phase === 'settings' ? settingsLoadView(t, c, problem.loadError) : libraryLoadView(t, c, problem.loadError);
    case 'libraryReset': {
      const body = t('error.library.reset');
      return {
        variant: 'resetCard',
        tone: 'neutral',
        icon: 'info',
        body,
        dismiss: { id: 'dismiss', label: t('a11y.notice.dismiss') },
        retry: NEVER,
        accessibilityLabel: body,
      };
    }
    case 'unplayable':
      return playerState(t, 'circle-alert', t('player.cantPlay.title'), t('player.cantPlay.body'));
    case 'fileRemoved':
      return playerState(t, 'cloud-download', t('player.removed.title'), t('player.removed.body'));
    case 'itemMissing':
      return toast(c, undefined, t('toast.itemMissing'));
    case 'linkFailed':
      return toast(c, undefined, t('toast.linkFailed'));
    case 'shareUnavailable':
      return toast(c, undefined, t('toast.shareUnavailable'));
  }
}

function playerState(t: T, icon: IconName, title: string, body: string): ErrorView {
  return {
    variant: 'player',
    tone: 'neutral',
    icon,
    title,
    body,
    primary: { id: 'downloadAgain', label: t('player.downloadAgain'), icon: 'cloud-download' },
    retry: NEVER,
  };
}

function loadCard(t: T, parts: Omit<Parts, 'tone'>): ErrorView {
  return { variant: 'loadCard', tone: 'neutral', retry: NEVER, accessibilityLabel: spoken(t, parts.title, parts.body), ...parts };
}

function libraryLoadView(t: T, c: ContextBase, loadError: LoadError): ErrorView {
  // Every action that deletes waits until the Library opens: they're disabled, with this as subtitle and hint.
  const actionsHint = t('error.library.actionsUnavailable');
  if (loadError === 'newer') {
    // No Try again: a retry can't succeed before an update.
    return loadCard(t, {
      icon: 'circle-alert',
      title: t('error.library.newerTitle'),
      body: t('error.library.newerBody'),
      primary: repositoryAction(c, 'checkUpdates', t('error.action.checkUpdates')),
      actionsHint,
    });
  }
  return loadCard(t, {
    icon: 'circle-alert',
    title: t('error.library.loadTitle'),
    body: t('error.library.loadBody'),
    primary: { id: 'retryLoad', label: t('error.action.tryAgain') },
    actionsHint,
  });
}

function settingsLoadView(t: T, c: ContextBase, loadError: LoadError): ErrorView {
  if (loadError === 'newer') {
    return loadCard(t, {
      icon: 'info',
      title: t('error.settings.newerTitle'),
      body: t('error.settings.newerBody'),
      primary: repositoryAction(c, 'checkUpdates', t('error.action.checkUpdates')),
    });
  }
  return loadCard(t, {
    icon: 'info',
    title: t('error.settings.loadTitle'),
    body: t('error.settings.loadBody'),
    primary: { id: 'retryLoad', label: t('error.action.tryAgain') },
  });
}
