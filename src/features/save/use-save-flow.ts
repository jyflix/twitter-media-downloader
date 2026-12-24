/**
 * useSaveFlow() runs the Save machine (./machine.ts) against the app. It turns shares, taps, the clipboard, loads and
 * transfers into events, runs the commands each step returns (loads, transfers, haptics, focus moves, announcements,
 * navigation), and gives the Save screen what it draws: the state, dockModel() and the error.
 *
 * - The decisions are in the pure modules: ./machine.ts, ./dock-model.ts and ./progress-announcer.ts. This file only
 *   wires them to the stores and the platform.
 * - The machine's state lives in a module store, not in the screen: the quality sheet reads it (`useSaveState()`) and
 *   sends its picks through `dispatchSave()`. Commands run in the mounted hook, which holds the clipboard suggestion
 *   and the Dock's primary slot; commands dispatched before it mounts wait for it.
 * - What depends on time (stalls, the speed, the time left, the rate-limit countdown) comes from a ticker that runs
 *   only during a transfer or a countdown.
 */
import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { type RefObject, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { AppState, BackHandler, type HostInstance, Keyboard, Linking, Platform, useWindowDimensions } from 'react-native';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

import { copyFor, type Side } from '@/copy';
import { type ClipboardSuggestion, rememberLink, useClipboardSuggestion, writeClipboard } from '@/core/clipboard';
import {
  batchJobs,
  batchOutcome,
  batchProgress,
  batchSpace,
  type CancelCounts,
  type DownloadJob,
  inProgressBatchIds,
  jobProgress,
  jobsOf,
  keptShare,
  shareJob,
  useDownloads,
} from '@/core/downloads';
import { haptics } from '@/core/haptics';
import { useIsOffline } from '@/core/network';
import { loadPost, type PostQuery } from '@/core/posts';
import { openAppSettings } from '@/core/saver';
import { forgetShared, shareText } from '@/core/share';
import { timings } from '@/core/timings';
import { formatInteger } from '@/engine/format';
import type { ErrorAction, ErrorView } from '@/features/errors';
import { hideToast, showToast } from '@/features/toast/store';
import { shareBatch } from '@/features/transfers/actions';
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
  postOf,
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
  withPendingShare,
} from './machine';
import { type AnnouncerState, nextAnnouncement, noteUndo, type ProgressSample, startAnnouncer } from './progress-announcer';
import { showsCopyToast } from './screen/post-menu';

// --- What the hook returns -----------------------------------------------------------------------

/** The batch on screen (from `active` to `partial`, and a cancel in its Undo window). */
export interface SaveTransfer {
  /** Its jobs in selection order. */
  readonly jobs: readonly DownloadJob[];
  /** The whole batch, measured (9.5). */
  readonly snapshot: TransferSnapshot;
}

/** What the Save screen draws and does. */
export interface SaveFlow {
  readonly state: SaveState;
  readonly dock: DockModel;
  /** The latest report of the current load, or of the last one: the skeleton reads whether it is slow (9.3). */
  readonly query: PostQuery | undefined;
  /**
   * The error for the state, with its context: the resolve card with its short-link facts and countdown, the transfer
   * notice, or the inline hint. `dock` already carries its caption, primary and notice; the canvas draws the card.
   */
  readonly error: ErrorView | null;
  readonly transfer: SaveTransfer | undefined;
  /** Attach to the Dock's primary slot: share arrivals and the Paste control move focus there (12.2). */
  readonly primaryRef: RefObject<HostInstance | null>;
  /**
   * Runs a Dock control's action (`DockModel`, its notice and side buttons). `opener`: the control, so focus returns
   * to it when the sheet it opens closes; the primary slot by default.
   */
  run(action: DockAction, opener?: FocusTarget): void;
  /** The SmartInput's `onChangeText`: one change that adds 8 or more characters, or a newline, is a paste (6.2). */
  changeText(text: string): void;
  /** The iOS Paste control's `onPress`. */
  pasteControl(event: Clipboard.PasteEventPayload): void;
  /** Find post, or Go on the keyboard. */
  submit(): void;
  /** The input's ×: Clear link, or Cancel while resolving. */
  clear(): void;
  toggleItem(index: number): void;
  /** The SmartInput's focus: the raw text shows instead of the Link Lift. */
  setInputFocused(focused: boolean): void;
}

