/**
 * useSaveFlow() (docs/DESIGN.md 14.5): the Save machine (./machine.ts) run against the app. It turns shares, taps, the
 * clipboard, loads and transfers into events, runs the commands each step returns (loads, transfers, haptics, focus
 * moves, announcements, navigation), and gives the Save screen what it draws: the state, dockModel() and the error.
 *
 * - The machine's state lives in a module store, not in the screen: the quality sheet reads it (`useSaveState()`) and
 *   sends its picks and its Save through `dispatchSave()`. Commands run in the mounted hook, which holds the clipboard
 *   suggestion and the Dock's primary slot; commands dispatched before it mounts wait for it.
 * - Time-dependent facts (stalls, the speed's 1 s wait, the ETA's stability, the rate-limit countdown) come from a
 *   ticker that runs only while a transfer runs or a countdown shows. The progress announcer (12.5) runs on it too.
 * - Every decision is in the pure modules: reduce(), dockModel(), errorFor(), transferSnapshot(), trackEta() and
 *   nextAnnouncement(). This file only wires them to the stores and the platform.
 */
import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, BackHandler, type HostInstance, Linking, Platform, useWindowDimensions } from 'react-native';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

import { copyFor, type Side } from '@/copy';
import { type ClipboardSuggestion, rememberLink, useClipboardSuggestion } from '@/core/clipboard';
import {
  batchJobs,
  retryableItem,
  batchOutcome,
  batchProgress,
  batchSpace,
  type CancelCounts,
  type DownloadJob,
  inProgressBatchIds,
  jobProgress,
  jobsOf,
  keptShare,
  useDownloads,
} from '@/core/downloads';
import { haptics } from '@/core/haptics';
import { type LibraryItem, libraryBytes, useLibrary } from '@/core/library';
import { useIsOffline } from '@/core/network';
import { loadPost, type PostQuery } from '@/core/posts';
import { openAppSettings } from '@/core/saver';
import { getSettings, useSettings } from '@/core/settings';
import { shareFile } from '@/core/share';
import { timings } from '@/core/timings';
import { formatInteger } from '@/engine/format';
import type { ErrorAction, ErrorView } from '@/features/errors';
import { useA11y } from '@/theme/a11y';
import { announce, announceOnce, type FocusTarget, focusOn, platformSide, rememberOpener } from '@/ui';

import {
  type ClipboardOffer,
  type DockAction,
  type DockContext,
  type DockModel,
  dockModel,
  type ErrorExtras,
  ETA_REFRESH_MS,
  type EtaTrack,
  errorFor,
  noticeId,
  shownLink,
  type TransferFacts,
  type TransferSnapshot,
  trackEta,
  transferSnapshot,
} from './dock-model';
import {
  allowHaptic,
  batchOf,
  CARD_HAPTIC_DELAY_MS,
  changeIsPaste,
  DONE_FEEDBACK_DELAY_MS,
  type HapticWord,
  inputText,
  loadTarget,
  oneTimeLine,
  type QualityChoice,
  reduce,
  type SaveCommand,
  type SaveEvent,
  type SaveState,
  selectionsFor,
  shareEvent,
  shareKey,
  transferEvent,
  transferReport,
  undoDurationMs,
  withFirstRun,
  withPendingShare,
} from './machine';
import { type AnnouncerState, nextAnnouncement, noteUndo, type ProgressSample, startAnnouncer } from './progress-announcer';

// --- What the hook returns -----------------------------------------------------------------------

/** The batch on screen (from `active` to `partial`, and a cancel in its Undo window). */
export interface SaveTransfer {
  readonly batchId: string;
  /** Its jobs in selection order: the PostCard's tiles show each item's own progress (6.10). */
  readonly jobs: readonly DownloadJob[];
  /** The whole batch, measured (9.5). */
  readonly snapshot: TransferSnapshot;
}

/** The cancel's Undo bar (9.6, 6.21), while its window is open. */
export interface UndoOffer {
  /** "Download canceled", "Canceled 3 items", "Canceled 2 items · 2 saved". */
  readonly message: string;
  /** "Undo", and its spoken label "Undo cancel". */
  readonly actionLabel: string;
  readonly actionAccessibilityLabel: string;
  /** What the toast host announces: "{message}. Undo available." (12.2). */
  readonly announcement: string;
  /** The countdown runs from `shownAt` for `durationMs`: 5 s, 8 s for a batch, 10 s with a screen reader, and on Android
   * the system's "Time to take action" (6.21). The window closes by itself when it runs out. */
  readonly shownAt: number;
  readonly durationMs: number;
  /** Undo: the transfer continues from its kept bytes, with the `start` haptic alone (section 5). */
  undo(): void;
  /** The bar was swiped away or replaced: the cancel commits now. */
  commit(): void;
}

