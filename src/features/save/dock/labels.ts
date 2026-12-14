/**
 * The Dock's labels beyond what the model says (docs/DESIGN.md 4.3, 4.4, 6.15): the frozen Charge's left label, and
 * the keys that decide when a label cross-fades and when it changes in place. Plain TypeScript.
 */
import { copyFor, type Side } from '@/copy';
import { formatPercent } from '@/engine/format';

import type { DockCaption, DockRow } from '../dock-model';
import { isActiveRow } from './transitions';

export type FrozenBy = 'cancel' | 'fail';

/**
 * The left label of a frozen Charge: a cancel freezes it at "Paused · 62%" for 220 ms, a transfer error at
 * "Stopped at 62%" for 700 ms, before each cross-fades into the row's own primary. Undefined without a total, where
 * there is no percent to name.
 */
export function frozenLeft(by: FrozenBy, fraction: number | undefined, side: Side): string | undefined {
  if (fraction === undefined || !Number.isFinite(fraction)) return undefined;
  const { t } = copyFor(side);
  const percent = formatPercent(Math.min(1, Math.max(0, fraction)));
  return by === 'cancel' ? t('progress.paused', { percent }) : t('progress.stopped', { percent });
}

/**
 * What a text swap keys on (4.4 rule 3): a new text cross-fades, but one whose only change is its numbers updates
 * in place, so "Retry now · 0:24" ticks every second without animation (4.3) and a size never flickers.
 */
export function swapKey(text: string): string {
  return text.replace(/\d+(?:[.,:]\d+)*/g, '#');
}

/**
 * The caption cross-fades when it changes, except on the transfer rows (14–17) and the resolve error (23), whose
 * speed, ETA and countdown update in place and cross-fade only when the row changes.
 */
export function captionKey(row: DockRow, caption: DockCaption): string {
  return isActiveRow(row) || row === 23 ? `row:${row}` : `text:${swapKey(caption.text)}`;
}