// --- The machine's store -------------------------------------------------------------------------

/** The cancel's Undo window (9.6): its toast keeps the one clock (6.21). */
interface UndoWindow {
  readonly batchId: string;
  readonly toastId: number;
}

/** The batch's pace: its ETA samples, and the snapshot the caption and the spoken value read once a second. */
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
  /** The clipboard offer last taken as a newly copied link (2.5). */
  clipboardOffer?: ClipboardSuggestion;
  /** Save is the focused route, with nothing above it. */
  focused: boolean;
  ticker?: ReturnType<typeof setInterval>;
  /** The saving beat's end (4.3). */
  beat?: Timer;
  announcer?: Announcing;
  /** The batch a cancel is holding right now (`holdTransfer()`). */
  holding?: string;
}

const runtime: Runtime = { waiting: [], focused: false };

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
    // Undo, pressing Save again or a new post closed the window: the bar leaves without committing ("Restored" finishes).
    useFlow.setState({ undo: undefined });
    hideToast(undo.toastId);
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
  /** The latest render's Dock context (the clipboard, the transfer, the error). */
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
    case 'saveSmaller':
      saveSmaller(command.batchId);
      break;
    case 'dismiss':
      downloads.dismiss(command.batchId);
      break;
    case 'sizes':
      downloads.learnSizes(command.batchId, command.post);
      break;
    case 'screenBatch':
      downloads.setScreenBatch(command.batchId);
      break;
    case 'openQuality':
      openQualitySheet(state);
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
    case 'exitApp':
      BackHandler.exitApp();
      break;
  }
}