/** Everything the Save screen draws and does (2.5, 6.1). */
export interface SaveFlow {
  /** The machine's state; `idle` reads `firstRun` while the Library is empty and onboarding isn't done (2.5). */
  readonly state: SaveState;
  /** What the SaveDock draws, row by row (6.1). */
  readonly dock: DockModel;
  /** The current load's latest report, or the last load's: the PostCard's skeleton and its 4 s / 7 s hints (9.3). */
  readonly query: PostQuery | undefined;
  /**
   * The error for the state, with its context: the resolve card with its short-link facts and countdown, the transfer
   * notice, or the inline hint (section 8). The Dock's rows already carry its caption, primary and notice; the canvas
   * draws the card.
   */
  readonly error: ErrorView | null;
  readonly transfer: SaveTransfer | undefined;
  readonly undo: UndoOffer | undefined;
  /** Attach to the Dock's primary slot: share arrivals, the Paste control and Save another move focus there (12.2). */
  readonly primaryRef: RefObject<HostInstance | null>;
  /**
   * Runs a Dock control's action (`DockModel`, its notice and side buttons). `opener`: the control, so focus returns
   * to it when the sheet or Player it opens closes (12.2); the primary slot by default.
   */
  run(action: DockAction, opener?: FocusTarget): void;
  /** The SmartInput's `onChangeText`: one change that adds 8 or more characters, or a newline, is a paste (6.2). */
  changeText(text: string): void;
  /** The iOS Paste control's `onPress`. */
  pasteControl(event: Clipboard.PasteEventPayload): void;
  /** Paste link (Android, and the iOS fallback): reads the clipboard, or pastes `text` already read (6.3). */
  pasteLink(text?: string): void;
  /** Find post, or Go on the keyboard. */
  submit(): void;
  /** The input's × (Clear link, or Cancel while resolving), and Try another link. */
  clear(): void;
  /** Retry on a resolve error or a transfer; Retry N items on a partial batch. */
  retry(): void;
  /** A failed item's tile or row (6.12, 8.8): retries that item alone. Other items' taps do nothing. */
  retryItem(index: number): void;
  toggleItem(index: number): void;
  selectOnly(index: number): void;
  pickQuality(quality: QualityChoice): void;
  /** The QualityChip, or a long-press on Save: the sheet in `pick` mode (6.14). */
  openQuality(opener?: FocusTarget): void;
  /** The quality sheet closed. */
  qualityClosed(): void;
  /** Save: the Dock's, the sheet footer's, or Magic Tap. "Ask every time" opens the sheet first. */
  save(): void;
  /** Cancel × (9.6). */
  cancel(): void;
  /** Dismiss × on a transfer notice (rows 24 and 25). */
  dismiss(): void;
  /** × on the first auto-save's notice (7.2). */
  dismissNotice(): void;
  /** × on the nudge (iOS) or Not now on the suggestion (Android). */
  dismissSuggestion(): void;
  saveAnother(): void;
  /** Android Back (2.7): true when the Save screen handled it, false to let the system go back. */
  back(): boolean;
  /** The SmartInput's focus: the raw text shows instead of the Link Lift (6.2). */
  setInputFocused(focused: boolean): void;
}

// --- The machine's store -------------------------------------------------------------------------

interface UndoWindow {
  readonly batchId: string;
  readonly message: string;
  readonly durationMs: number;
  readonly shownAt: number;
}

/** The batch's pace (9.5): its ETA samples, and the snapshot the caption and the spoken value read once a second. */
interface Pace {
  readonly batchId: string;
  readonly eta: EtaTrack;
  readonly snapshot: TransferSnapshot;
  readonly at: number;
}

interface FlowStore {
  readonly machine: SaveState;
  /** The latest report of the current load, or of the last one; `at` is the load's id. */
  readonly load?: { readonly at: number; readonly query: PostQuery };
  readonly undo?: UndoWindow;
  /** The ticker's last time: what stalls, the speed's wait and the countdown are measured against. */
  readonly clock: number;
  readonly pace?: Pace;
  /** The share or deep link last taken (`shareKey()`), so a re-render or remount never replays it. */
  readonly share?: string;
}

const useFlow = create<FlowStore>()(() => ({ machine: { tag: 'idle' }, clock: 0 }));

/** The Save machine's state, for the quality sheet: the post, the selection and the quality it shows. */
export function useSaveState(): SaveState {
  return useFlow((store) => store.machine);
}

type Timer = ReturnType<typeof setTimeout>;

const NO_JOBS: DownloadJob[] = [];

/** The progress announcer of the batch on screen (12.5). */
interface Announcing {
  readonly batchId: string;
  state: AnnouncerState;
  /** When the current stall was first seen. */
  stalledSince?: number;
  wake?: Timer;
}

/** What the effects keep between steps. Like the store, it serves the one Save screen. */
interface Runtime {
  execute?: (commands: readonly SaveCommand[], state: SaveState) => void;
  /** Commands from steps taken while no Save screen was mounted. */
  waiting: { readonly commands: readonly SaveCommand[]; readonly state: SaveState }[];
  stopLoad?: () => void;
  lastHapticAt?: number;
  /** A one-time line showed this session (6.17). */
  lineShown: boolean;
  /** The clipboard offer last taken as a newly copied link (2.5). */
  clipboardOffer?: ClipboardSuggestion;
  /** Save is the focused route, with nothing above it. */
  focused: boolean;
  ticker?: ReturnType<typeof setInterval>;
  /** The saving beat's end (4.3). */
  beat?: Timer;
  undoTimer?: Timer;
  announcer?: Announcing;
  /** The batch a cancel is holding right now: pauseBatch() reports each item as it holds it. */
  holding?: string;
}

const runtime: Runtime = { waiting: [], lineShown: false, focused: false };

const events: SaveEvent[] = [];
let draining = false;

/**
 * Sends an event to the Save machine. Events sent while another is handled (by its commands, or by a store they
 * change) wait their turn, so each step sees the state the one before it left.
 */
export function dispatchSave(event: SaveEvent): void {
  events.push(event);
  if (draining) return;
  draining = true;
  try {
    for (let next = events.shift(); next !== undefined; next = events.shift()) step(next);
  } finally {
    draining = false;
  }
}

