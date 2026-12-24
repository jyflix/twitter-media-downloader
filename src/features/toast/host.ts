/**
 * What a ToastHost draws while the store's toast changes. A view plays the exit animation that its last render had, so a
 * toast that another replaces draws once more as `replaced`, with the faster exit, before it leaves.
 */
import type { ToastView } from './store';

export interface HostView {
  readonly view?: ToastView;
  /** `view` is about to leave for a newer toast. */
  readonly replaced: boolean;
}

export function hostView(shown: ToastView | undefined, latest: ToastView | undefined): HostView {
  if (shown !== undefined && latest !== undefined && shown.id !== latest.id) return { view: shown, replaced: true };
  return { view: latest, replaced: false };
}
