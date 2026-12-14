/**
 * The toast and Undo bar (docs/DESIGN.md 6.21, 4.3, 9.6, 8.10). One toast shows at a time, app-wide. Every
 * `<ToastHost>` draws it while its screen is focused, so a toast shown in the Transfers sheet stays on the screen
 * under it once the sheet closes.
 *
 * - `showToast()` replaces the toast showing; a replaced toast's deferred work commits first.
 * - A toast with Undo or an action counts down 5 s (8 s for `bulk`, 10 s with a screen reader); one without an action
 *   stays 2.5 s. On Android the system's "Time to take action" stretches every duration.
 * - `commit` (the deferred destructive work) runs once: when the toast expires, is replaced, is swiped away, or the
 *   app goes to the background. Undo never commits: it restores, and "Restored" holds 1.2 s.
 * - `holdToast()`: press-and-hold and keyboard focus pause the countdown, which resumes from where it stopped.
 *
 * The timers live here, not in a component, so a toast keeps counting while no host shows it (a sheet closing).
 */
import { AccessibilityInfo, AppState, type NativeEventSubscription, Platform } from 'react-native';
import { create } from 'zustand';

import { t } from '@/copy';
import { haptics } from '@/core/haptics';
import { useA11y } from '@/theme/a11y';
import type { IconName } from '@/ui';
import { announce } from '@/ui/a11y/announce';

import { spoken } from './spoken';
import {
  type Countdown,
  isRunning,
  pauseCountdown,
  RESTORED_HOLD_MS,
  remainingMs,
  resumeCountdown,
  startCountdown,
  type ToastWeight,
  toastDurationMs,
  withDuration,
} from './timing';

type HapticWord = keyof typeof haptics;

export interface ToastAction {
  /** "Open Settings", "Share instead". */
  readonly label: string;
  readonly accessibilityLabel?: string;
  readonly run: () => void;
  /** Plays on press. Default `tap` (section 5); null when `run` plays its own. */
  readonly haptic?: HapticWord | null;
}

export interface ToastUndo {
  /** "Undo delete", "Undo cancel" (6.21). */
  readonly accessibilityLabel: string;
  /** Restores the previous state exactly. */
  readonly run: () => void;
  /** Plays on press. Default `tap`; null when `run` plays its own (the Undo of a cancel plays `start`). */
  readonly haptic?: HapticWord | null;
}

export interface ToastOptions {
  /** "Deleted 3 items", "Canceled 2 items · 2 saved". */
  readonly message: string;
  /** The optional 20 pt icon. */
  readonly icon?: IconName;
  /** The Undo action. A toast has Undo or one `action`, not both. */
  readonly undo?: ToastUndo;
  readonly action?: ToastAction;
  /** The deferred work: runs when the toast expires, is replaced, swiped away, or the app goes to the background. */
  readonly commit?: () => void;
  /** Default `single`. */
  readonly weight?: ToastWeight;
  /** The duration, when the caller keeps the window's clock (the Save flow's Undo); else from 6.21. */
  readonly durationMs?: number;
  /** When the countdown started, when the caller's window opened earlier. Default now. */
  readonly startedAt?: number;
  /** What `announce()` says. Default the message as spoken, or "{message}. Undo available." with Undo (12.2). */
  readonly announcement?: string;
  /** Plays when the toast appears: the `warning` or `error` of an 8.9 toast. */
  readonly haptic?: HapticWord;
}

/** What a ToastHost draws. */
export interface ToastView {
  readonly id: number;
  readonly message: string;
  readonly icon?: IconName;
  /** The bar's one button: Undo, or the toast's action. Gone once "Restored" shows. */
  readonly action?: { readonly label: string; readonly accessibilityLabel: string; readonly undo: boolean };
  /** Undo ran: "Restored" shows, with no action and no line, until it exits. */
  readonly restored: boolean;
  /** The 2 pt line drains with it while the toast has an action. */
  readonly countdown: Countdown;
}

export interface ToastState {
  readonly toast?: ToastView;
}

/** What pauses the countdown. */
export type ToastHold = 'press' | 'focus';

export const useToast = create<ToastState>()(() => ({}));

interface Live {
  readonly id: number;
  readonly options: ToastOptions;
  readonly holds: Set<ToastHold>;
  timer?: ReturnType<typeof setTimeout>;
}

let live: Live | undefined;
let sequence = 0;
let background: NativeEventSubscription | undefined;

/** Shows a toast in place of the one showing, which commits. Returns its id, for the other calls. */
export function showToast(options: ToastOptions): number {
  release(true);
  sequence += 1;
  const id = sequence;
  const now = Date.now();
  const actionable = options.undo !== undefined || options.action !== undefined;
  const durationMs =
    options.durationMs ?? toastDurationMs({ action: actionable, weight: options.weight, screenReader: useA11y.getState().screenReader });
  live = { id, options, holds: new Set() };
  useToast.setState({
    toast: {
      id,
      message: options.message,
      icon: options.icon,
      action: actionOf(options),
      restored: false,
      countdown: startCountdown(durationMs, options.startedAt ?? now),
    },
  });
  schedule(id);
  followBackground();
  if (options.haptic) haptics[options.haptic]();
  const heard = spoken(options.message);
  announce(options.announcement ?? (options.undo ? t('a11y.toast.undoAvailable', { message: heard }) : heard));
  if (Platform.OS === 'android') stretch(id, durationMs);
  return id;
}

