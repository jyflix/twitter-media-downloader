/**
 * The media stage (docs/DESIGN.md 7.1, 6.17): from the moment Save is tapped, the canvas shows the media being saved
 * in place of the PostCard. No avatar, name, text or stats: the selected items, large, at their own aspect ratio,
 * with the save's progress on them; once saved, the saved file itself, a "Saved to Photos" confirmation and Share.
 * Pure rules; src/features/save/components/media-stage.tsx draws them and the tests pin them.
 *
 * - **Items.** The positions being saved, in order, each with its job's transfer (`itemTransfer()`, ./canvas.ts).
 *   Several items page sideways, one at a time, with a dot per item under them.
 * - **Frame.** The canvas's width at the item's aspect ratio, shrunk (keeping the ratio) when that is taller than the
 *   room left above the footer, never below `STAGE.minHeight`. Every page of a set takes the tallest frame's height,
 *   so swiping never moves the footer.
 * - **Footer.** The confirmation, once the whole save is done (`done`, or the done post a return kept), with what the
 *   saved files measure ("Saved to Photos · 148 MB", `stageSavedSize()`), and Share, while the item on screen has a
 *   complete file kept (`shareJob()`, src/core/downloads.ts). The Dock repeats neither (6.1).
 * - **Place.** The Save screen centers the stage in the canvas when it fits, so a short item leaves no gap above the
 *   Dock; when it doesn't fit, it starts at the top and scrolls.
 */
import { formatBytes } from '@/engine/format';
import type { Media, Post } from '@/engine/types';
import type { ItemTransfer } from '@/features/post/media';

import { savedBytesOf } from '../dock-model';
import type { SaveState } from '../machine';

export const STAGE = {
  /** The frame's corners: `radius.xl`. */
  radius: 24,
  /** The smallest frame height, whatever the room. */
  minHeight: 160,
  /** The footer under the media: 12 above a 48 pt row (the confirmation and Share). */
  footer: 12 + 48,
  /** The dots of a set: 12 above 6 pt dots. */
  dots: 12 + 6,
  /** Before the canvas has measured: the room a phone's canvas gives, as a share of the width. */
  fallbackRatio: 1.25,
} as const;

/** One item on the stage. */
export interface StageItem {
  readonly media: Media;
  /** Its 0-based position in `post.media`, for Retry (8.8). */
  readonly position: number;
  /** Its job's part; undefined when it has no job (a cancelled item). */
  readonly transfer: ItemTransfer | undefined;
}

/** The items being saved, in selection order, with each one's transfer (`transfers` by position, from itemTransfers()). */
export function stageItems(
  post: Pick<Post, 'media'>,
  positions: readonly number[],
  transfers: readonly (ItemTransfer | undefined)[],
): StageItem[] {
  return positions.flatMap((position) => {
    const media = post.media[position];
    return media ? [{ media, position, transfer: transfers[position] }] : [];
  });
}

/** The whole save is done: the confirmation shows. A return keeps only a done post (4.3). */
export function stageSaved(state: SaveState): boolean {
  return state.tag === 'done' || (state.tag === 'idle' && state.kept !== undefined);
}

/**
 * The confirmation's size: the saved files' measured bytes ("148 MB", never "~", 10.3). Undefined while none is
 * measured, and the confirmation reads "Saved to Photos" alone.
 */
export function stageSavedSize(jobs: Parameters<typeof savedBytesOf>[0]): string | undefined {
  const bytes = savedBytesOf(jobs);
  return bytes > 0 ? formatBytes(bytes) : undefined;
}

export interface StageFrame {
  readonly width: number;
  readonly height: number;
}

/**
 * The tallest a frame may be: the canvas height less its 8 and 16 pt margins, the footer, and the dots of a set. Before
 * the canvas has measured, `STAGE.fallbackRatio` × the width.
 */
export function stageRoom(viewport: number | undefined, width: number, count: number, margins: number): number {
  if (viewport === undefined) return Math.round(width * STAGE.fallbackRatio);
  return Math.max(STAGE.minHeight, viewport - margins - STAGE.footer - (count > 1 ? STAGE.dots : 0));
}

/** One item's frame: the full width at its aspect ratio (16:9 when unknown), shrunk to fit `room`. */
export function stageFrame(aspectRatio: number, width: number, room: number): StageFrame {
  const ratio = aspectRatio > 0 && Number.isFinite(aspectRatio) ? aspectRatio : 16 / 9;
  const height = Math.min(width / ratio, Math.max(room, STAGE.minHeight));
  return { width: Math.min(width, Math.round(height * ratio)), height: Math.round(height) };
}

/** The height every page of a set takes: its tallest frame's. */
export function stageHeight(items: readonly Pick<StageItem, 'media'>[], width: number, room: number): number {
  return items.reduce((tallest, item) => Math.max(tallest, stageFrame(item.media.aspectRatio, width, room).height), 0);
}

/** The page a horizontal offset rests on, within the set. */
export function pageAt(offset: number, pageWidth: number, count: number): number {
  if (pageWidth <= 0 || count <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.round(offset / pageWidth)));
}
