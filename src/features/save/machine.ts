/**
 * The Save state machine of docs/DESIGN.md 2.5 and 14.5, as a pure reducer: `reduce(state, event)` returns the next
 * state and the side effects of the step as data (`SaveCommand`), never performing them. useSaveFlow()
 * (./use-save-flow.ts) runs the commands and turns loads, transfers, the clipboard and the app state into events, so
 * every rule lives here and is testable in plain Node. No React, React Native or @/core imports (14.5).
 *
 * The 2.5 rules this reducer keeps:
 * - A new link (PASTE, SHARE) is accepted in every state. A running transfer moves to the TransferPill (the
 *   `screenBatch` command lets it go); a cancel waiting for its Undo commits.
 * - `done` ends only by its three exits: Save another, a new link (or new text), and a return to the app with a newly
 *   copied link once `done` is 2 s old. Android Back also leaves it (2.7), or returns to X after a share.
 * - Errors never trap: every error state accepts a new link, typing, the × and Back, and offers a primary action.
 * - "Ask every time" puts the quality sheet (mode `save`) between `ready` and `active`.
 *
 * Where this differs from the 14.5 sketch, it's for a rule the sketch has no room for:
 * - `firstRun` is `idle` drawn with the onboarding canvas. The reducer treats both alike and always returns to
 *   `idle`; `withFirstRun()` maps `idle` to `firstRun` while the Library is empty and `onboarded` is false.
 * - Jobs are grouped in batches (src/core/downloads.ts), so states and events carry a `batchId`, not a `jobId`.
 * - Starting a transfer takes two steps, so the reducer keeps the guards: SAVE_PRESSED checks them and emits
 *   `start`; the runner calls the downloads store and reports the batch it started with SAVE.
 * - Cancel returns to `ready` (the 2.5 diagram and 4.3), with the batch held for its Undo window. The 2.5 table's
 *   "canceled within the Undo window" reading of `active.paused` isn't used: the Dock shows `ready` then (9.6).
 * - Events carry the times and facts the rules need (arrival times, whether the app was in the background, the
 *   quality preference), and a few events cover what 14.5 leaves out: SUBMIT's `at`, PASTE's source, PASTE_FAILED,
 *   OPEN_QUALITY and QUALITY_CLOSED, SAVE_PRESSED, SAVE_SMALLER, TRANSFER_CANCELED, UNDO_EXPIRED and DISMISS_NOTICE.
 */
import { EngineError, type EngineErrorCode } from '@/engine/errors';
import { parseInput } from '@/engine/links';
import { findVariant, pickVariant } from '@/engine/quality';
import type { Media, ParsedInput, Post, QualityPreference, VideoVariant } from '@/engine/types';

// --- States --------------------------------------------------------------------------------------

/** How the link arrived (11.9): the share sheet, a deep link, or the input (typed, pasted, the Paste control or Paste link). */
export type Via = 'share' | 'link' | 'input';

/** Where pasted text came from: the iOS Paste control, Paste link (Android and the iOS fallback), or the text field. */
export type PasteSource = 'control' | 'clipboard' | 'field';

/** Why a load started over by itself (8.2): a rate limit's countdown ended, or the connection came back. */
export type AutoRetryReason = 'countdown' | 'reconnect';

/** A section 5 word, played through @/core/haptics. */
export type HapticWord = 'tap' | 'select' | 'toggle' | 'detected' | 'start' | 'success' | 'warning' | 'error';

/** The one-time line under the done PostCard (6.17). */
export type OneTimeLine = 'privacy' | 'tip';

/**
 * The quality to save the selected videos at (6.14): Best or Data saver for every video (the sheet's batch control,
 * preselected from Settings), and the videos set separately (media key → the variant's label).
 */
export interface QualityChoice {
  readonly all: 'best' | 'data_saver';
  readonly overrides: Readonly<Record<string, string>>;
}

/** What Paste link (Android, and the iOS fallback) found when it had nothing usable (8.6): what it read, or a failed read. */
export type HomeHint = { readonly kind: 'clipboard'; readonly input: ParsedInput } | { readonly kind: 'unreadable' };

/** A link the input recognizes: what rememberLink() takes. */
export type LinkInput = Extract<ParsedInput, { kind: 'post' } | { kind: 'short_link' }>;

/** A link on its way to a post: what the input shows, how it came, and when (also the load's id). */
interface Arrival {
  /** The link as the input shows it: what the parser matched, or the shared text's URL. */
  readonly input: string;
  readonly via: Via;
  /** When this load started (arrival, or the retry): it also identifies the load's reports. */
  readonly at: number;
  /** Automatic rate-limit retries in a row (8.2, 8.11). */
  readonly rateLimitRetries: number;
}

/** A post on screen, from `ready` on. */
interface PostContext {
  readonly post: Post;
  readonly via: Via;
  readonly input: string;
  /** The 1-based item of a `/video/n` or `/photo/n` link. */
  readonly mediaIndex?: number;
  /** Positions in `post.media` (0-based) to save, in order. */
  readonly selected: readonly number[];
  readonly quality: QualityChoice;
}

/** `idle`, and `firstRun` (the same Dock, with the onboarding canvas, 2.5). */
export interface HomeState {
  readonly tag: 'firstRun' | 'idle';
  /** Paste link found nothing usable: the caption says why (8.6). */
  readonly hint?: HomeHint;
  /** The done post the canvas keeps after a return with a newly copied link, until the user taps (4.3). */
  readonly kept?: { readonly post: Post; readonly batchId: string };
}

export interface TypingState {
  readonly tag: 'typing';
  readonly text: string;
  /** Find post, Go or a paste happened: a text that isn't a post link shows "Paste a link to a post on X" (8.6). */
  readonly submitted: boolean;
}

export interface ResolvingState extends Arrival {
  readonly tag: 'resolving';
  /** This load is an automatic retry. */
  readonly auto?: AutoRetryReason;
  /** The error this load retries, for the 8.1 and 8.2 haptic rules. */
  readonly previous?: { readonly code: EngineErrorCode; readonly at: number };
}