/** Plays a haptic, unless it comes too soon after the last one (`allowHaptic()`). */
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
        // "Slow connection. Still trying…" is said once per load.
        if (query.verySlow && !slowSaid) {
          slowSaid = true;
          if (runtime.focused) announce(copyFor(platformSide()).t('dock.caption.slow'));
        }
        return;
      }
      if (query.status === 'success') {
        dispatchSave({ type: 'RESOLVED', load: at, post: query.post, mediaIndex: query.mediaIndex });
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

function startTransfer({ post, selected, quality, via }: Extract<SaveCommand, { type: 'start' }>): void {
  const batchId = useDownloads.getState().start(post, selectionsFor(post, selected, quality), via === 'share' ? 'share' : 'input');
  if (batchId !== undefined) dispatchSave({ type: 'SAVE', batchId, at: Date.now() });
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

function saveSmaller(batchId: string): void {
  const job = batchJobs(batchId).find((candidate) => candidate.status === 'failed' && candidate.error?.space?.smaller !== undefined);
  const next = job ? useDownloads.getState().saveSmaller(job.id) : undefined;
  if (next !== undefined) dispatchSave({ type: 'SAVE', batchId: next, at: Date.now() });
}

/** The quality sheet (6.14). Its opener was remembered by the tap that opened it. */
function openQualitySheet(state: SaveState): void {
  if (state.tag !== 'ready') return;
  const videos = state.selected.filter((position) => state.post.media[position]?.type === 'video').length;
  router.push({ pathname: '/quality', params: { scope: videos > 1 ? 'batch' : 'post' } });
}

/** An error appeared: its haptic (a card's a moment later, as it fades in, 8.1), and a partial batch's spoken line. */
function errorShown(state: SaveState, side: Side): void {
  const batchId = batchOf(state);
  const jobs = batchId === undefined ? NO_JOBS : batchJobs(batchId);
  const view = errorFor(state, side, errorExtras(state, Date.now(), jobs));
  if (!view) return;
  if (view.haptic) playHaptic(view.haptic, state.tag === 'failedResolve' ? CARD_HAPTIC_DELAY_MS : 0);
  // NoticeRow announces with the same key, so the line is said once.
  const id = noticeId(state);
  if (state.tag === 'partial' && id !== undefined && view.announcement && runtime.focused) announceOnce(id, view.announcement);
}

/**
 * Copy text, for a post of text only: the `tap` haptic, then the clipboard, then "Text copied" where the system shows
 * no confirmation of its own (11.4).
 */
function copyPostText(text: string | undefined): void {
  if (!text?.trim()) return;
  haptics.tap();
  writeClipboard(text)
    .then(() => {
      if (showsCopyToast(Platform.OS, Platform.Version)) showToast({ message: copyFor(platformSide()).t('toast.textCopied') });
    })
    .catch(() => undefined);
}

/** Says "Post ready. {name}. {action}." */
function postReady(state: SaveState, env: Env): void {
  if (state.tag !== 'ready' || !runtime.focused) return;
  const { primary } = dockModel(state, env.side, { ...env.context, error: null });
  const action = primary.kind === 'button' ? (primary.accessibilityLabel ?? primary.label) : '';
  announce(copyFor(env.side).t('a11y.dock.postReady', { name: state.post.author.name, action }));
}

/** The end of a save: the success haptic and "Saved to Photos", together with the Dock's own animation. */
function saved(state: SaveState, side: Side): void {
  if (state.tag !== 'done') return;
  setTimeout(() => {
    playHaptic('success');
    const id = noticeId(state);
    if (id === undefined || !runtime.focused) return;
    // The save's one announcement: the Dock shows no notice for it, and "Saved to Photos" on its row isn't live.
    announceOnce(id, copyFor(side).t('a11y.success.photos'));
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
  // The toast keeps the window's one clock: holding the bar pauses it, Android's "Time to take action"
  // stretches it, and its expiry, a swipe, a replacement or the app leaving commits the cancel.
  const toastId = showToast({
    message,
    undo: {
      accessibilityLabel: t('a11y.toast.undoCancel'),
      run: () => dispatchSave({ type: 'UNDO_CANCEL', at: Date.now() }),
      // The machine plays `start` for it.
      haptic: null,
    },
    commit: () => commitUndo(batchId),
    durationMs: undoDurationMs(items, useA11y.getState().screenReader),
  });
  useFlow.setState({ undo: { batchId, toastId } });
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

/** Follows the store's reports about the batch on screen with events: the machine changes when the Dock's row does. */
function syncTransfer(): void {
  const state = useFlow.getState().machine;
  const batchId = batchOf(state);
  if (batchId === undefined || state.tag === 'done' || batchId === runtime.holding) return;
  const jobs = batchJobs(batchId);
  // The batch left the store: nothing left to follow.
  if (jobs.length === 0) return;
  const report = transferReport(jobs);
  const now = Date.now();
  if (state.tag === 'ready') {
    // Only a cancel in its Undo window is followed: the Undo of a row's cancel resumes it, the store's commit ends it.
    if (!state.batch?.held || report.status === 'held') return;
    const goesOn = report.status === 'downloading' || report.status === 'offline' || report.status === 'saving';
    dispatchSave(goesOn ? transferEvent(batchId, report, now) : { type: 'UNDO_EXPIRED' });
    return;
  }
  if (state.tag !== 'active' && state.tag !== 'failedTransfer' && state.tag !== 'partial') return;
  if (report.status === 'done' && state.tag === 'active') {
    // The saving beat: "Saving to Photos…" shows at least timings.savingMin before the success.
    const due = state.phase === 'saving' ? state.since + timings.savingMin : now + timings.savingMin;
    if (state.phase !== 'saving') dispatchSave({ type: 'SAVING', batchId, at: now });
    if (now < due) {
      clearTimeout(runtime.beat);
      runtime.beat = setTimeout(syncTransfer, due - now);
      return;
    }
  }
  dispatchSave(transferEvent(batchId, report, now));
}

/** The batch facts a failure's notice reads (8.7, 8.8). */
function factsOf(jobs: readonly DownloadJob[]): TransferFacts | undefined {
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
  };
}

const REPOSITORY: string | undefined = (() => {
  const repository: unknown = Constants.expoConfig?.extra?.repository;
  return typeof repository === 'string' ? repository : undefined;
})();

/** errorFor()'s extras: the repository for Known problems, and a failed batch's facts. */
function errorExtras(state: SaveState, now: number, jobs: readonly DownloadJob[]): ErrorExtras {
  const failed = state.tag === 'failedTransfer' || state.tag === 'partial';
  return { now, repository: REPOSITORY, transfer: failed ? factsOf(jobs) : undefined };
}

/** Another transfer than the one on screen is in progress. */
function otherTransferRunning(batchId: string | undefined): boolean {
  return inProgressBatchIds(useDownloads.getState()).some((id) => id !== batchId);
}

// --- The ticker and the progress announcer (9.5, 12.5) -------------------------------------------

/** As often as `trackEta()` takes a sample; it also keeps a stall's caption and the countdown on time. */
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

/** ETA samples every tick; the caption's and the Charge's spoken figures once a second (12.1). */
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

/**
 * Whether progress lines may be spoken (`ProgressSample.gate`). The web can't tell whether a screen reader runs, so it
 * always writes them.
 */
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
  if (via === 'share') forgetShared();
  dispatchSave(shareEvent(text, via, Date.now()));
}

function openUrl(url: string | undefined, inBrowser: boolean): void {
  if (url === undefined) return;
  const opened = inBrowser ? WebBrowser.openBrowserAsync(url) : Linking.openURL(url);
  opened.catch(() => undefined);
}

/** Share, and Share instead (6.17): the file of the batch on screen, saved or refused by Photos. */
function shareOnScreen(): void {
  const batchId = batchOf(useFlow.getState().machine);
  if (batchId !== undefined) shareBatch(batchId);
}

/** An action errorView() chose. The machine plays the haptics of its own events; the rest play here. */
function runErrorAction(action: ErrorAction, offline: boolean): void {
  const tapped = () => {
    if (action.haptic) playHaptic(action.haptic);
  };
  switch (action.id) {
    case 'retry':
    case 'retryItems':
    // While the system can still ask for access, a retry asks again (src/core/saver.ts).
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
    case 'openSettings':
      // Allow access: the system settings. Back with access on, the save runs by itself (src/core/downloads.ts).
      tapped();
      openAppSettings().catch(() => undefined);
      break;
    case 'shareInstead':
      tapped();
      shareOnScreen();
      break;
    // What Retry on a row of the downloads list shows: errorFor() never gives it to the Dock.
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
 * The Save screen's flow (14.5). Mount it once, in the Save route: it takes the share and deep-link params
 * (`shared`, `at`, `via`, 11.9), Android Back while Save is focused, and the clipboard suggestion.
 */
export function useSaveFlow(): SaveFlow {
  const side = platformSide();
  const { shared, at, via } = useLocalSearchParams<{ shared?: string; at?: string; via?: string }>();
  const taken = useFlow((store) => store.share);
  const stored = useFlow((store) => store.machine);
  const load = useFlow((store) => store.load);
  const clock = useFlow((store) => store.clock);
  // 7.2: a share's first frame is its skeleton. Until the layout effect below takes the share, the screen draws the
  // state it leads to, so the canvas never mounts home content first (which would fade the skeleton in on web).
  const pendingShare = shared !== undefined && shareKey(shared, at, via) !== taken ? shareEvent(shared, via, clock) : undefined;
  const state = withPendingShare(stored, pendingShare);
  const pace = useFlow((store) => store.pace);
  const batchId = batchOf(state);
  const jobs = useDownloads(useShallow((downloads) => (batchId === undefined ? NO_JOBS : jobsOf(downloads, batchId))));
  const othersRunning = useDownloads((downloads) => inProgressBatchIds(downloads).some((id) => id !== batchId));
  const offline = useIsOffline();
  const { fontScale } = useWindowDimensions();
  const focused = useIsFocused();
  // Android checks only while Save is in front.
  const clipboard = useClipboardSuggestion(focused);
  const [inputFocused, setInputFocused] = useState(false);
  const primaryRef = useRef<HostInstance>(null);

  // The countdown is measured from the failure at the latest, so it never reads more than the whole wait.
  const now = state.tag === 'failedResolve' ? Math.max(clock, state.failedAt) : clock;
  const error = errorFor(state, side, errorExtras(state, now, jobs));
  const ownPace = pace?.batchId === batchId ? pace : undefined;
  const snapshot = batchId !== undefined && jobs.length > 0 ? measure(jobs, now, ownPace?.eta.shown?.eta) : undefined;
  const loading = state.tag === 'resolving' && load?.at === state.at && load.query.status === 'loading' ? load.query : undefined;
  const context: DockContext = {
    pasteButtonAvailable: Clipboard.isPasteButtonAvailable,
    clipboard: clipboardOffer(clipboard.suggestion),
    otherTransferRunning: othersRunning,
    shareable: shareJob(jobs) !== undefined,
    offline,
    fontScale,
    inputFocused,
    error,
    resolve: loading ? { phase: loading.phase, slow: loading.slow, verySlow: loading.verySlow } : undefined,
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

  // A new suggestion is a newly copied link, which ends a `done` at least 2 s old. Android offers each X link once. iOS
  // knows a link is new only when it changed the clipboard where none was: a link copied over another while the app was
  // away looks like the old one, so `done` waits for its Paste link or a new link.
  const suggestion = clipboard.suggestion;
  useEffect(() => {
    if (!suggestion || suggestion === runtime.clipboardOffer) return;
    runtime.clipboardOffer = suggestion;
    dispatchSave({ type: 'APP_ACTIVE', at: Date.now(), newClipboardLink: true });
  }, [suggestion]);

  // A done state Save showed is told: `pillSummary()` leaves the batch's "Saved…" out from then on (6.20).
  const doneBatch = state.tag === 'done' ? state.batchId : undefined;
  useEffect(() => {
    if (focused && doneBatch !== undefined) useDownloads.getState().markDoneShown(doneBatch);
  }, [focused, doneBatch]);

  useEffect(() => {
    if (!focused || Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => back());
    return () => subscription.remove();
  }, [focused]);

  const run = (action: DockAction, opener?: FocusTarget) => {
    switch (action.type) {
      case 'pasteLink':
        void pasteLink(action.text);
        break;
      case 'findPost':
        dispatchSave({ type: 'SUBMIT', at: Date.now() });
        break;
      case 'save':
        dispatchSave({ type: 'SAVE_PRESSED' });
        break;
      case 'openQuality':
        rememberOpener(opener ?? primaryRef);
        dispatchSave({ type: 'OPEN_QUALITY' });
        break;
      case 'cancel':
        dispatchSave({ type: 'CANCEL', at: Date.now() });
        break;
      case 'backToX':
        back();
        break;
      case 'copyText':
        copyPostText(postOf(state)?.text);
        break;
      case 'shareText': {
        const text = postOf(state)?.text;
        if (text?.trim()) {
          // The share sheet never opens over the keyboard (11.10).
          Keyboard.dismiss();
          shareText(text).catch(() => undefined);
        }
        break;
      }
      case 'share':
        shareOnScreen();
        break;
      case 'dismiss':
        dispatchSave({ type: 'DISMISS', at: Date.now() });
        break;
      case 'dismissSuggestion':
        playHaptic('tap');
        clipboard.dismiss();
        break;
      case 'error':
        runErrorAction(action.action, offline);
        break;
    }
  };

  return {
    state,
    dock,
    query: load?.query,
    error,
    transfer: snapshot && { jobs, snapshot },
    primaryRef,
    run,
    changeText,
    pasteControl: (event) => {
      if (event.type === 'text') dispatchSave({ type: 'PASTE', text: event.text, source: 'control', at: Date.now() });
    },
    submit: () => run({ type: 'findPost' }),
    clear: () => dispatchSave({ type: 'CLEAR' }),
    toggleItem: (index) => dispatchSave({ type: 'TOGGLE_ITEM', index }),
    setInputFocused,
  };
}
