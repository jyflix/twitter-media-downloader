/**
 * What the app shows for every failure, as one pure function: `errorView(error, context)` gives the place, the words, the
 * icon, the buttons, the haptic and what a screen reader hears. The tables in docs/DESIGN.md section 8 say what it must
 * give, and the tests check them row by row, so change both together.
 *
 * - An error's `message` and `detail` are never shown. `detail` is read only to tell cases apart: a timeout, whether the
 *   system can still ask for Photos access, and where a short link led.
 * - The view says what applies. When it appears, a countdown's ticks and the retries themselves are up to the UI, which
 *   asks for a new view as the time left changes.
 */
import { type Copy, copyFor, type Side, type TextKey } from '@/copy';
import type { haptics } from '@/core/haptics';
import { resolvePolicy, timings } from '@/core/timings';
import type { EngineErrorCode, ErrorPreview, MediaType, NoMediaKind, ParsedInput, UnavailableReason, XOtherKind } from '@/engine';
import { formatBytes, formatCountdown, formatInteger, formatPercent, formatWait } from '@/engine/format';
import { parseInput } from '@/engine/links';
import type { IconName } from '@/ui';

import { fromXText } from './from-x';

// --- What errorView returns ----------------------------------------------------------------------

/** The name of a haptic: the UI plays `haptics[word]()`. */
export type HapticWord = keyof typeof haptics;

/**
 * Where the error shows (8.1). The Dock is the panel with the link input and the main button.
 * - `card`: a card on the Save screen, when a post couldn't be found or read. Its primary button is the Dock's.
 * - `notice`: a line in the Dock, for a save that failed.
 * - `transferRow`: a row of the downloads list, which reads "Failed" with Retry.
 * - `hint`: the caption under the input, for text that isn't a link to a post.
 * - `toast`: what a row's Retry shows when only the user can fix the problem.
 */
export type ErrorVariant = 'card' | 'notice' | 'transferRow' | 'hint' | 'toast';

/**
 * `neutral` for facts about the post or the link, `warning` for what the user can fix, `danger` for downloads that stopped
 * and saves that Photos refused. A card is never `danger`.
 */
export type ErrorTone = 'neutral' | 'warning' | 'danger';

/**
 * What an action does. The UI runs it.
 * - `tryAnotherLink`: clears the input and starts over.
 * - `retry`: looks the post up again. A save goes on from the bytes it kept (Android) or starts again (iOS).
 * - `openInX`: opens the post at `url`. `checkUpdates` and `knownProblems`: `url` in the browser.
 * - `pasteControl`: the system's Paste button (iOS). `pasteLink`: reads the clipboard on tap (Android).
 * - `openSettings`: Allow access when the system won't ask again: the settings page where access is turned on.
 * - `allowAccess`: Allow access while the system can still ask (Android 10 and older): the save runs again, and asks.
 * - `shareInstead`: the share sheet with the downloaded file that Photos refused or couldn't take.
 * - `saveSmaller`: saves the smaller version that fits (`SpaceInfo.smaller`) in place of this one.
 * - `retryItems`: retries only the failed items of a batch.
 * - `dismiss`: the × of a notice.
 * - `showToast`: shows the view's `toast`.
 */
export type ErrorActionId =
  | 'tryAnotherLink'
  | 'retry'
  | 'openInX'
  | 'checkUpdates'
  | 'knownProblems'
  | 'pasteControl'
  | 'pasteLink'
  | 'openSettings'
  | 'allowAccess'
  | 'shareInstead'
  | 'saveSmaller'
  | 'retryItems'
  | 'dismiss'
  | 'showToast';

export interface ErrorAction {
  id: ErrorActionId;
  /** The visible text. */
  label: string;
  /** Set when it differs from the visible text: "Retry now" for "Retry now · 0:24". */
  accessibilityLabel?: string;
  /** "Tries again by itself in 24 seconds". It updates silently and is never announced on its own. */
  accessibilityHint?: string;
  icon?: IconName;
  /** Plays when it's pressed. */
  haptic?: HapticWord;
  /** Where `openInX`, `checkUpdates` and `knownProblems` go, when the context names the post or the repository. */
  url?: string;
}