export interface FailedResolveState extends Arrival {
  readonly tag: 'failedResolve';
  readonly error: EngineError;
  readonly failedAt: number;
  /** No haptic: the app was in the background, or a retry met the same limit again (8.1, 8.2). */
  readonly quiet: boolean;
  /** It failed while following a short link (8.2). */
  readonly shortLink?: boolean;
  /** Rate limits: when X's wait ends. */
  readonly retryAt?: number;
}

export interface ReadyState extends PostContext {
  readonly tag: 'ready';
  /** "Ask every time": the quality sheet is open in `save` mode. */
  readonly asking: boolean;
  /**
   * The batch still tied to this post: held for a cancel's Undo window (`held`), or a failure whose notice was
   * dismissed, whose kept bytes stay while the post is on screen (8.7).
   */
  readonly batch?: { readonly id: string; readonly held: boolean };
}

export type ActivePhase = 'downloading' | 'saving' | 'paused';

export interface ActiveState extends PostContext {
  readonly tag: 'active';
  /** `paused`: offline (9.6). */
  readonly phase: ActivePhase;
  readonly batchId: string;
  /** When the phase began: T0 for `downloading` after Save, S for `saving`, the pause for `paused` (4.3). */
  readonly since: number;
  /** Auto-save on share started it (7.2). */
  readonly auto: boolean;
  /** The first auto-save's `info` notice shows (7.2). */
  readonly autoSaveNotice: boolean;
}

export interface DoneState extends PostContext {
  readonly tag: 'done';
  readonly batchId: string;
  readonly at: number;
  readonly line: OneTimeLine | null;
}

export interface FailedTransferState extends PostContext {
  readonly tag: 'failedTransfer';
  readonly batchId: string;
  readonly error: EngineError;
  readonly at: number;
}

export interface PartialState extends PostContext {
  readonly tag: 'partial';
  readonly batchId: string;
  readonly saved: number;
  readonly failed: number;
  /** Every item but the cancelled ones. */
  readonly total: number;
  readonly failedWhile: 'download' | 'save';
  readonly at: number;
}

export type SaveState =
  HomeState | TypingState | ResolvingState | FailedResolveState | ReadyState | ActiveState | DoneState | FailedTransferState | PartialState;

export type SaveTag = SaveState['tag'];

// --- Events --------------------------------------------------------------------------------------

/** How a batch on screen stands in the downloads store (`transferReport()`). */
export type TransferReport =
  | { readonly status: 'downloading' | 'saving' | 'offline' | 'held' | 'cancelled' | 'done' }
  | {
      readonly status: 'partial';
      readonly saved: number;
      readonly failed: number;
      readonly total: number;
      readonly failedWhile: 'download' | 'save';
    }
  | { readonly status: 'failed'; readonly error: EngineError };

export type SaveEvent =
  /** Text pasted: the Paste control, Paste link, or a paste into the field (6.2's heuristic). */
  | { readonly type: 'PASTE'; readonly text: string; readonly source: PasteSource; readonly at: number }
  /** Paste link couldn't read the clipboard. */
  | { readonly type: 'PASTE_FAILED' }
  /** A share (`via=share`) or a deep link to Save (11.9). */
  | { readonly type: 'SHARE'; readonly text: string; readonly via: 'share' | 'link'; readonly at: number }
  | { readonly type: 'TYPE'; readonly text: string }
  /** Find post, or Go on the keyboard. */
  | { readonly type: 'SUBMIT'; readonly at: number }
  /** The input's ×, or Try another link. */
  | { readonly type: 'CLEAR' }
  /** The load `load` (its `at`) found the post. */
  | {
      readonly type: 'RESOLVED';
      readonly load: number;
      readonly post: Post;
      readonly mediaIndex?: number;
      readonly preference: QualityPreference;
      /** Settings › Save automatically when shared. */
      readonly autoSave: boolean;
    }
  | {
      readonly type: 'RESOLVE_FAILED';
      readonly load: number;
      readonly error: EngineError;
      readonly at: number;
      /** The app wasn't active when it arrived (8.1). */
      readonly background: boolean;
      readonly shortLink?: boolean;
      readonly retryAt?: number;
    }
  /** Retry (or Retry now) on a resolve error, the load's automatic retry, or Retry on a transfer. */
  | {
      readonly type: 'RETRY';
      readonly at: number;
      readonly auto?: AutoRetryReason;
      /** `checkOffline()` says the phone is still offline: an offline card's Retry sends nothing (8.2). */
      readonly offline?: boolean;
    }
  /** A failed item's tile or row (6.12, 8.8): retry that item alone. The runner sends it only for a failed item. */
  | { readonly type: 'RETRY_ITEM'; readonly index: number; readonly at: number }
  | { readonly type: 'TOGGLE_ITEM'; readonly index: number }
  | { readonly type: 'SELECT_ONLY'; readonly index: number }
  | { readonly type: 'PICK_QUALITY'; readonly quality: QualityChoice }
  /** The QualityChip (`pick`), or Choose quality (`save`, 6.14). */
  | { readonly type: 'OPEN_QUALITY'; readonly mode: 'pick' | 'save' }
  | { readonly type: 'QUALITY_CLOSED' }
  /** The Save button: the Dock's, the sheet footer's, or Magic Tap. `ask`: the preference is "Ask every time". */
  | { readonly type: 'SAVE_PRESSED'; readonly ask: boolean }
  /** A transfer for this post started (downloads.start(), or Save in a smaller quality). */
  | { readonly type: 'SAVE'; readonly batchId: string; readonly at: number; readonly auto: boolean; readonly autoSaveNotice: boolean }
  | { readonly type: 'SAVE_SMALLER' }
  | { readonly type: 'SAVING'; readonly batchId: string; readonly at: number }
  | { readonly type: 'PAUSED'; readonly batchId: string; readonly at: number }
  | { readonly type: 'RESUMED'; readonly batchId: string; readonly at: number }
  | { readonly type: 'DONE'; readonly batchId: string; readonly at: number; readonly line: OneTimeLine | null }
  | { readonly type: 'FAILED'; readonly batchId: string; readonly error: EngineError; readonly at: number }
  | {
      readonly type: 'PARTIAL';
      readonly batchId: string;
      readonly saved: number;
      readonly failed: number;
      readonly total: number;
      readonly failedWhile: 'download' | 'save';
      readonly at: number;
    }
  /** The batch was canceled outside the Dock (Cancel all in Transfers): held for its Undo, or gone. */
  | { readonly type: 'TRANSFER_CANCELED'; readonly batchId: string; readonly held: boolean }
  /** Cancel × (9.6). */
  | { readonly type: 'CANCEL'; readonly at: number }
  | { readonly type: 'UNDO_CANCEL'; readonly at: number }
  /** The cancel's Undo window ended: it expired, another toast replaced it, or the store committed it. */
  | { readonly type: 'UNDO_EXPIRED' }
  /** Dismiss × on a transfer notice (rows 24 and 25). */
  | { readonly type: 'DISMISS'; readonly at: number }
  /** The × of the first auto-save's `info` notice. */
  | { readonly type: 'DISMISS_NOTICE' }
  | { readonly type: 'SAVE_ANOTHER' }
  /** Android Back, or Back to X (row 21). */
  | { readonly type: 'BACK'; readonly otherTransferRunning: boolean }
  /** The app came back with a newly copied link (4.3). */
  | { readonly type: 'APP_ACTIVE'; readonly at: number; readonly newClipboardLink: boolean };

