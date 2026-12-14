/**
 * Which Dock moment (docs/DESIGN.md 4.3) a change of 6.1 row plays. The Dock compares each new row with the last;
 * a new moment cancels the one running and animates from where things are (4.4). Plain TypeScript.
 */
import type { DockRow } from '../dock-model';

export type DockTransition =
  /** Rows of one state, or a moment without choreography of its own: cross-fades only. */
  | 'none'
  /** Resolving → ready (R): the label cross-fades, the button narrows, the QualityChip comes in. */
  | 'ready'
  /** Into the Charge (T0), from ready, a retry, or an Undo. */
  | 'start'
  /** The Charge → done (D): collapse, check, pop, ring, expand. */
  | 'done'
  /** The Charge → ready (C): freeze, hold 220, cross-fade. */
  | 'cancel'
  /** The Charge → a transfer error (F): freeze, hold 700, cross-fade. */
  | 'fail';

/** Rows 14–17: the Charge is the primary. */
export function isActiveRow(row: DockRow): boolean {
  return row >= 14 && row <= 17;
}

/** Rows 7 and 9–12: a post ready to save. */
export function isReadyRow(row: DockRow): boolean {
  return row >= 7 && row <= 12;
}

/** Rows 18, 21 and 22: done. */
export function isDoneRow(row: DockRow): boolean {
  return row >= 18 && row <= 22;
}

/** Rows 24–25: a failed transfer or a partial batch. */
export function isTransferErrorRow(row: DockRow): boolean {
  return row === 24 || row === 25;
}

export function dockTransition(from: DockRow, to: DockRow): DockTransition {
  if (from === to) return 'none';
  if (isActiveRow(from)) {
    if (isActiveRow(to)) return 'none';
    if (isDoneRow(to)) return 'done';
    if (isReadyRow(to)) return 'cancel';
    if (isTransferErrorRow(to)) return 'fail';
    return 'none';
  }
  if (isActiveRow(to)) return 'start';
  if (from === 6 && isReadyRow(to)) return 'ready';
  return 'none';
}
