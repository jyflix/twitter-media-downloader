/**
 * Where the illustration's parts sit (docs/DESIGN.md 6.28.1), in pt inside its 296 × 164 frame. The stage centers
 * the frame and scales it down on narrow screens, never up. Every part is placed absolutely from its parent's top
 * left; the loop's touches (./loop.ts) land on `TARGETS`.
 */

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export const FRAME = { width: 296, height: 164 } as const;

/** X's post card, in the frame. */
export const POST: Rect = { x: 28, y: 10, width: 240, height: 144 };

/** Inside the post card. */
export const POST_PARTS = {
  padding: 12,
  avatar: 24,
  /** The author's name and handle, as bars. */
  name: { x: 44, y: 15, width: 76, height: 7 },
  handle: { x: 44, y: 27, width: 48, height: 6 },
  media: { x: 12, y: 44, width: 216, height: 64 },
  /** The action row's glyphs, 16 pt: reply, repost and like from the left, Share at the right edge. */
  actionsY: 118,
  actionsX: [12, 64, 116],
  shareX: 212,
  glyph: 16,
  /** The press circle behind Share. */
  hot: 28,
} as const;

/** X's share menu at rest, up. It runs past the frame's bottom edge, where the stage clips it. */
export const SHEET: Rect = { x: 8, y: 42, width: 280, height: 140 };

/** How far below its resting place the share menu waits: past the frame's bottom edge. */
export const SHEET_TRAVEL = FRAME.height - SHEET.y + 8;

/** Inside the share menu. */
export const SHEET_PARTS = {
  grabber: { x: 126, y: 6, width: 28, height: 4 },
  /** The app row: four 40 pt tiles, 64 pt apart. X Video is the second. */
  tile: 40,
  tileY: 18,
  tileX: 20,
  tileStep: 64,
  appIndex: 1,
  /** The names under the tiles, 14 tall. */
  labelY: 62,
  labelHeight: 14,
  /** The Copy link row. */
  copyRow: { x: 12, y: 86, width: 256, height: 30 },
  /** How far a picked item's ring stands off it. */
  ringGap: 3,
} as const;

/** X Video's post card, in the frame. */
export const CARD: Rect = { x: 28, y: 10, width: 240, height: 52 };

/** Inside X Video's post card. */
export const CARD_PARTS = {
  avatar: { x: 10, y: 16, size: 20 },
  name: { x: 38, y: 17, width: 84, height: 6 },
  handle: { x: 38, y: 29, width: 56, height: 5 },
  thumb: { x: 182, y: 8, width: 48, height: 36 },
} as const;

/** X Video's Dock, in the frame. */
export const DOCK: Rect = { x: 16, y: 70, width: 264, height: 88 };

/** Inside the Dock: the link field, then the primary button. */
export const INPUT: Rect = { x: 8, y: 8, width: 248, height: 30 };
export const PRIMARY: Rect = { x: 8, y: 46, width: 248, height: 34 };

export type TargetId = 'share' | 'tile' | 'copyRow' | 'primary';

const tileRect: Rect = {
  x: SHEET.x + SHEET_PARTS.tileX + SHEET_PARTS.appIndex * SHEET_PARTS.tileStep,
  y: SHEET.y + SHEET_PARTS.tileY,
  width: SHEET_PARTS.tile,
  height: SHEET_PARTS.tile,
};

/** What each touch presses, in the frame (the share menu up). */
export const TARGET_RECTS: Readonly<Record<TargetId, Rect>> = {
  share: {
    x: POST.x + POST_PARTS.shareX,
    y: POST.y + POST_PARTS.actionsY,
    width: POST_PARTS.glyph,
    height: POST_PARTS.glyph,
  },
  tile: tileRect,
  copyRow: {
    x: SHEET.x + SHEET_PARTS.copyRow.x,
    y: SHEET.y + SHEET_PARTS.copyRow.y,
    width: SHEET_PARTS.copyRow.width,
    height: SHEET_PARTS.copyRow.height,
  },
  primary: { x: DOCK.x + PRIMARY.x, y: DOCK.y + PRIMARY.y, width: PRIMARY.width, height: PRIMARY.height },
};

const center = (rect: Rect): Point => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });

/** Where each touch lands: the middle of its target, except the Copy link row, which is pressed on its words. */
export const TARGETS: Readonly<Record<TargetId, Point>> = {
  share: center(TARGET_RECTS.share),
  tile: center(TARGET_RECTS.tile),
  copyRow: { x: TARGET_RECTS.copyRow.x + 64, y: center(TARGET_RECTS.copyRow).y },
  primary: center(TARGET_RECTS.primary),
};