// --- Commands ------------------------------------------------------------------------------------

export type SaveCommand =
  /** Resolve `input`, stopping any other load. Its reports come back with `load: at`. */
  | { readonly type: 'load'; readonly input: string; readonly at: number; readonly rateLimitRetries: number }
  /** Stop the current load, with its countdown and reconnect listener (8.10, 8.11). */
  | { readonly type: 'stopLoad' }
  /** rememberLink(): a link the user brought in is never offered as a clipboard suggestion (6.3). */
  | { readonly type: 'remember'; readonly link: LinkInput }
  /** The clipboard nudge or suggestion was used: hide it (on iOS, until the clipboard changes). */
  | { readonly type: 'dismissSuggestion' }
  | { readonly type: 'haptic'; readonly word: HapticWord; readonly delayMs?: number }
  /** Screen-reader focus to the Dock's primary slot (12.2). */
  | { readonly type: 'focusPrimary'; readonly delay: number | 'frame' }
  /** Save the selection: the runner calls downloads.start() and reports the batch with SAVE. */
  | {
      readonly type: 'start';
      readonly post: Post;
      readonly selected: readonly number[];
      readonly quality: QualityChoice;
      readonly via: Via;
      readonly auto: boolean;
    }
  /** Cancel ×: hold the batch for the Undo window, bytes kept (9.6). */
  | { readonly type: 'hold'; readonly batchId: string }
  /** Undo: continue from the kept bytes. */
  | { readonly type: 'resume'; readonly batchId: string }
  /** The Undo window ended: cancel for good. */
  | { readonly type: 'commitCancel'; readonly batchId: string }
  /** Retry, or Retry N items (8.7, 8.8). */
  | { readonly type: 'retry'; readonly batchId: string }
  /** A failed item's tap (6.12, 8.8): that item alone, matched by its media key. */
  | { readonly type: 'retryItem'; readonly batchId: string; readonly mediaKey: string }
  /** "Save in 480p" after `storage_full` (8.7): the runner reports the new batch with SAVE. */
  | { readonly type: 'saveSmaller'; readonly batchId: string }
  /** Dismiss × (8.7): kept bytes stay while the post is on screen; the pill leaves the batch out. */
  | { readonly type: 'dismiss'; readonly batchId: string }
  /** Tell the downloads store which batch the Save screen shows (undefined: none, so the pill takes it). */
  | { readonly type: 'screenBatch'; readonly batchId: string | undefined }
  | { readonly type: 'openQuality'; readonly mode: 'pick' | 'save' }
  /** A resolve error, transfer failure or partial batch appeared: its haptic (E + 60, F) and the partial line (8.1, 12.2). */
  | { readonly type: 'errorShown' }
  /** "Post ready. {name}. {action}." (12.2). */
  | { readonly type: 'postReady' }
  /** D: the success haptic and "Saved to Photos" at D + 180, `onboarded`, the one-time line's flag (4.3, 6.17, 6.28). */
  | { readonly type: 'saved' }
  /** The first auto-save's notice is showing: set `shownAutoSaveNotice` (7.2). */
  | { readonly type: 'autoSaveNoticeShown' }
  /** BackHandler.exitApp(): back to X (2.7, 11.9). */
  | { readonly type: 'exitApp' };

export interface Transition {
  readonly state: SaveState;
  readonly commands: readonly SaveCommand[];
}

// --- Timing rules --------------------------------------------------------------------------------

/** `done` ends on a return with a newly copied link only once it's this old (2.5). */
export const DONE_SETTLE_MS = 2000;
/** An automatic retry that fails again with the same code this soon plays nothing (8.1). */
export const QUIET_REPEAT_MS = 120_000;
/** A share or deep link moves screen-reader focus to the Dock primary this long after it arrives (12.2). */
export const SHARE_FOCUS_DELAY_MS = 600;
/** Never more than one haptic per 150 ms; `success` and `error` always play (section 5). */
export const HAPTIC_SPACING_MS = 150;
/** D + 180: the success haptic and "Saved to Photos" (4.3). */
export const DONE_FEEDBACK_DELAY_MS = 180;
/** E + 60: a card's haptic (8.1). */
export const CARD_HAPTIC_DELAY_MS = 60;

// --- The reducer ---------------------------------------------------------------------------------

const HOME: HomeState = { tag: 'idle' };