/**
 * What tries again by itself while the error shows (8.2, 8.7). Only the tests read it: the Save flow and the downloads
 * store do these retries by the same rules.
 * - `countdown`: a rate limit, when a short countdown ends.
 * - `reconnect`: `afterMs` after the connection is back.
 * - `foreground`: on return to the app, space is measured again, or the save runs once Photos access is on.
 */
export type AutoRetry =
  | { when: 'never' }
  | { when: 'countdown'; afterMs: number }
  | { when: 'reconnect'; afterMs: number }
  | { when: 'foreground'; check: 'space' | 'photosAccess' };

/** A rate limit's wait: the card's ring drains over `totalMs`, and "Retry now · 0:24" shows `remainingMs`. */
export interface Countdown {
  totalMs: number;
  remainingMs: number;
  /** It retries by itself when it reaches 0. */
  auto: boolean;
}

/** The link input while the error shows. Without either, it stays as it was. */
export interface InputLook {
  /** The input is empty: shared text without a link, or Android's Paste link with nothing usable. */
  empty?: boolean;
  /** The warning outline: the text was submitted, and it isn't a link to a post. */
  outline?: boolean;
}

export interface ErrorView {
  variant: ErrorVariant;
  tone: ErrorTone;
  icon?: IconName;
  /** The title of a card or notice, or the text of a toast or a row. */
  title?: string;
  body?: string;
  /** The caption under the input: a card's "Retrying in 24 s", or the hint itself. */
  caption?: { text: string; icon?: IconName };
  /** The Dock primary, or the action of a toast or row. */
  primary?: ErrorAction;
  /** The button inside a card, or a notice's Share, beside its ×. */
  secondary?: ErrorAction;
  /** The × of a notice. */
  dismiss?: ErrorAction;
  retry: AutoRetry;
  /** Plays once, when the error first appears. */
  haptic?: HapticWord;
  /** What screen readers are told when it appears. */
  announcement?: string;
  /** The label of the card or notice, read as one element. */
  accessibilityLabel?: string;
  /** X's own words, shown under the label "FROM X". */
  fromX?: { label: string; text: string };
  /** The post without media, shown small above the title. */
  preview?: ErrorPreview;
  input?: InputLook;
  countdown?: Countdown;
  /** A notice's small bar: the share of the file kept, 0 to 1. Undefined hides it. */
  kept?: number;
  /** What a row's Retry (`showToast`) shows. */
  toast?: ErrorView;
}

// --- What errorView reads ------------------------------------------------------------------------

/**
 * The fields read from an EngineError, or from a transfer's JobError (src/core/downloads.ts), which keeps the same
 * names and adds `space`.
 */
export interface ErrorInfo {
  readonly code: EngineErrorCode;
  /** Never shown. Read for `'timeout'`, `'denied'` (the system can still ask) and "… → {where a short link led}". */
  readonly detail?: string;
  readonly status?: number;
  readonly retryAfterMs?: number;
  readonly unavailableReason?: UnavailableReason;
  readonly noMediaKind?: NoMediaKind;
  readonly xReason?: string;
  readonly preview?: ErrorPreview;
  /** X itself couldn't be asked whether the post is gone, so trying again may find it. */
  readonly unsure?: boolean;
  /** `storage_full`: the space check. */
  readonly space?: SpaceInfo;
}

/** A transfer's space check (SpaceCheck in src/core/downloads.ts). */
export interface SpaceInfo {
  readonly fits: boolean;
  /** Bytes to free up. */
  readonly shortfall: number;
  /** The largest smaller variant of the same video that fits. Without `shortSide` it has no resolution to name. */
  readonly smaller?: { readonly label: string; readonly shortSide?: number };
}

/** How a link reached the Save screen. `shared` covers deep links too: nothing was typed. */
export type LinkArrival = 'typed' | 'pasted' | 'shared';

interface ContextBase {
  /** Whose wording: "Photos" or "Gallery". */
  readonly platform: Side;
  /** Play no haptic: an automatic retry failed the same way again, or the error arrived in the background (8.1). */
  readonly quiet?: boolean;
  /** The app's repository, which Known problems and Check for updates link into. */
  readonly repository?: string;
  /** The post's link, for Open in X. */
  readonly postUrl?: string;
}