/** Undo: restores, shows "Restored" for 1.2 s, and never commits. */
export function undoToast(id: number): void {
  const current = live;
  const toast = useToast.getState().toast;
  const undo = current?.options.undo;
  if (!current || current.id !== id || !undo || toast?.id !== id || toast.restored) return;
  clearTimeout(current.timer);
  play(undo.haptic);
  // "Restored" first: a caller whose `run` closes its window (`hideToast()`, the Save flow) leaves it to finish.
  const restored = t('toast.restored');
  useToast.setState({ toast: { ...toast, message: restored, icon: undefined, action: undefined, restored: true } });
  undo.run();
  announce(restored);
  current.timer = setTimeout(() => {
    if (live?.id !== id) return;
    live = undefined;
    useToast.setState({ toast: undefined });
  }, RESTORED_HOLD_MS);
}

/** The toast's own action ("Open Settings"): runs it, then the toast leaves, committing anything it deferred. */
export function runToastAction(id: number): void {
  const action = live?.id === id ? live.options.action : undefined;
  if (!action) return;
  play(action.haptic);
  leave(id, true);
  action.run();
}

/** A swipe down or sideways: the toast leaves and commits (6.21). */
export function dismissToast(id: number): void {
  leave(id, true);
}

/**
 * The toast leaves without committing: its caller ended the window itself (Save again acted as Undo, or the Save
 * flow's window closed). "Restored" finishes on its own.
 */
export function hideToast(id: number): void {
  if (useToast.getState().toast?.restored) return;
  leave(id, false);
}

/** Pauses the countdown while anything holds it; it resumes from where it stopped once nothing does. */
export function holdToast(id: number, hold: ToastHold, held: boolean): void {
  const current = live;
  const toast = useToast.getState().toast;
  if (!current || current.id !== id || toast?.id !== id || toast.restored) return;
  const was = current.holds.size > 0;
  if (held) current.holds.add(hold);
  else current.holds.delete(hold);
  const is = current.holds.size > 0;
  if (was === is) return;
  const now = Date.now();
  useToast.setState({ toast: { ...toast, countdown: is ? pauseCountdown(toast.countdown, now) : resumeCountdown(toast.countdown, now) } });
  if (is) clearTimeout(current.timer);
  else schedule(id);
}

function actionOf(options: ToastOptions): ToastView['action'] {
  if (options.undo) return { label: t('toast.undo'), accessibilityLabel: options.undo.accessibilityLabel, undo: true };
  if (options.action) {
    const { label, accessibilityLabel = label } = options.action;
    return { label, accessibilityLabel, undo: false };
  }
  return undefined;
}

function play(haptic: HapticWord | null | undefined): void {
  if (haptic === null) return;
  haptics[haptic ?? 'tap']();
}

/** Arms the expiry for the countdown as it stands; a paused countdown has none. */
function schedule(id: number): void {
  const current = live;
  const toast = useToast.getState().toast;
  if (!current || current.id !== id || toast?.id !== id) return;
  clearTimeout(current.timer);
  if (!isRunning(toast.countdown)) return;
  current.timer = setTimeout(() => leave(id, true), remainingMs(toast.countdown, Date.now()));
}

function leave(id: number, commit: boolean): void {
  if (live?.id !== id) return;
  release(commit);
  useToast.setState({ toast: undefined });
}

/** Ends the live toast: its timer stops and, unless Undo ran or `commit` is false, its deferred work runs once. */
function release(commit: boolean): void {
  const current = live;
  if (!current) return;
  clearTimeout(current.timer);
  live = undefined;
  // After Undo the work was restored, not deferred: nothing is left to commit.
  if (commit && !useToast.getState().toast?.restored) current.options.commit?.();
}

/** Going to the background commits (6.21): the work never waits on a toast nobody sees. */
function followBackground(): void {
  if (background) return;
  background = AppState.addEventListener('change', (state) => {
    if (state !== 'background' || !live) return;
    release(true);
    useToast.setState({ toast: undefined });
  });
}

/** Android's "Time to take action" (6.21): the system's timeout for this duration, if it is longer. */
function stretch(id: number, durationMs: number): void {
  AccessibilityInfo.getRecommendedTimeoutMillis(durationMs)
    .then((recommended) => {
      const toast = useToast.getState().toast;
      if (live?.id !== id || toast?.id !== id || toast.restored || recommended <= durationMs) return;
      useToast.setState({ toast: { ...toast, countdown: withDuration(toast.countdown, recommended) } });
      if (live.holds.size === 0) schedule(id);
    })
    .catch(() => undefined);
}