function step(event: SaveEvent): void {
  const previous = useFlow.getState().machine;
  const { state, commands } = reduce(previous, event);
  if (state === previous && commands.length === 0) return;
  if (state !== previous) useFlow.setState({ machine: state });
  if (commands.length > 0) {
    if (runtime.execute) runtime.execute(commands, state);
    else runtime.waiting.push({ commands, state });
  }
  if (state !== previous) settle(previous, state);
}

/** What follows any change of state: the Undo window, the ticker, the announcer, and the batch's own reports. */
function settle(previous: SaveState, next: SaveState): void {
  const { undo } = useFlow.getState();
  if (undo && !(next.tag === 'ready' && next.batch?.held && next.batch.id === undo.batchId)) {
    clearTimeout(runtime.undoTimer);
    useFlow.setState({ undo: undefined });
  }
  runTicker(next);
  followAnnouncer(previous, next);
  speakProgress(Date.now());
  syncTransfer();
}

/** Starts running commands in the mounted Save screen; returns the function that stops. */
function attach(execute: (commands: readonly SaveCommand[], state: SaveState) => void): () => void {
  runtime.execute = execute;
  for (const { commands, state } of runtime.waiting.splice(0)) execute(commands, state);
  const unsubscribe = useDownloads.subscribe(() => {
    syncTransfer();
    speakProgress(Date.now());
  });
  runTicker(useFlow.getState().machine);
  syncTransfer();
  return () => {
    if (runtime.execute === execute) runtime.execute = undefined;
    unsubscribe();
    clearInterval(runtime.ticker);
    runtime.ticker = undefined;
  };
}

// --- Commands ------------------------------------------------------------------------------------

/** What commands read from the mounted screen. */
interface Env {
  readonly side: Side;
  readonly primary: RefObject<HostInstance | null>;
  readonly dismissSuggestion: () => void;
  /** The latest render's Dock context (settings, the Library, the clipboard). */
  readonly context: DockContext;
}

function runCommand(command: SaveCommand, state: SaveState, env: Env): void {
  const downloads = useDownloads.getState();
  switch (command.type) {
    case 'load':
      startLoad(command.input, command.at, command.rateLimitRetries);
      break;
    case 'stopLoad':
      stopLoad();
      break;
    case 'remember':
      rememberLink(command.link);
      break;
    case 'dismissSuggestion':
      env.dismissSuggestion();
      break;
    case 'haptic':
      playHaptic(command.word, command.delayMs);
      break;
    case 'focusPrimary':
      focusOn(env.primary, { delay: command.delay });
      break;
    case 'start':
      startTransfer(command);
      break;
    case 'hold':
      holdTransfer(command.batchId, env.side);
      break;
    case 'resume':
      downloads.resumeBatch(command.batchId);
      break;
    case 'commitCancel':
      downloads.cancelBatch(command.batchId);
      break;
    case 'retry':
      downloads.retryBatch(command.batchId);
      break;
    case 'retryItem':
      downloads.retryItem(command.batchId, command.mediaKey);
      break;
    case 'saveSmaller':
      saveSmaller(command.batchId);
      break;
    case 'dismiss':
      downloads.dismiss(command.batchId);
      break;
    case 'screenBatch':
      downloads.setScreenBatch(command.batchId);
      break;
    case 'openQuality':
      openQualitySheet(command.mode, state, env);
      break;
    case 'errorShown':
      errorShown(state, env.side);
      break;
    case 'postReady':
      postReady(state, env);
      break;
    case 'saved':
      saved(state, env.side);
      break;
    case 'autoSaveNoticeShown':
      useSettings.getState().set('shownAutoSaveNotice', true);
      break;
    case 'exitApp':
      BackHandler.exitApp();
      break;
  }
}

/** Section 5's spacing: never two haptics within 150 ms, except `success` and `error`. */
function playHaptic(word: HapticWord, delayMs = 0): void {
  const play = () => {
    const now = Date.now();
    if (!allowHaptic(word, runtime.lastHapticAt, now)) return;
    runtime.lastHapticAt = now;
    haptics[word]();
  };
  if (delayMs > 0) setTimeout(play, delayMs);
  else play();
}

function startLoad(input: string, at: number, rateLimitRetries: number): void {
  stopLoad();
  const target = loadTarget(input);
  if (!target) return;
  const shortLink = 'shortLink' in target;
  let phase: 'resolving' | 'fetching' = shortLink ? 'resolving' : 'fetching';
  let slowSaid = false;
  runtime.stopLoad = loadPost(target, {
    rateLimitRetries,
    report: (query) => {
      useFlow.setState({ load: { at, query } });
      if (query.status === 'loading') {
        phase = query.phase;
        // "Slow connection. Still trying…" is said once per load (12.2).
        if (query.verySlow && !slowSaid) {
          slowSaid = true;
          if (runtime.focused) announce(copyFor(platformSide()).t('dock.caption.slow'));
        }
        return;
      }
      const settings = getSettings();
      if (query.status === 'success') {
        dispatchSave({
          type: 'RESOLVED',
          load: at,
          post: query.post,
          mediaIndex: query.mediaIndex,
          preference: settings.quality,
          autoSave: settings.autoSaveOnShare,
        });
        return;
      }
      dispatchSave({
        type: 'RESOLVE_FAILED',
        load: at,
        error: query.error,
        at: Date.now(),
        background: AppState.currentState !== 'active',
        // Still following the short link: a broken short link, not a missing post (8.2).
        shortLink: shortLink ? phase === 'resolving' : undefined,
        retryAt: query.retryAt,
      });
    },
    retry: (reason) => dispatchSave({ type: 'RETRY', at: Date.now(), auto: reason }),
  });
}

