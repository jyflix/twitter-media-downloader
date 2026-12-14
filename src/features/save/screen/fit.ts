/**
 * The PostCard's fit on the Save canvas (docs/DESIGN.md 6.7, 6.17): the level and heroMax come from the canvas viewport
 * V and the room R0 kept for what follows the save. They are chosen at R, follow the viewport while the post is
 * `ready` (the Dock settles into its ready rows then), and are held from Save on, so the notice and the one-time line
 * that arrive at D never move or scroll the card.
 */
import type { Post } from '@/engine/types';
import { cardFacts, chooseFit, type Fit, type FitReserve, fitBudget } from '@/features/post/layout';

import { type OneTimeLine, oneTimeLine, type SaveState } from '../machine';

/** The settings flags of 6.17's lines (14.5). */
export interface LineFlags {
  readonly shownSharePrivacyLine: boolean;
  readonly shownPasteTip: boolean;
}

/**
 * The one-time line this state's save shows (6.17): the done state's own; before it, the one oneTimeLine() will
 * pick at the end of a save started now. Other states show none.
 */
export function expectedLine(state: SaveState, flags: LineFlags, shownThisSession: boolean): OneTimeLine | null {
  if (state.tag === 'done') return state.line;
  if (state.tag === 'ready' || state.tag === 'active') return oneTimeLine(state.via, flags, shownThisSession);
  return null;
}

/** R0 for a line (6.7): the tallest notice alone, or the success notice with the line under the card. */
export function reserveFor(line: OneTimeLine | null): FitReserve {
  return line ?? 'none';
}

/** The fit level and heroMax for a post on a canvas `viewport` tall (6.7). */
export function postFit(post: Post, viewport: number, fontScale: number, reserve: FitReserve): Fit {
  return chooseFit(fitBudget(viewport, reserve), cardFacts(post, fontScale));
}

/** What a post's fit was chosen from. */
export interface FitBasis {
  /** The canvas content's key (`post:<id>`). */
  readonly key: string;
  readonly viewport: number;
  readonly reserve: FitReserve;
}

/**
 * The basis to keep after this render: a new post takes the current viewport and reserve; a `ready` post (`live`)
 * follows them; from Save on they are held. Returns `held` itself when nothing changes, so the screen only stores
 * a new basis when there is one.
 */
export function nextFitBasis(
  held: FitBasis | undefined,
  key: string | undefined,
  live: boolean,
  viewport: number | undefined,
  reserve: FitReserve,
): FitBasis | undefined {
  if (key === undefined || viewport === undefined) return held;
  if (held?.key !== key) return { key, viewport, reserve };
  if (live && (held.viewport !== viewport || held.reserve !== reserve)) return { key, viewport, reserve };
  return held;
}

// --- The session's one-time line (6.17) ----------------------------------------------------------

let lineShown = false;

/** A one-time line showed: no other shows this session, so the next save reserves no room for one. */
export function noteLineShown(): void {
  lineShown = true;
}

/** Whether a one-time line showed this session. */
export function lineShownThisSession(): boolean {
  return lineShown;
}
