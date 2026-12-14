/**
 * What a ToastHost draws while the store's toast changes (docs/DESIGN.md 4.3). The exit a view plays is the one its
 * last render carried, so a toast another replaces draws once more as `replaced` (the 120 ms exit) before it leaves;
 * anything else draws at once.
 */
import type { ToastView } from './store';

export interface HostView {
  readonly view?: ToastView;
  /** `view` is on its way out for a newer toast: it exits in TOAST_REPLACED_EXIT_MS. */
  readonly replaced: boolean;
}

export function hostView(shown: ToastView | undefined, latest: ToastView | undefined): HostView {
  if (shown !== undefined && latest !== undefined && shown.id !== latest.id) return { view: shown, replaced: true };
  return { view: latest, replaced: false };
}