function stopLoad(): void {
  runtime.stopLoad?.();
  runtime.stopLoad = undefined;
  useFlow.setState({ load: undefined });
}

function startTransfer({ post, selected, quality, via, auto }: Extract<SaveCommand, { type: 'start' }>): void {
  const batchId = useDownloads.getState().start(post, selectionsFor(post, selected, quality), via === 'share' ? 'share' : 'input');
  if (batchId === undefined) return;
  dispatchSave({ type: 'SAVE', batchId, at: Date.now(), auto, autoSaveNotice: auto && !getSettings().shownAutoSaveNotice });
}

function holdTransfer(batchId: string, side: Side): void {
  // A batch is held one item at a time, and the reports in between read it as still downloading: followed, they
  // would take the cancel back and close its Undo window (syncTransfer).
  runtime.holding = batchId;
  let counts: CancelCounts;
  try {
    counts = useDownloads.getState().pauseBatch(batchId);
  } finally {
    runtime.holding = undefined;
  }
  // Nothing could be held (it was already saving to Photos): the batch reports itself and goes on (syncTransfer).
  if (counts.canceled > 0) openUndo(batchId, counts, side);
}

/** Only a failed item's tap goes to the machine, so a stray tap never moves the Dock (6.12). */
function retryItem(index: number): void {
  const state = useFlow.getState().machine;
  const batchId = batchOf(state);
  const media = 'post' in state ? state.post.media[index] : undefined;
  if (batchId === undefined || !media || !retryableItem(useDownloads.getState(), batchId, media.key)) return;
  dispatchSave({ type: 'RETRY_ITEM', index, at: Date.now() });
}

function saveSmaller(batchId: string): void {
  const job = batchJobs(batchId).find((candidate) => candidate.status === 'failed' && candidate.error?.space?.smaller !== undefined);
  const next = job ? useDownloads.getState().saveSmaller(job.id) : undefined;
  if (next !== undefined) dispatchSave({ type: 'SAVE', batchId: next, at: Date.now(), auto: false, autoSaveNotice: false });
}

function openQualitySheet(mode: 'pick' | 'save', state: SaveState, env: Env): void {
  if (state.tag !== 'ready') return;
  // Save mode is opened by the primary (Choose quality, Save, or an auto-save): focus returns there (12.2).
  if (mode === 'save') rememberOpener(env.primary);
  const videos = state.selected.filter((position) => state.post.media[position]?.type === 'video').length;
  router.push({ pathname: '/quality', params: { scope: videos > 1 ? 'batch' : 'post', mode } });
}

/** A card's haptic at E + 60, a notice's at F (8.1); a partial batch's line (12.2). */
function errorShown(state: SaveState, side: Side): void {
  const batchId = batchOf(state);
  const jobs = batchId === undefined ? NO_JOBS : batchJobs(batchId);
  const view = errorFor(state, side, errorExtras(state, Date.now(), jobs, useLibrary.getState().items));
  if (!view) return;
  if (view.haptic) playHaptic(view.haptic, state.tag === 'failedResolve' ? CARD_HAPTIC_DELAY_MS : 0);
  // NoticeRow announces with the same key, so the line is said once.
  const id = noticeId(state);
  if (state.tag === 'partial' && id !== undefined && view.announcement && runtime.focused) announceOnce(id, view.announcement);
}

/** R: "Post ready. {name}. {action}." (12.2). */
function postReady(state: SaveState, env: Env): void {
  if (state.tag !== 'ready' || !runtime.focused) return;
  const { primary } = dockModel(state, env.side, { ...env.context, error: null });
  const action = primary.kind === 'button' ? (primary.accessibilityLabel ?? primary.label) : '';
  announce(copyFor(env.side).t('a11y.dock.postReady', { name: state.post.author.name, action }));
}

/** D: onboarding and the one-time line are done; at D + 180 the success haptic and "Saved to Photos" (4.3, 6.17). */
function saved(state: SaveState, side: Side): void {
  if (state.tag !== 'done') return;
  const settings = useSettings.getState();
  if (!settings.onboarded) settings.set('onboarded', true);
  if (state.line !== null) {
    runtime.lineShown = true;
    settings.set(state.line === 'privacy' ? 'shownSharePrivacyLine' : 'shownPasteTip', true);
  }
  setTimeout(() => {
    playHaptic('success');
    const id = noticeId(state);
    if (id === undefined || !runtime.focused) return;
    const { t } = copyFor(side);
    const toPhotos = measure(batchJobs(state.batchId), Date.now()).savedToPhotos;
    // NoticeRow announces the success notice with the same key, so it's said once.
    announceOnce(id, toPhotos ? t('a11y.success.photos') : t('a11y.success.library'));
  }, DONE_FEEDBACK_DELAY_MS);
}

// --- The Undo window (9.6, 6.21) -----------------------------------------------------------------