function stay(state: SaveState): Transition {
  return { state, commands: [] };
}

function to(state: SaveState, ...commands: SaveCommand[]): Transition {
  return { state, commands };
}

export function reduce(state: SaveState, event: SaveEvent): Transition {
  switch (event.type) {
    case 'PASTE':
      return onPaste(state, event);
    case 'PASTE_FAILED':
      return offersPasteLink(state) ? to({ tag: 'idle', hint: { kind: 'unreadable' } }, ...leave(state)) : stay(state);
    case 'SHARE':
      return onShare(state, event);
    case 'TYPE':
      return onType(state, event.text);
    case 'SUBMIT':
      return onSubmit(state, event.at);
    case 'CLEAR':
      return onClear(state);
    case 'RESOLVED':
      return onResolved(state, event);
    case 'RESOLVE_FAILED':
      return onResolveFailed(state, event);
    case 'RETRY':
      return onRetry(state, event);
    case 'RETRY_ITEM':
      return onRetryItem(state, event);
    case 'TOGGLE_ITEM':
    case 'SELECT_ONLY':
      return onSelect(state, event);
    case 'PICK_QUALITY':
      return state.tag === 'ready' ? stay({ ...state, quality: event.quality }) : stay(state);
    case 'OPEN_QUALITY':
      if (state.tag !== 'ready') return stay(state);
      return to(event.mode === 'save' ? { ...state, asking: true } : state, { type: 'openQuality', mode: event.mode });
    case 'QUALITY_CLOSED':
      return state.tag === 'ready' && state.asking ? stay({ ...state, asking: false }) : stay(state);
    case 'SAVE_PRESSED':
      return onSavePressed(state, event.ask);
    case 'SAVE':
      return onSave(state, event);
    case 'SAVE_SMALLER':
      return state.tag === 'failedTransfer' ? to(state, { type: 'saveSmaller', batchId: state.batchId }) : stay(state);
    case 'SAVING':
    case 'PAUSED':
    case 'RESUMED':
      return onPhase(state, event);
    case 'DONE':
      return onDone(state, event);
    case 'FAILED':
      return onFailed(state, event);
    case 'PARTIAL':
      return onPartial(state, event);
    case 'TRANSFER_CANCELED':
      return onTransferCanceled(state, event);
    case 'CANCEL':
      if (state.tag !== 'active' || state.phase === 'saving') return stay(state);
      return to(
        readyFrom(state, { id: state.batchId, held: true }),
        { type: 'hold', batchId: state.batchId },
        { type: 'haptic', word: 'tap' },
      );
    case 'UNDO_CANCEL':
      if (state.tag !== 'ready' || !state.batch?.held) return stay(state);
      return to(
        activeFrom(state, state.batch.id, 'downloading', event.at),
        { type: 'resume', batchId: state.batch.id },
        { type: 'haptic', word: 'start' },
      );
    case 'UNDO_EXPIRED':
      if (state.tag !== 'ready' || !state.batch?.held) return stay(state);
      return to(
        { ...state, batch: undefined },
        { type: 'commitCancel', batchId: state.batch.id },
        { type: 'screenBatch', batchId: undefined },
      );
    case 'DISMISS':
      return onDismiss(state, event.at);
    case 'DISMISS_NOTICE':
      return state.tag === 'active' && state.autoSaveNotice
        ? to({ ...state, autoSaveNotice: false }, { type: 'haptic', word: 'tap' })
        : stay(state);
    case 'SAVE_ANOTHER':
      return state.tag === 'done' ? to(HOME, ...leave(state), { type: 'focusPrimary', delay: 'frame' }) : stay(state);
    case 'BACK':
      return onBack(state, event.otherTransferRunning);
    case 'APP_ACTIVE':
      if (state.tag !== 'done' || !event.newClipboardLink || event.at - state.at < DONE_SETTLE_MS) return stay(state);
      return to({ tag: 'idle', kept: { post: state.post, batchId: state.batchId } }, ...leave(state));
  }
}

/** What leaving the current state for a new link or for `idle` lets go of. */
function leave(state: SaveState): SaveCommand[] {
  switch (state.tag) {
    case 'resolving':
    case 'failedResolve':
      return [{ type: 'stopLoad' }];
    case 'ready':
      if (!state.batch) return [];
      return state.batch.held
        ? [
            { type: 'commitCancel', batchId: state.batch.id },
            { type: 'screenBatch', batchId: undefined },
          ]
        : [{ type: 'screenBatch', batchId: undefined }];
    case 'active':
    case 'done':
    case 'failedTransfer':
    case 'partial':
      // A running transfer carries on in the TransferPill (2.5).
      return [{ type: 'screenBatch', batchId: undefined }];
    default:
      return [];
  }
}

function resolve(state: SaveState, link: LinkInput, via: Via, at: number, extra: readonly SaveCommand[]): Transition {
  const input = link.matched;
  return to(
    { tag: 'resolving', input, via, at, rateLimitRetries: 0 },
    ...leave(state),
    ...extra,
    { type: 'haptic', word: 'detected' },
    { type: 'remember', link },
    { type: 'load', input, at, rateLimitRetries: 0 },
  );
}

function onPaste(state: SaveState, { text, source, at }: { text: string; source: PasteSource; at: number }): Transition {
  const parsed = parseInput(text);
  const fromClipboard = source !== 'field';
  const extra: SaveCommand[] = [];
  if (fromClipboard) extra.push({ type: 'dismissSuggestion' });
  // The Paste control is replaced by what follows; focus goes to the primary slot in the next frame (12.2).
  if (source === 'control') extra.push({ type: 'focusPrimary', delay: 'frame' });
  if (isLink(parsed)) return resolve(state, parsed, 'input', at, extra);
  // Paste link with nothing usable stays in idle, with a hint (8.6).
  if (source === 'clipboard')
    return offersPasteLink(state) ? to({ tag: 'idle', hint: { kind: 'clipboard', input: parsed } }, ...leave(state)) : stay(state);
  if (text.trim() === '') return stay(state);
  // The Paste control or a paste into the field with no link: the text shows, with "Paste a link to a post on X".
  return to({ tag: 'typing', text, submitted: true }, ...leave(state), ...extra);
}