/** Finding a post on the Save screen: a card, or a hint for typed or pasted text that isn't a post link (8.2 to 8.5). */
export interface ResolveContext extends ContextBase {
  readonly phase: 'resolve';
  readonly via: LinkArrival;
  /** The parsed link that was resolved. */
  readonly input?: ParsedInput;
  /** It failed while following a short link, before any post was requested. Default: what the error's detail says. */
  readonly shortLink?: boolean;
  /** Where a short link led, when it led away from a post. Default: where the error's detail says it led. */
  readonly target?: ParsedInput;
  /** Rate limits: automatic retries in a row that hit the limit again. After a few, retrying is up to the user. */
  readonly autoRetries?: number;
  /** Rate limits: what's left of the wait, in ms. Default: all of it. */
  readonly remainingMs?: number;
}

/** Text in the input that isn't a link to a post: while typing, once submitted, or from Android's Paste link (8.6). */
export interface InputContext extends ContextBase {
  readonly phase: 'input';
  readonly input: ParsedInput;
  /** The user asked to find it: Find post, the keyboard's Go, or a paste. */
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
  /** `permission_denied`: the system can still ask (Android 10 and older). Default: the error's detail is `'denied'`. */
  readonly canAskAgain?: boolean;
  /** Default true. False asks for the view of a downloads row, which has no notice. */
  readonly onScreen?: boolean;
}

/** One item downloading or saving (8.7). */
export interface TransferContext extends TransferBase {
  readonly phase: 'transfer';
  readonly media: MediaType;
}

/** A batch that ended with failures (8.8). */
export interface BatchContext extends TransferBase {
  readonly phase: 'batch';
  readonly saved: number;
  readonly failed: number;
  /** Every item but the cancelled ones. */
  readonly total: number;
  /** `save` when any failure happened while saving (`batchOutcome().failedWhile`). Default `download`. */
  readonly failedWhile?: 'download' | 'save';
}

export type ErrorContext = ResolveContext | InputContext | TransferContext | BatchContext;

// --- Tables --------------------------------------------------------------------------------------

type Row = { readonly icon: IconName; readonly title: TextKey; readonly body: TextKey };

/** Why X won't show a post (8.4). */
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

/** Posts with nothing to save (8.5). */
const NO_MEDIA = {
  text_only: { icon: 'text', title: 'error.noMedia.title', body: 'error.noMedia.textOnly' },
  link_card: { icon: 'newspaper', title: 'error.noMedia.title', body: 'error.noMedia.linkCard' },
  poll: { icon: 'vote', title: 'error.noMedia.title', body: 'error.noMedia.poll' },
  broadcast: { icon: 'radio', title: 'error.cantSave.broadcast', body: 'error.noMedia.broadcast' },
  space: { icon: 'audio-lines', title: 'error.cantSave.space', body: 'error.noMedia.space' },
  stream_only: { icon: 'cast', title: 'error.noMedia.streamOnlyTitle', body: 'error.noMedia.streamOnly' },
} as const satisfies Record<NoMediaKind, Row>;

/** X pages that hold something the app can't save, with a title of their own. */
const CANT_SAVE = {
  space: { icon: 'audio-lines', title: 'error.cantSave.space' },
  broadcast: { icon: 'radio', title: 'error.cantSave.broadcast' },
  article: { icon: 'newspaper', title: 'error.cantSave.article' },
} as const satisfies Partial<Record<XOtherKind, { icon: IconName; title: TextKey }>>;

type CantSaveKind = keyof typeof CANT_SAVE;

/** What the texts call every other X page: "That's {thing}, not a post". */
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
 * The pages of the app's repository that it links to. Anyone can read them without an account. Never `/issues/new`, which
 * sends a signed-out visitor to GitHub's sign-in page.
 */
const REPOSITORY_PAGES = { checkUpdates: '/releases/latest', knownProblems: '/issues' } as const;

const NEVER: AutoRetry = { when: 'never' };
const RECONNECT: AutoRetry = { when: 'reconnect', afterMs: timings.reconnectDelay };
/** The smallest shortfall a storage error names: "about 1 MB". */
const MIN_SHORTFALL = 1_000_000;
/** No space and no Photos access stop the whole batch, so they never show as partly saved. */
const STOPS_BATCH: ReadonlySet<EngineErrorCode> = new Set(['storage_full', 'permission_denied']);
/** How src/engine/short-links.ts words the detail of a `not_found` it got while following a short link. */
const SHORT_LINK_DETAIL = /^short link |redirects from /;

// --- errorView -----------------------------------------------------------------------------------