function openUndo(batchId: string, counts: CancelCounts, side: Side): void {
  const { t, tp } = copyFor(side);
  const items = batchJobs(batchId).filter((job) => job.status !== 'cancelled').length;
  let message: string;
  if (items <= 1) message = t('toast.downloadCanceled');
  else if (counts.saved > 0) message = tp('toast.canceledItemsSaved', counts.canceled, { saved: formatInteger(counts.saved) });
  else message = tp('toast.canceledItems', counts.canceled);
  const durationMs = undoDurationMs(items, useA11y.getState().screenReader);
  const shownAt = Date.now();
  useFlow.setState({ undo: { batchId, message, durationMs, shownAt } });
  closeUndoAt(batchId, shownAt + durationMs);
  if (Platform.OS !== 'android') return;
  // Android's "Time to take action" setting (6.21).
  AccessibilityInfo.getRecommendedTimeoutMillis(durationMs)
    .then((recommended) => {
      const current = useFlow.getState().undo;
      if (current?.batchId !== batchId || current.shownAt !== shownAt || recommended === durationMs) return;
      useFlow.setState({ undo: { ...current, durationMs: recommended } });
      closeUndoAt(batchId, shownAt + recommended);
    })
    .catch(() => undefined);
}

function closeUndoAt(batchId: string, at: number): void {
  clearTimeout(runtime.undoTimer);
  runtime.undoTimer = setTimeout(() => commitUndo(batchId), Math.max(0, at - Date.now()));
}

/** The window ends: the cancel commits, unless it was already undone or committed. */
function commitUndo(batchId: string): void {
  const state = useFlow.getState().machine;
  if (state.tag === 'ready' && state.batch?.held && state.batch.id === batchId) dispatchSave({ type: 'UNDO_EXPIRED' });
}

// --- The batch on screen -------------------------------------------------------------------------

function measure(jobs: readonly DownloadJob[], now: number, eta?: number): TransferSnapshot {
  return transferSnapshot(jobs, { now, stallMs: timings.stall, speedAfterMs: timings.speedAfter, eta });
}

/** Follows the store's reports about the batch on screen with events (2.5): the machine changes when the Dock's row does. */
function syncTransfer(): void {
  const state = useFlow.getState().machine;
  const batchId = batchOf(state);
  if (batchId === undefined || state.tag === 'done' || batchId === runtime.holding) return;
  const jobs = batchJobs(batchId);
  // Cleared from the Transfers sheet: nothing left to follow.
  if (jobs.length === 0) return;
  const report = transferReport(jobs);
  const now = Date.now();
  if (state.tag === 'ready') {
    // Only a cancel in its Undo window is followed: Undo from Transfers resumes it, the store's commit ends it.
    if (!state.batch?.held || report.status === 'held') return;
    const goesOn = report.status === 'downloading' || report.status === 'offline' || report.status === 'saving';
    dispatchSave(goesOn ? transferEvent(batchId, report, now, null) : { type: 'UNDO_EXPIRED' });
    return;
  }
  if (state.tag !== 'active' && state.tag !== 'failedTransfer' && state.tag !== 'partial') return;
  const line = report.status === 'done' ? oneTimeLine(state.via, getSettings(), runtime.lineShown) : null;
  if (report.status === 'done' && state.tag === 'active') {
    // The saving beat (4.3): "Saving to Photos…" shows at least timings.savingMin before the success.
    const due = state.phase === 'saving' ? state.since + timings.savingMin : now + timings.savingMin;
    if (state.phase !== 'saving') dispatchSave({ type: 'SAVING', batchId, at: now });
    if (now < due) {
      clearTimeout(runtime.beat);
      runtime.beat = setTimeout(syncTransfer, due - now);
      return;
    }
  }
  dispatchSave(transferEvent(batchId, report, now, line));
}

/** The batch facts a failure's notice reads (8.7, 8.8). */
function factsOf(jobs: readonly DownloadJob[], items: LibraryItem[]): TransferFacts | undefined {
  const counted = jobs.filter((job) => job.status !== 'cancelled');
  if (counted.length === 0) return undefined;
  const outcome = batchOutcome(counted);
  const single = counted.length === 1 ? counted[0] : undefined;
  return {
    count: counted.length,
    saved: outcome.saved,
    failed: outcome.failed,
    total: outcome.total,
    failedWhile: outcome.failedWhile,
    media: single?.media.type,
    received: counted.reduce((sum, job) => sum + job.bytesWritten, 0),
    progress: single ? jobProgress(single) : batchProgress(counted),
    kept: single ? keptShare(single) : undefined,
    space: single ? single.error?.space : batchSpace(counted),
    libraryBytes: libraryBytes(items),
  };
}

const REPOSITORY: string | undefined = (() => {
  const repository: unknown = Constants.expoConfig?.extra?.repository;
  return typeof repository === 'string' ? repository : undefined;
})();

/** errorFor()'s extras: the repository for Known problems, and a failed batch's facts. */
function errorExtras(state: SaveState, now: number, jobs: readonly DownloadJob[], items: LibraryItem[]): ErrorExtras {
  const failed = state.tag === 'failedTransfer' || state.tag === 'partial';
  return { now, repository: REPOSITORY, transfer: failed ? factsOf(jobs, items) : undefined };
}

/** Another transfer than the one on screen is in progress (rows 21–22, 2.7). */
function otherTransferRunning(batchId: string | undefined): boolean {
  return inProgressBatchIds(useDownloads.getState()).some((id) => id !== batchId);
}

// --- The ticker and the progress announcer (9.5, 12.5) -------------------------------------------

/** Half the ETA's sample spacing would be enough; this also keeps a stall's caption and the countdown on time. */
const TICK_MS = 500;

function runTicker(state: SaveState): void {
  const needed = state.tag === 'active' || (state.tag === 'failedResolve' && state.retryAt !== undefined);
  if (!needed) {
    clearInterval(runtime.ticker);
    runtime.ticker = undefined;
    return;
  }
  if (runtime.ticker !== undefined) return;
  runtime.ticker = setInterval(tick, TICK_MS);
  tick();
}