/** The SHARE event of a share or deep link (2.6, 11.9), from the Save route's `shared` and `via` params. */
export function shareEvent(text: string, via: string | undefined, at: number): Extract<SaveEvent, { type: 'SHARE' }> {
  return { type: 'SHARE', text, via: via === 'share' ? 'share' : 'link', at };
}

/** One share or deep link: the same params again (a re-render, a remount) are the same share, taken once. */
export function shareKey(text: string, at: string | undefined, via: string | undefined): string {
  return `${at ?? ''}|${via ?? ''}|${text}`;
}

/**
 * What the Save screen draws while a share it hasn't taken yet waits (7.2): the state the share leads to, so a cold
 * share's first frame is already its skeleton, never home content. The flow takes the share before the first paint.
 */
export function withPendingShare(state: SaveState, share: Extract<SaveEvent, { type: 'SHARE' }> | undefined): SaveState {
  return share === undefined ? state : reduce(state, share).state;
}

function onShare(state: SaveState, { text, via, at }: { text: string; via: 'share' | 'link'; at: number }): Transition {
  const parsed = parseInput(text);
  const focus: SaveCommand = { type: 'focusPrimary', delay: SHARE_FOCUS_DELAY_MS };
  if (isLink(parsed)) return resolve(state, parsed, via, at, [focus]);
  // Nothing was typed, so even a link that isn't a post gets a card (2.6, 8.5).
  const failed: FailedResolveState = {
    tag: 'failedResolve',
    input: parsed.kind === 'x_other' || parsed.kind === 'other_site' ? parsed.url : '',
    via,
    at,
    rateLimitRetries: 0,
    error: new EngineError(sharedErrorCode(parsed)),
    failedAt: at,
    quiet: false,
  };
  return to(failed, ...leave(state), focus, { type: 'errorShown' });
}

/** Paste link is in the Dock: rows 3–4 (and the iOS fallback of rows 1–2), and the card of shared text with no link (8.5). */
function offersPasteLink(state: SaveState): boolean {
  return state.tag === 'idle' || state.tag === 'firstRun' || state.tag === 'failedResolve';
}

function sharedErrorCode(parsed: ParsedInput): EngineErrorCode {
  if (parsed.kind === 'other_site') return 'not_x_link';
  if (parsed.kind === 'x_other') return 'unsupported_x_link';
  return 'invalid_link';
}

function onType(state: SaveState, text: string): Transition {
  if (text === inputText(state)) return stay(state);
  if (state.tag === 'typing') return stay(text === '' ? HOME : { tag: 'typing', text, submitted: false });
  // Emptying the field is the same as its ×, without the haptic.
  if (text === '') return state.tag === 'idle' || state.tag === 'firstRun' ? stay(state) : to(HOME, ...leave(state));
  return to({ tag: 'typing', text, submitted: false }, ...leave(state));
}

function onSubmit(state: SaveState, at: number): Transition {
  if (state.tag !== 'typing') return stay(state);
  const parsed = parseInput(state.text);
  if (parsed.kind === 'empty') return stay(state);
  if (isLink(parsed)) return resolve(state, parsed, 'input', at, []);
  // Not a post: nothing is sent, the hint says why (8.6).
  return state.submitted ? stay(state) : stay({ ...state, submitted: true });
}

function onClear(state: SaveState): Transition {
  switch (state.tag) {
    case 'idle':
    case 'firstRun':
      return state.hint ? stay({ ...state, hint: undefined }) : stay(state);
    case 'typing':
      return stay(HOME);
    case 'resolving':
      // The × reads "Cancel" here: the request is aborted (8.10).
      return to(HOME, ...leave(state), { type: 'haptic', word: 'tap' });
    case 'active':
    case 'done':
      // The input is empty while a transfer runs and after it: there is no ×.
      return stay(state);
    default:
      return to(HOME, ...leave(state));
  }
}

function onResolved(state: SaveState, event: Extract<SaveEvent, { type: 'RESOLVED' }>): Transition {
  if (state.tag !== 'resolving' || state.at !== event.load) return stay(state);
  const { post, mediaIndex, preference } = event;
  const ready: ReadyState = {
    tag: 'ready',
    post,
    via: state.via,
    input: state.input,
    mediaIndex,
    selected: initialSelection(post, mediaIndex),
    quality: initialQuality(preference),
    asking: false,
  };
  if (state.via === 'share' && event.autoSave && ready.selected.length > 0) {
    // Auto-save (7.2). "Ask every time" still asks first.
    if (preference === 'ask' && hasVideo(post, ready.selected))
      return to({ ...ready, asking: true }, { type: 'openQuality', mode: 'save' });
    return to(ready, { type: 'start', post, selected: ready.selected, quality: ready.quality, via: ready.via, auto: true });
  }
  return to(ready, { type: 'haptic', word: 'select' }, { type: 'postReady' });
}

function onResolveFailed(state: SaveState, event: Extract<SaveEvent, { type: 'RESOLVE_FAILED' }>): Transition {
  if (state.tag !== 'resolving' || state.at !== event.load) return stay(state);
  const { error } = event;
  const { previous } = state;
  const quiet =
    event.background ||
    // An automatic retry that fails again the same way within 2 minutes, and a new 429 after a 429 (8.1, 8.2).
    (state.auto !== undefined && previous?.code === error.code && event.at - previous.at < QUIET_REPEAT_MS) ||
    (error.code === 'rate_limited' && previous?.code === 'rate_limited');
  const failed: FailedResolveState = {
    tag: 'failedResolve',
    input: state.input,
    via: state.via,
    at: state.at,
    rateLimitRetries: state.rateLimitRetries,
    error,
    failedAt: event.at,
    quiet,
    shortLink: event.shortLink,
    retryAt: event.retryAt,
  };
  return to(failed, { type: 'errorShown' });
}

