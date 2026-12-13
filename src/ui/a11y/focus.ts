/**
 * Moving screen-reader focus (docs/DESIGN.md 12.2). `focusOn()` sends the accessibility `focus` event to a view
 * (`setAccessibilityFocus` is deprecated) and does nothing unless VoiceOver or TalkBack runs, both when it is called
 * and when a delayed move comes due.
 *
 * Where focus goes is decided by the caller, per the 12.2 table: the Dock primary 600 ms after a share arrives, the
 * primary in the next frame after the iOS Paste control is replaced, a sheet's opener 300 ms after it closes.
 */
import { AccessibilityInfo, type HostInstance } from 'react-native';

import { useA11y } from '@/theme/a11y';

/** A view, or a ref to one. */
export type FocusTarget = HostInstance | { readonly current: HostInstance | null } | null | undefined;

export type FocusOptions = {
  /** Wait this many ms, or for the next animation frame. Default: move now. */
  delay?: number | 'frame';
};

const noop = () => undefined;

function hostOf(target: FocusTarget): HostInstance | null {
  if (!target) return null;
  return 'current' in target ? target.current : target;
}

/** Moves screen-reader focus to `target`. Returns a function that cancels a delayed move. */
export function focusOn(target: FocusTarget, { delay }: FocusOptions = {}): () => void {
  if (!useA11y.getState().screenReader) return noop;
  const move = () => {
    const host = hostOf(target);
    if (host && useA11y.getState().screenReader) AccessibilityInfo.sendAccessibilityEvent(host, 'focus');
  };
  if (delay === undefined) {
    move();
    return noop;
  }
  if (delay === 'frame') {
    const frame = requestAnimationFrame(move);
    return () => cancelAnimationFrame(frame);
  }
  const timer = setTimeout(move, delay);
  return () => clearTimeout(timer);
}

/** How long after a sheet or the Player closes focus returns to its opener (12.2). */
export const RETURN_FOCUS_DELAY_MS = 300;

let opener: FocusTarget = null;

/** Remembers the control that opens a sheet or the Player, so focus can return to it when it closes. */
export function rememberOpener(target: FocusTarget): void {
  opener = target;
}

/** Returns focus to the remembered opener, 300 ms after a close. Returns the cancel function. */
export function returnFocusToOpener(): () => void {
  const target = opener;
  opener = null;
  return focusOn(target, { delay: RETURN_FOCUS_DELAY_MS });
}
