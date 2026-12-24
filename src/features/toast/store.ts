/**
 * The app's one toast, which is also the Undo bar (docs/DESIGN.md 6.21). `showToast()` puts one up; the Save screen's
 * ToastHost draws it.
 *
 * Work that Undo can prevent, such as deleting files, goes in `commit`. It runs once: when the toast's time is up, when
 * another toast replaces it, when it is swiped away, or when the app goes to the background. After Undo it never runs.
 *
 * The timers live here, not in a component, so a toast keeps counting while the quality sheet is in front of its host.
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
  /** "Allow access". */
  readonly label: string;
  readonly accessibilityLabel?: string;
  readonly run: () => void;
  /** Plays on press. Default `tap`. */
  readonly haptic?: HapticWord;
}

export interface ToastUndo {
  /** "Undo remove", "Undo cancel". */
  readonly accessibilityLabel: string;
  /** Restores the previous state exactly. */
  readonly run: () => void;
  /** Plays on press. Default `tap`; null when `run` plays its own. */
  readonly haptic?: HapticWord | null;
}

export interface ToastOptions {
  /** "Canceled 3 items", "Canceled 2 items · 2 saved". */
  readonly message: string;
  readonly icon?: IconName;
  /** The Undo action. A toast has Undo or one `action`, not both. */
  readonly undo?: ToastUndo;
  readonly action?: ToastAction;
  /** The work that Undo prevents (see the top of this file). */
  readonly commit?: () => void;
  /** Default `single`. */
  readonly weight?: ToastWeight;
  /** Default: `toastDurationMs()`. The Save flow sets its own, since it keeps the time in which Undo works. */
  readonly durationMs?: number;
  /** When the countdown started, if that was earlier. Default now. */
  readonly startedAt?: number;
  /** What screen readers are told. Default: the message, and "Undo available" with Undo. */
  readonly announcement?: string;
  /** Plays when the toast appears. */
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
  readonly countdown: Countdown;
}

export interface ToastState {
  readonly toast?: ToastView;
}

/** What pauses the countdown: a finger on the toast, or keyboard focus on its button. */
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
      countdown: startCountdown(durationMs, options.startedAt ?? Date.now()),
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

/** The toast's own action ("Allow access"): runs it, then the toast leaves, committing anything it deferred. */
export function runToastAction(id: number): void {
  const action = live?.id === id ? live.options.action : undefined;
  if (!action) return;
  play(action.haptic);
  leave(id, true);
  action.run();
}

/** A swipe: the toast leaves and commits. */
export function dismissToast(id: number): void {
  leave(id, true);
}

/**
 * The toast leaves without committing: its caller ended the window itself (pressing Save again acted as Undo, or the
 * Save flow's window closed). "Restored" finishes on its own.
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

/** Going to the background commits: the work never waits on a toast nobody sees. */
function followBackground(): void {
  if (background) return;
  background = AppState.addEventListener('change', (state) => {
    if (state !== 'background' || !live) return;
    release(true);
    useToast.setState({ toast: undefined });
  });
}

/** Gives the toast the time that Android's "Time to take action" setting asks for, if that is longer. */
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