function onRetry(state: SaveState, event: Extract<SaveEvent, { type: 'RETRY' }>): Transition {
  switch (state.tag) {
    case 'failedResolve': {
      const link = parseInput(state.input);
      if (!isLink(link)) return stay(state);
      // Still offline: nothing is sent and the card stays; only the tap plays (8.2).
      if (!event.auto && event.offline && state.error.code === 'offline') return to(state, { type: 'haptic', word: 'tap' });
      const rateLimitRetries = event.auto === 'countdown' ? state.rateLimitRetries + 1 : 0;
      const next: ResolvingState = {
        tag: 'resolving',
        input: state.input,
        via: state.via,
        at: event.at,
        rateLimitRetries,
        auto: event.auto,
        previous: { code: state.error.code, at: state.failedAt },
      };
      const load: SaveCommand = { type: 'load', input: state.input, at: event.at, rateLimitRetries };
      return event.auto ? to(next, load) : to(next, { type: 'haptic', word: 'tap' }, load);
    }
    case 'failedTransfer':
    case 'partial':
      return to(
        activeFrom(state, state.batchId, 'downloading', event.at),
        { type: 'retry', batchId: state.batchId },
        { type: 'haptic', word: 'start' },
      );
    default:
      return stay(state);
  }
}

/**
 * A failed tile's tap retries that item alone (6.12, 8.8). From a failure or a partial batch the Dock goes back to
 * `active`, as Retry does; while the rest of the batch runs, it stays there.
 */
function onRetryItem(state: SaveState, { index, at }: Extract<SaveEvent, { type: 'RETRY_ITEM' }>): Transition {
  if (state.tag !== 'active' && state.tag !== 'failedTransfer' && state.tag !== 'partial') return stay(state);
  const media = state.post.media[index];
  if (!media) return stay(state);
  const retry: SaveCommand = { type: 'retryItem', batchId: state.batchId, mediaKey: media.key };
  const next = state.tag === 'active' ? state : activeFrom(state, state.batchId, 'downloading', at);
  return to(next, retry, { type: 'haptic', word: 'start' });
}

function onSelect(state: SaveState, event: { type: 'TOGGLE_ITEM' | 'SELECT_ONLY'; index: number }): Transition {
  // Tiles are only in a grid (2–4 items, 6.10), and only before a save.
  if (state.tag !== 'ready' || state.post.media.length < 2 || !state.post.media[event.index]?.available) return stay(state);
  let selected: readonly number[];
  if (event.type === 'SELECT_ONLY') selected = [event.index];
  else if (state.selected.includes(event.index)) selected = state.selected.filter((index) => index !== event.index);
  else selected = [...state.selected, event.index].sort((a, b) => a - b);
  return to({ ...state, selected }, { type: 'haptic', word: 'select' });
}

function onSavePressed(state: SaveState, ask: boolean): Transition {
  if (state.tag !== 'ready' || state.selected.length === 0) return stay(state);
  // "Ask every time" puts the quality sheet between ready and active (2.5). GIFs and photos have nothing to pick.
  if (ask && !state.asking && hasVideo(state.post, state.selected))
    return to({ ...state, asking: true }, { type: 'openQuality', mode: 'save' });
  return to(state, { type: 'start', post: state.post, selected: state.selected, quality: state.quality, via: state.via, auto: false });
}

function onSave(state: SaveState, event: Extract<SaveEvent, { type: 'SAVE' }>): Transition {
  if (state.tag !== 'ready' && state.tag !== 'failedTransfer' && state.tag !== 'partial') return stay(state);
  const active: ActiveState = {
    ...activeFrom(state, event.batchId, 'downloading', event.at),
    auto: event.auto,
    autoSaveNotice: event.autoSaveNotice,
  };
  const commands: SaveCommand[] = [
    { type: 'haptic', word: 'start' },
    { type: 'screenBatch', batchId: event.batchId },
  ];
  if (event.autoSaveNotice) commands.push({ type: 'autoSaveNoticeShown' });
  return to(active, ...commands);
}

/** The states a transfer report about `batchId` applies to. */
function transferOf(state: SaveState, batchId: string): ActiveState | FailedTransferState | PartialState | undefined {
  if ((state.tag === 'active' || state.tag === 'failedTransfer' || state.tag === 'partial') && state.batchId === batchId) return state;
  return undefined;
}

function onPhase(state: SaveState, event: { type: 'SAVING' | 'PAUSED' | 'RESUMED'; batchId: string; at: number }): Transition {
  const phase: ActivePhase = event.type === 'SAVING' ? 'saving' : event.type === 'PAUSED' ? 'paused' : 'downloading';
  // Undo in the Transfers sheet resumes a batch this screen holds for its Undo window. An item that was already saving
  // when the cancel came finishes meanwhile and reports `held` while the others wait (transferReport()), so SAVING
  // here means the cancel held nothing: the transfer goes on.
  if (state.tag === 'ready' && state.batch?.held && state.batch.id === event.batchId) {
    return stay(activeFrom(state, event.batchId, phase, event.at));
  }
  const current = transferOf(state, event.batchId);
  if (!current || (current.tag === 'active' && current.phase === phase)) return stay(state);
  const next: ActiveState =
    current.tag === 'active' ? { ...current, phase, since: event.at } : activeFrom(current, event.batchId, phase, event.at);
  // An offline pause plays `warning` once (9.6); resuming plays nothing.
  return phase === 'paused' ? to(next, { type: 'haptic', word: 'warning' }) : stay(next);
}

function onDone(state: SaveState, event: Extract<SaveEvent, { type: 'DONE' }>): Transition {
  const current = transferOf(state, event.batchId);
  if (!current) return stay(state);
  return to({ tag: 'done', ...postContext(current), batchId: event.batchId, at: event.at, line: event.line }, { type: 'saved' });
}