/** The page of `repository` that Check for updates or Known problems opens. */
export function repositoryUrl(repository: string, page: keyof typeof REPOSITORY_PAGES): string {
  return `${repository.replace(/\/+$/, '')}${REPOSITORY_PAGES[page]}`;
}

/** What the UI shows for `error` in `context`. Null when nothing shows: the user canceled. */
export function errorView(error: ErrorInfo, context: ErrorContext): ErrorView | null {
  if (error.code === 'cancelled') return null;
  switch (context.phase) {
    case 'resolve':
      return resolveView(error, context);
    case 'input':
      return hintView(error, context);
    case 'transfer':
    case 'batch':
      return transferView(error, context);
  }
}

// --- Shared pieces -------------------------------------------------------------------------------

type T = Copy['t'];

/** A view's fields before the defaults of its variant. */
type Parts = Omit<ErrorView, 'variant' | 'retry'> & { retry?: AutoRetry };

/** "{title}. {body}", or whichever of the two there is. */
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
    input: {},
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

function hint(text: string, icon: IconName | undefined, input: InputLook): ErrorView {
  return { variant: 'hint', tone: 'neutral', caption: { text, icon }, input, retry: NEVER, announcement: text };
}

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
  };
}

function tryAnotherLink(t: T): ErrorAction {
  return { id: 'tryAnotherLink', label: t('error.action.tryAnotherLink') };
}

/** Retry plays `tap` when it looks a post up again, and `start` when it saves again. */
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
 * Where a short link led, from the "… → {url}" that src/core/posts.ts writes (src/engine/short-links.ts may add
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
          })
        : card(c, {
            tone: 'neutral',
            icon: 'search-x',
            title: t(error.unsure ? 'error.notFound.unsureTitle' : 'error.notFound.title'),
            body: t(error.unsure ? 'error.notFound.unsureBody' : 'error.notFound.body'),
            primary: error.unsure ? retryAction(t, 'tap') : tryAnotherLink(t),
            secondary: error.unsure ? tryAnotherLink(t) : undefined,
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
        primary: retryAction(t, 'tap'),
        retry: RECONNECT,
        haptic: 'warning',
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
      });
    case 'x_changed':
      return card(c, {
        tone: 'warning',
        icon: 'wrench',
        title: t('error.xChanged.title'),
        body: t('error.xChanged.body'),
        // Three services failed at once. That can pass, so trying again comes first.
        primary: retryAction(t, 'tap'),
        secondary: repositoryAction(c, 'checkUpdates', t('error.action.checkUpdates')),
        haptic: 'error',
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
      });
  }
}

function networkBody(error: ErrorInfo) {
  if (error.detail === 'timeout') return 'error.network.bodyTimeout' as const;
  if (error.status !== undefined && error.status >= 500) return 'error.network.bodyServer' as const;
  return 'error.network.body' as const;
}

function rateLimitView(error: ErrorInfo, c: ResolveContext): ErrorView {
  const { t, tp } = copyFor(c.platform);
  const totalMs = Math.max(resolvePolicy.rateLimitMinWait, error.retryAfterMs ?? resolvePolicy.rateLimitWait);
  const remainingMs = Math.min(totalMs, Math.max(0, c.remainingMs ?? totalMs));
  // A short wait retries by itself, a few times in a row at most. After that, and for a long one, it's the user's call.
  const auto = totalMs <= resolvePolicy.rateLimitAutoWait && (c.autoRetries ?? 0) < resolvePolicy.rateLimitAutoRetries;
  let caption: string | undefined;
  if (auto) caption = t('error.rateLimited.caption', { wait: formatWait(remainingMs) });
  else if (remainingMs > 0) {
    // A wait too long to retry by itself counts in whole minutes, so the caption changes once a minute.
    const minutes = totalMs > resolvePolicy.rateLimitAutoWait;
    caption = t('error.rateLimited.captionLong', { wait: formatWait(remainingMs, { minutes }) });
  }
  const primary: ErrorAction =
    auto || remainingMs > 0
      ? {
          ...retryAction(t, 'tap', t('error.rateLimited.retryNow', { countdown: formatCountdown(remainingMs) })),
          accessibilityLabel: t('error.rateLimited.retryNowPlain'),
          accessibilityHint: auto ? tp('a11y.dock.retryIn', Math.ceil(remainingMs / 1000)) : undefined,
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
    primary: error.unsure ? retryAction(t, 'tap') : tryAnotherLink(t),
    // A deleted post leaves nothing to open.
    secondary: reason === 'deleted' ? undefined : openInX(t, c),
    fromX: quote === undefined ? undefined : { label: t('error.fromX.label'), text: quote },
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
      input: { empty: true },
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
    });
  }
  return card(c, {
    tone: 'neutral',
    icon: 'link-2-off',
    title: t('error.notPost.title'),
    body: t('error.notPost.body', { thing: t(THINGS[what]) }),
    primary: tryAnotherLink(t),
  });
}