function tick(): void {
  const now = Date.now();
  const { machine, pace } = useFlow.getState();
  useFlow.setState({ clock: now, pace: machine.tag === 'active' ? paceOf(machine.batchId, pace, now) : pace });
  speakProgress(now);
}

/** ETA samples every tick; the caption's and the Charge's spoken figures once a second (9.5, 12.1). */
function paceOf(batchId: string, previous: Pace | undefined, now: number): Pace {
  const raw = measure(batchJobs(batchId), now);
  const same = previous?.batchId === batchId ? previous : undefined;
  const eta = trackEta(same?.eta, raw.rawEta, now);
  if (same && now - same.at < ETA_REFRESH_MS) return { ...same, eta };
  return { batchId, eta, at: now, snapshot: { ...raw, eta: raw.stalled ? undefined : eta.shown?.eta } };
}

function followAnnouncer(previous: SaveState, next: SaveState): void {
  if (next.tag !== 'active') return;
  const run = runtime.announcer;
  if (!run || run.batchId !== next.batchId || run.state.ended) {
    if (run) clearTimeout(run.wake);
    runtime.announcer = { batchId: next.batchId, state: startAnnouncer(next.since) };
  } else if (previous.tag === 'ready' && previous.batch?.held) {
    // The Undo of a cancel: "Download resumed" (12.5, rule 6).
    run.state = noteUndo(run.state, next.since);
  }
}

function speakProgress(now: number): void {
  const run = runtime.announcer;
  if (!run) return;
  const machine = useFlow.getState().machine;
  const snapshot = measure(batchJobs(run.batchId), now);
  run.stalledSince = snapshot.stalled ? (run.stalledSince ?? now) : undefined;
  const step = nextAnnouncement(run.state, {
    now,
    phase: announcedPhase(machine, run.batchId),
    fraction: snapshot.fraction,
    bytes: snapshot.received,
    stalledSince: run.stalledSince,
    saved: snapshot.saved,
    total: snapshot.count,
    kind: snapshot.count > 1 ? 'items' : (snapshot.media ?? 'video'),
    savingTo: getSettings().saveToPhotos ? 'photos' : 'library',
    side: platformSide(),
    gate: announcerGate(),
  });
  run.state = step.state;
  if (step.message) announce(step.message);
  clearTimeout(run.wake);
  run.wake = step.wakeAt === null ? undefined : setTimeout(() => speakProgress(Date.now()), Math.max(0, step.wakeAt - now));
  if (step.state.ended) runtime.announcer = undefined;
}

function announcedPhase(state: SaveState, batchId: string): ProgressSample['phase'] {
  if (state.tag === 'active' && state.batchId === batchId) return state.phase === 'paused' ? 'offline' : state.phase;
  if (state.tag === 'ready' && state.batch?.held && state.batch.id === batchId) return 'held';
  return 'ended';
}

/** 12.5's gate: a screen reader runs (the web preview always writes, 12.2), the app is active, and Save is in front. */
function announcerGate(): boolean {
  const reader = Platform.OS === 'web' || useA11y.getState().screenReader;
  return reader && AppState.currentState === 'active' && runtime.focused;
}

// --- Taps ----------------------------------------------------------------------------------------

function changeText(next: string): void {
  const previous = inputText(useFlow.getState().machine);
  if (changeIsPaste(previous, next)) dispatchSave({ type: 'PASTE', text: next, source: 'field', at: Date.now() });
  else dispatchSave({ type: 'TYPE', text: next });
}

/** Paste link: the text the suggestion already read, or the clipboard now (6.3, 8.6). */
async function pasteLink(text?: string): Promise<void> {
  if (text !== undefined) {
    dispatchSave({ type: 'PASTE', text, source: 'clipboard', at: Date.now() });
    return;
  }
  let read: string;
  try {
    read = await Clipboard.getStringAsync();
  } catch {
    dispatchSave({ type: 'PASTE_FAILED' });
    return;
  }
  // As much as the clipboard check reads (src/core/clipboard.ts).
  dispatchSave({ type: 'PASTE', text: read.slice(0, 4000), source: 'clipboard', at: Date.now() });
}

function back(): boolean {
  const state = useFlow.getState().machine;
  const event: SaveEvent = { type: 'BACK', otherTransferRunning: otherTransferRunning(batchOf(state)) };
  const { state: next, commands } = reduce(state, event);
  // `idle` leaves Back to the system (2.7).
  if (next === state && commands.length === 0) return false;
  dispatchSave(event);
  return true;
}

/** A share (`via=share`) or a deep link to Save (11.9), once per navigation: `at` tells two shares of one link apart. */
function receiveShare(text: string, at: string | undefined, via: string | undefined): void {
  const key = shareKey(text, at, via);
  if (useFlow.getState().share === key) return;
  useFlow.setState({ share: key });
  dispatchSave(shareEvent(text, via, Date.now()));
}

function openUrl(url: string | undefined, inBrowser: boolean): void {
  if (url === undefined) return;
  const opened = inBrowser ? WebBrowser.openBrowserAsync(url) : Linking.openURL(url);
  opened.catch(() => undefined);
}

function shareItem(itemId: string): void {
  const item = useLibrary.getState().items.find((entry) => entry.id === itemId);
  if (item?.fileUri) shareFile(item.fileUri, item.type).catch(() => undefined);
}

/** Share instead (8.7): the downloaded file Photos refused. */
function shareRefusedFile(): void {
  const batchId = batchOf(useFlow.getState().machine);
  const job =
    batchId === undefined ? undefined : batchJobs(batchId).find((candidate) => candidate.status === 'failed' && candidate.fileUri);
  if (job?.fileUri) shareFile(job.fileUri, job.media.type).catch(() => undefined);
}

