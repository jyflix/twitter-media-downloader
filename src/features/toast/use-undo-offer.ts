/**
 * The Save flow's Undo window (docs/DESIGN.md 9.6, 6.21) in the toast store. The Save screen calls
 * `useUndoOfferToast(flow.undo)` and renders a `<ToastHost>` 12 pt above the Dock.
 *
 * The flow keeps the window: its message, its clock (from `shownAt` for `durationMs`) and its end. The bar shows from
 * the window's start, its Undo is the flow's (which plays `start` itself), and it commits through the flow when it's
 * replaced, swiped away or expires. When the flow closes the window itself (Undo, Save again, its own expiry, a new
 * post), the bar leaves without committing anything.
 */
import { useEffect, useEffectEvent } from 'react';

import type { UndoOffer } from '@/features/save/use-save-flow';

import { hideToast, showToast } from './store';

export function useUndoOfferToast(offer: UndoOffer | undefined): void {
  const openedAt = offer?.shownAt;
  const show = useEffectEvent(() =>
    offer
      ? showToast({
          message: offer.message,
          undo: { accessibilityLabel: offer.actionAccessibilityLabel, run: offer.undo, haptic: null },
          commit: offer.commit,
          durationMs: offer.durationMs,
          startedAt: offer.shownAt,
          announcement: offer.announcement,
        })
      : undefined,
  );

  useEffect(() => {
    if (openedAt === undefined) return;
    const id = show();
    return () => {
      if (id !== undefined) hideToast(id);
    };
  }, [openedAt]);
}