function onFailed(state: SaveState, event: Extract<SaveEvent, { type: 'FAILED' }>): Transition {
  const current = transferOf(state, event.batchId);
  if (!current || (current.tag === 'failedTransfer' && current.error.code === event.error.code)) return stay(state);
  return to(
    { tag: 'failedTransfer', ...postContext(current), batchId: event.batchId, error: event.error, at: event.at },
    { type: 'errorShown' },
  );
}

function onPartial(state: SaveState, event: Extract<SaveEvent, { type: 'PARTIAL' }>): Transition {
  const current = transferOf(state, event.batchId);
  if (!current || (current.tag === 'partial' && current.saved === event.saved && current.failed === event.failed)) return stay(state);
  const { saved, failed, total, failedWhile, at } = event;
  return to(
    { tag: 'partial', ...postContext(current), batchId: event.batchId, saved, failed, total, failedWhile, at },
    { type: 'errorShown' },
  );
}

function onTransferCanceled(state: SaveState, event: Extract<SaveEvent, { type: 'TRANSFER_CANCELED' }>): Transition {
  const current = transferOf(state, event.batchId);
  if (!current) return stay(state);
  if (event.held) return stay(readyFrom(current, { id: event.batchId, held: true }));
  return to(readyFrom(current, undefined), { type: 'screenBatch', batchId: undefined });
}

function onDismiss(state: SaveState, at: number): Transition {
  if (state.tag === 'failedTransfer') {
    // Back to ready with the same selection; the kept bytes stay while the post is on screen (8.7).
    return to(
      readyFrom(state, { id: state.batchId, held: false }),
      { type: 'dismiss', batchId: state.batchId },
      { type: 'haptic', word: 'tap' },
    );
  }
  if (state.tag === 'partial') {
    // Keeps the saved items and goes to done (row 25).
    return to(
      { tag: 'done', ...postContext(state), batchId: state.batchId, at, line: null },
      { type: 'dismiss', batchId: state.batchId },
      { type: 'haptic', word: 'tap' },
    );
  }
  return stay(state);
}

function onBack(state: SaveState, otherTransferRunning: boolean): Transition {
  switch (state.tag) {
    case 'idle':
    case 'firstRun':
      // Back goes to the system (2.7).
      return stay(state);
    case 'done':
      // Back to X after a share, unless another transfer would be left running (2.7).
      if (state.via === 'share' && !otherTransferRunning) return to(state, { type: 'exitApp' });
      return to(HOME, ...leave(state));
    default:
      return to(HOME, ...leave(state));
  }
}

function postContext(state: PostContext): PostContext {
  return {
    post: state.post,
    via: state.via,
    input: state.input,
    mediaIndex: state.mediaIndex,
    selected: state.selected,
    quality: state.quality,
  };
}

function readyFrom(state: PostContext, batch: ReadyState['batch']): ReadyState {
  return { tag: 'ready', ...postContext(state), asking: false, ...(batch ? { batch } : {}) };
}

function activeFrom(state: PostContext, batchId: string, phase: ActivePhase, since: number): ActiveState {
  return { tag: 'active', ...postContext(state), phase, batchId, since, auto: false, autoSaveNotice: false };
}

// --- Helpers the runner and the Dock share -------------------------------------------------------

export function isLink(parsed: ParsedInput): parsed is LinkInput {
  return parsed.kind === 'post' || parsed.kind === 'short_link';
}

/** `idle` drawn as `firstRun` while the Library is empty and `onboarded` is false (2.5), and back. */
export function withFirstRun(state: SaveState, firstRun: boolean): SaveState {
  if (state.tag === 'idle' && firstRun) return { ...state, tag: 'firstRun' };
  if (state.tag === 'firstRun' && !firstRun) return { ...state, tag: 'idle' };
  return state;
}

/** What the input holds in each state: the link from `resolving` to `ready`, empty while a transfer runs and after. */
export function inputText(state: SaveState): string {
  switch (state.tag) {
    case 'typing':
      return state.text;
    case 'resolving':
    case 'failedResolve':
    case 'ready':
    case 'failedTransfer':
    case 'partial':
      return state.input;
    default:
      return '';
  }
}

/** The post on screen, if any: from `ready` to `partial`, or the done post a return kept (4.3). */
export function postOf(state: SaveState): Post | undefined {
  switch (state.tag) {
    case 'ready':
    case 'active':
    case 'done':
    case 'failedTransfer':
    case 'partial':
      return state.post;
    case 'idle':
    case 'firstRun':
      return state.kept?.post;
    default:
      return undefined;
  }
}

/** The batch the Save screen shows, if any. */
export function batchOf(state: SaveState): string | undefined {
  switch (state.tag) {
    case 'active':
    case 'done':
    case 'failedTransfer':
    case 'partial':
      return state.batchId;
    case 'ready':
      return state.batch?.id;
    default:
      return undefined;
  }
}

/**
 * 6.2's paste heuristic: one change that adds 8 or more characters, or adds a newline, is a paste. A pasted post
 * resolves at once; typed text waits for Find post or Go.
 */
export function changeIsPaste(previous: string, next: string): boolean {
  if (next.length - previous.length >= 8) return true;
  const newlines = (text: string) => text.split('\n').length - 1;
  return newlines(next) > newlines(previous);
}

/** All available items, or only item n of a `/video/n` or `/photo/n` link (2.5). Positions are 0-based. */
export function initialSelection(post: Post, mediaIndex?: number): number[] {
  if (mediaIndex !== undefined) {
    const position = post.media.findIndex((media) => media.index === mediaIndex);
    if (position !== -1 && post.media[position]?.available) return [position];
  }
  return post.media.flatMap((media, position) => (media.available ? [position] : []));
}

/** The Settings preference, preselected (6.14). "Ask every time" preselects Best. */
export function initialQuality(preference: QualityPreference): QualityChoice {
  return { all: preference === 'data_saver' ? 'data_saver' : 'best', overrides: {} };
}

export function hasVideo(post: Post, selected: readonly number[]): boolean {
  return selected.some((position) => post.media[position]?.type === 'video');
}