/** An action errorView() chose (section 8). The machine plays the haptics of its own events; the rest play here. */
function runErrorAction(action: ErrorAction, opener: FocusTarget, offline: boolean): void {
  const tapped = () => {
    if (action.haptic) playHaptic(action.haptic);
  };
  switch (action.id) {
    case 'retry':
    case 'retryItems':
    // A save that Photos refused asks again when it runs again (src/core/saver.ts).
    case 'allowAccess':
      dispatchSave({ type: 'RETRY', at: Date.now(), offline });
      break;
    case 'dismiss':
      dispatchSave({ type: 'DISMISS', at: Date.now() });
      break;
    case 'saveSmaller':
      dispatchSave({ type: 'SAVE_SMALLER' });
      break;
    case 'tryAnotherLink':
      tapped();
      dispatchSave({ type: 'CLEAR' });
      break;
    case 'pasteControl':
    case 'pasteLink':
      tapped();
      void pasteLink();
      break;
    case 'openInX':
      tapped();
      openUrl(action.url, false);
      break;
    case 'checkUpdates':
    case 'knownProblems':
      tapped();
      openUrl(action.url, true);
      break;
    case 'howToSave':
      tapped();
      rememberOpener(opener);
      router.push('/share-help');
      break;
    case 'openSettings':
      tapped();
      openAppSettings().catch(() => undefined);
      break;
    case 'manageStorage':
      tapped();
      router.push('/settings/storage');
      break;
    case 'shareInstead':
      tapped();
      shareRefusedFile();
      break;
    // The Library's, the Player's and the Transfers sheet's: errorFor() never gives them to the Save screen.
    case 'retryLoad':
    case 'downloadAgain':
    case 'showToast':
      break;
  }
}

function clipboardOffer(suggestion: ClipboardSuggestion | undefined): ClipboardOffer {
  if (suggestion?.kind === 'paste') return { kind: 'paste' };
  if (suggestion?.kind === 'link') return { kind: 'link', link: shownLink(suggestion.input.url), text: suggestion.text };
  return { kind: 'none' };
}

// --- The hook ------------------------------------------------------------------------------------

/**
 * The Save screen's flow (2.5, 14.5). Mount it once, in the Save route: it takes the share and deep-link params
 * (`shared`, `at`, `via`, 11.9), Android Back while Save is focused, and the clipboard suggestion.
 */