/** The engine may name a Space or a broadcast as the kind of an `unsupported_x_link`. */
function whatOf(kind: NoMediaKind | undefined): XOtherKind {
  return kind === 'space' || kind === 'broadcast' ? kind : 'other';
}

// --- Inline hints (8.6, 10.2) --------------------------------------------------------------------

function hintView(error: ErrorInfo, c: InputContext): ErrorView {
  const { t } = copyFor(c.platform);
  // Android's Paste link found nothing usable, so nothing went into the input.
  const look: InputLook = c.clipboard !== undefined ? { empty: true } : {};
  if (c.clipboard === 'unreadable') return hint(t('input.hint.clipboardFailed'), 'info', look);
  const { input } = c;
  // The input decides; the code speaks only for an input that doesn't say what it is.
  if (input.kind === 'x_other' || (input.kind !== 'other_site' && error.code === 'unsupported_x_link')) {
    const what = input.kind === 'x_other' ? input.what : whatOf(error.noMediaKind);
    const text = isCantSave(what) ? t(CANT_SAVE[what].title) : t('input.hint.notPost', { thing: t(THINGS[what]) });
    return hint(text, 'info', look);
  }
  if (input.kind === 'other_site' || error.code === 'not_x_link') {
    const site = input.kind === 'other_site' ? input.site : undefined;
    return hint(site === undefined ? t('input.hint.otherSiteUnknown') : t('input.hint.otherSite', { site }), 'info', look);
  }
  if (c.clipboard === 'read') return hint(t('input.hint.clipboardEmpty'), 'info', look);
  if (c.submitted) return hint(t('input.hint.invalid'), 'info', { outline: true });
  // Text that isn't a link gets no hint until it is submitted: the caption row stays empty.
  return { variant: 'hint', tone: 'neutral', input: {}, retry: NEVER };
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
      // Only Android 10 and older can ask again; iOS asks once. Either way the file is kept: it saves once access is
      // on, and one item can be shared meanwhile (the share sheet takes one file).
      const canAsk = c.platform === 'android' && (c.canAskAgain ?? error.detail === 'denied');
      return notice(c, {
        tone: 'warning',
        icon: 'lock',
        title: t('error.permission.title'),
        body: t(canAsk ? 'error.permission.bodyAsk' : 'error.permission.bodyBlocked'),
        primary: { id: canAsk ? 'allowAccess' : 'openSettings', label: t('error.action.allowAccess') },
        secondary: c.phase === 'transfer' ? { id: 'shareInstead', label: t('a11y.dock.share') } : undefined,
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
        // Not for a batch: the share sheet takes one file.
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
  return retry;
}

/**
 * A failed save as its row of the downloads list shows it: "Failed" with Retry, which does what the notice's button would.
 * When that isn't a retry, a toast says what is needed instead: Photos access, with a button to the settings, or space,
 * since only the Dock offers a smaller version. For a file Photos refused it still gives `shareInstead`: the row offers
 * Retry only once that file is gone, and then downloads again (`retryJob()` in src/features/transfers/actions.ts). No
 * haptic and no announcement, which the Dock's notice or the transfer announcer make.
 */
function offScreen(error: ErrorInfo, view: ErrorView, c: TransferBase): ErrorView {
  const { t } = copyFor(c.platform);
  let decision: ErrorView | undefined;
  if (view.primary?.id === 'openSettings') {
    decision = toast(c, 'lock', t('toast.allowAccess'), { id: 'openSettings', label: t('error.action.allowAccess') }, 'warning');
  } else if (error.code === 'storage_full' && view.primary?.id !== 'retry') {
    decision = toast(c, 'hard-drive', t('toast.noSpace'), undefined, 'warning');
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