/** The variant a video or GIF saves at; undefined for a photo. */
export function chosenVariant(media: Media, quality: QualityChoice): VideoVariant | undefined {
  if (media.type === 'gif') return media.variant;
  if (media.type === 'photo') return undefined;
  const label = quality.overrides[media.key];
  return (label === undefined ? undefined : findVariant(media, { label })) ?? pickVariant(media, quality.all);
}

/** What downloads.start() takes for the selection: each item with its variant. */
export function selectionsFor(post: Post, selected: readonly number[], quality: QualityChoice): { media: Media; variant?: VideoVariant }[] {
  return selected.flatMap((position) => {
    const media = post.media[position];
    if (!media) return [];
    const variant = chosenVariant(media, quality);
    return [variant ? { media, variant } : { media }];
  });
}

/** Section 5's rule: never two haptics within 150 ms, except `success` and `error`, which always play. */
export function allowHaptic(word: HapticWord, lastPlayedAt: number | undefined, now: number): boolean {
  if (word === 'success' || word === 'error') return true;
  return lastPlayedAt === undefined || now - lastPlayedAt >= HAPTIC_SPACING_MS;
}

/**
 * The one-time line after a save (6.17): the privacy line after the first save from a share, the tip after the
 * first from a paste, a typed link or a deep link. Each shows once ever, and never both in one session.
 */
export function oneTimeLine(
  via: Via,
  flags: { readonly shownSharePrivacyLine: boolean; readonly shownPasteTip: boolean },
  shownThisSession: boolean,
): OneTimeLine | null {
  if (shownThisSession) return null;
  if (via === 'share') return flags.shownSharePrivacyLine ? null : 'privacy';
  return flags.shownPasteTip ? null : 'tip';
}

/** How long the cancel's Undo bar stays (9.6, 6.21), before Android's recommended-timeout adjustment. */
export function undoDurationMs(items: number, screenReader: boolean): number {
  if (screenReader) return 10_000;
  return items > 1 ? 8000 : 5000;
}

/** What loadPost() resolves for the input's link. */
export function loadTarget(input: string): { id: string; mediaIndex?: number } | { shortLink: string } | undefined {
  const parsed = parseInput(input);
  if (parsed.kind === 'post') return parsed.mediaIndex === undefined ? { id: parsed.id } : { id: parsed.id, mediaIndex: parsed.mediaIndex };
  if (parsed.kind === 'short_link') return { shortLink: parsed.url };
  return undefined;
}

// --- Transfers -----------------------------------------------------------------------------------

/** The fields of a DownloadJob (src/core/downloads.ts) a report reads. */
export interface TransferJob {
  readonly status: 'queued' | 'downloading' | 'paused' | 'saving' | 'ready' | 'done' | 'failed' | 'cancelled' | 'interrupted';
  readonly pauseReason?: 'offline' | 'cancel' | 'relaunch';
  readonly stage: 'resolve' | 'download' | 'save';
  readonly error?: { readonly code: EngineErrorCode; readonly message?: string; readonly detail?: string; readonly status?: number };
}

/** No space and no Photos access stop the whole batch, so they never read as partial (8.8). */
const STOPS_BATCH: ReadonlySet<EngineErrorCode> = new Set(['storage_full', 'permission_denied']);

/**
 * How the batch on screen stands, as the Dock tells it apart: the Charge's phases (any item still downloading wins,
 * then an offline pause), a cancel held for Undo, saving, and the three endings (done, partial, failed).
 */
export function transferReport(jobs: readonly TransferJob[]): TransferReport {
  if (jobs.some((job) => job.status === 'queued' || job.status === 'downloading')) return { status: 'downloading' };
  if (jobs.some((job) => job.status === 'paused' && job.pauseReason !== 'cancel')) return { status: 'offline' };
  // A cancel holds every item it can; one already saving finishes meanwhile (9.6).
  if (jobs.some((job) => job.status === 'paused')) return { status: 'held' };
  // A downloaded file waiting to be saved goes on by itself while its post is on screen (9.7).
  if (jobs.some((job) => job.status === 'saving' || job.status === 'ready')) return { status: 'saving' };
  const failed = jobs.filter((job) => job.status === 'failed' || job.status === 'interrupted');
  const saved = jobs.filter((job) => job.status === 'done').length;
  if (failed.length === 0) return { status: saved > 0 ? 'done' : 'cancelled' };
  const stop = failed.find((job) => job.error && STOPS_BATCH.has(job.error.code));
  if (saved > 0 && !stop) {
    return {
      status: 'partial',
      saved,
      failed: failed.length,
      total: jobs.filter((job) => job.status !== 'cancelled').length,
      failedWhile: failed.some((job) => job.stage === 'save') ? 'save' : 'download',
    };
  }
  const error = (stop ?? failed[0])?.error;
  return {
    status: 'failed',
    error: new EngineError(error?.code ?? 'download_failed', error?.message, { detail: error?.detail, status: error?.status }),
  };
}

/** The event a report about `batchId` makes. `done` arrives as DONE once the saving beat has run (4.3). */
export function transferEvent(batchId: string, report: TransferReport, at: number, line: OneTimeLine | null): SaveEvent {
  switch (report.status) {
    case 'downloading':
      return { type: 'RESUMED', batchId, at };
    case 'saving':
      return { type: 'SAVING', batchId, at };
    case 'offline':
      return { type: 'PAUSED', batchId, at };
    case 'held':
    case 'cancelled':
      return { type: 'TRANSFER_CANCELED', batchId, held: report.status === 'held' };
    case 'done':
      return { type: 'DONE', batchId, at, line };
    case 'partial':
      return {
        type: 'PARTIAL',
        batchId,
        saved: report.saved,
        failed: report.failed,
        total: report.total,
        failedWhile: report.failedWhile,
        at,
      };
    case 'failed':
      return { type: 'FAILED', batchId, error: report.error, at };
  }
}