export function useSaveFlow(): SaveFlow {
  const side = platformSide();
  const { shared, at, via } = useLocalSearchParams<{ shared?: string; at?: string; via?: string }>();
  const taken = useFlow((store) => store.share);
  const stored = useFlow((store) => store.machine);
  const load = useFlow((store) => store.load);
  const undoWindow = useFlow((store) => store.undo);
  const clock = useFlow((store) => store.clock);
  // 7.2: a share's first frame is its skeleton. Until the layout effect below takes the share, the screen draws the
  // state it leads to, so the canvas never mounts home content first (which would fade the skeleton in on web).
  const pendingShare = shared !== undefined && shareKey(shared, at, via) !== taken ? shareEvent(shared, via, clock) : undefined;
  const machine = withPendingShare(stored, pendingShare);
  const pace = useFlow((store) => store.pace);
  const quality = useSettings((settings) => settings.quality);
  const saveToPhotos = useSettings((settings) => settings.saveToPhotos);
  const onboarded = useSettings((settings) => settings.onboarded);
  const items = useLibrary((library) => library.items);
  const libraryLoaded = useLibrary((library) => library.hydrated);
  const batchId = batchOf(machine);
  const jobs = useDownloads(useShallow((downloads) => (batchId === undefined ? NO_JOBS : jobsOf(downloads, batchId))));
  const othersRunning = useDownloads((downloads) => inProgressBatchIds(downloads).some((id) => id !== batchId));
  const offline = useIsOffline();
  const { fontScale } = useWindowDimensions();
  const focused = useIsFocused();
  // Android checks only while Save is in front (11.4).
  const clipboard = useClipboardSuggestion(focused);
  const [inputFocused, setInputFocused] = useState(false);
  const primaryRef = useRef<HostInstance>(null);

  const state = withFirstRun(machine, libraryLoaded && items.length === 0 && !onboarded);
  // The countdown is measured from the failure at the latest, so it never reads more than the whole wait.
  const now = machine.tag === 'failedResolve' ? Math.max(clock, machine.failedAt) : clock;
  const error = errorFor(state, side, errorExtras(state, now, jobs, items));
  const ownPace = pace?.batchId === batchId ? pace : undefined;
  const snapshot = batchId !== undefined && jobs.length > 0 ? measure(jobs, now, ownPace?.eta.shown?.eta) : undefined;
  const loading = machine.tag === 'resolving' && load?.at === machine.at && load.query.status === 'loading' ? load.query : undefined;
  const context: DockContext = {
    pasteButtonAvailable: Clipboard.isPasteButtonAvailable,
    clipboard: clipboardOffer(clipboard.suggestion),
    // useClipboardSuggestion() drops the nudge once dismissed, until something new is copied.
    nudgeDismissed: false,
    otherTransferRunning: othersRunning,
    saveToPhotos,
    qualityPreference: quality,
    offline,
    fontScale,
    inputFocused,
    error,
    resolve: loading ? { phase: loading.phase, slow: loading.slow, verySlow: loading.verySlow } : undefined,
    library: items,
    transfer: snapshot,
    transferEachSecond: ownPace?.snapshot,
  };
  const dock = dockModel(state, side, context);

  // Focus first: the commands attach() runs may announce.
  useEffect(() => {
    runtime.focused = focused;
  }, [focused]);

  const execute = useEffectEvent((commands: readonly SaveCommand[], after: SaveState) => {
    const env: Env = { side, primary: primaryRef, dismissSuggestion: clipboard.dismiss, context };
    for (const command of commands) runCommand(command, after, env);
  });
  useEffect(() => attach((commands, after) => execute(commands, after)), []);

  // Taken before the paint. On the first mount attach() hasn't run yet: the share's commands wait for it, in order.
  useLayoutEffect(() => {
    if (shared) receiveShare(shared, at, via);
  }, [shared, at, via]);

  // A new suggestion is a newly copied link, which ends a `done` at least 2 s old (2.5). Android offers each X link
  // once. iOS knows a link is new only when it changed the clipboard where none was (11.4): a link copied over
  // another while the app was away looks like the old one, so `done` waits for Save another or a new link.
  const suggestion = clipboard.suggestion;
  useEffect(() => {
    if (!suggestion || suggestion === runtime.clipboardOffer) return;
    runtime.clipboardOffer = suggestion;
    dispatchSave({ type: 'APP_ACTIVE', at: Date.now(), newClipboardLink: true });
  }, [suggestion]);

  useEffect(() => {
    if (!focused || Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => back());
    return () => subscription.remove();
  }, [focused]);

  const { t } = copyFor(side);
  const undo: UndoOffer | undefined = undoWindow
    ? {
        message: undoWindow.message,
        actionLabel: t('toast.undo'),
        actionAccessibilityLabel: t('a11y.toast.undoCancel'),
        announcement: t('a11y.toast.undoAvailable', { message: undoWindow.message }),
        shownAt: undoWindow.shownAt,
        durationMs: undoWindow.durationMs,
        undo: () => dispatchSave({ type: 'UNDO_CANCEL', at: Date.now() }),
        commit: () => commitUndo(undoWindow.batchId),
      }
    : undefined;

  const opens = (opener: FocusTarget | undefined) => rememberOpener(opener ?? primaryRef);
  const run = (action: DockAction, opener?: FocusTarget) => {
    switch (action.type) {
      case 'pasteLink':
        void pasteLink(action.text);
        break;
      case 'findPost':
        dispatchSave({ type: 'SUBMIT', at: Date.now() });
        break;
      case 'save':
        dispatchSave({ type: 'SAVE_PRESSED', ask: quality === 'ask' });
        break;
      case 'chooseQuality':
        dispatchSave({ type: 'OPEN_QUALITY', mode: 'save' });
        break;
      case 'openQuality':
        opens(opener);
        dispatchSave({ type: 'OPEN_QUALITY', mode: 'pick' });
        break;
      case 'cancel':
        dispatchSave({ type: 'CANCEL', at: Date.now() });
        break;
      case 'saveAnother':
        dispatchSave({ type: 'SAVE_ANOTHER' });
        break;
      case 'backToX':
        back();
        break;
      case 'play':
      case 'playSaved':
        opens(opener);
        router.push({ pathname: '/player/[id]', params: { id: action.itemId } });
        break;
      case 'share':
        shareItem(action.itemId);
        break;
      case 'dismiss':
        dispatchSave({ type: 'DISMISS', at: Date.now() });
        break;
      case 'dismissNotice':
        dispatchSave({ type: 'DISMISS_NOTICE' });
        break;
      case 'dismissSuggestion':
        // A notice's × (section 5).
        playHaptic('tap');
        clipboard.dismiss();
        break;
      case 'openLibrary':
        router.navigate({ pathname: '/library', params: action.itemId === undefined ? {} : { highlight: action.itemId } });
        break;
      case 'error':
        runErrorAction(action.action, opener ?? primaryRef, offline);
        break;
    }
  };

  return {
    state,
    dock,
    query: load?.query,
    error,
    transfer: batchId !== undefined && snapshot ? { batchId, jobs, snapshot } : undefined,
    undo,
    primaryRef,
    run,
    changeText,
    pasteControl: (event) => {
      if (event.type === 'text') dispatchSave({ type: 'PASTE', text: event.text, source: 'control', at: Date.now() });
    },
    pasteLink: (text) => {
      void pasteLink(text);
    },
    submit: () => run({ type: 'findPost' }),
    clear: () => dispatchSave({ type: 'CLEAR' }),
    retry: () => dispatchSave({ type: 'RETRY', at: Date.now(), offline }),
    retryItem: (index) => retryItem(index),
    toggleItem: (index) => dispatchSave({ type: 'TOGGLE_ITEM', index }),
    selectOnly: (index) => dispatchSave({ type: 'SELECT_ONLY', index }),
    pickQuality: (choice) => dispatchSave({ type: 'PICK_QUALITY', quality: choice }),
    openQuality: (opener) => run({ type: 'openQuality' }, opener),
    qualityClosed: () => dispatchSave({ type: 'QUALITY_CLOSED' }),
    save: () => run({ type: 'save' }),
    cancel: () => run({ type: 'cancel' }),
    dismiss: () => run({ type: 'dismiss' }),
    dismissNotice: () => run({ type: 'dismissNotice' }),
    dismissSuggestion: () => run({ type: 'dismissSuggestion' }),
    saveAnother: () => run({ type: 'saveAnother' }),
    back,
    setInputFocused,
  };
}
