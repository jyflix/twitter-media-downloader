/**
 * The PostCard's geometry (docs/DESIGN.md 6.7, 6.9, 6.10, 6.13): the fit ladder that sizes the card to the canvas,
 * the hero's height and fit, and the grid's tile frames. Pure numbers, so the Save screen can choose a fit level
 * before anything renders and the tests can pin the reference phone of 6.7.
 */
import { formatRelativeTime, formatShortDate } from '@/engine/format';
import type { Post } from '@/engine/types';

/** The hero's minimum height, which is also the fit ladder's floor (6.9). */
export const HERO_MIN = 190;
/** The highest heroMax can go (6.9). */
export const HERO_CAP = 420;
/** The gap between grid tiles (6.10). */
export const GRID_GAP = 4;
/** Font scale from which the post text gets 6 lines at level 1, the stats row wraps and a list replaces the grid. */
export const LARGE_TEXT_SCALE = 1.5;

/** An item's aspect ratio (width / height) when the engine's is unusable: 16:9, as the engine assumes. */
const DEFAULT_ASPECT = 16 / 9;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function usableAspect(aspectRatio: number): number {
  return Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : DEFAULT_ASPECT;
}

// --- Fit ladder (6.7) ----------------------------------------------------------------------------

/** The four fit levels of 6.7: 1 is the roomiest; 4 is level 3 on a canvas that scrolls. */
export type FitLevel = 1 | 2 | 3 | 4;

/**
 * R0, the room kept under the card (6.7): the tallest done or partial notice when this save shows no one-time line,
 * else a one-line success notice, its gap and the line (6.17).
 */
export const FIT_RESERVE = { none: 64, privacy: 108, tip: 124 } as const;

export type FitReserve = keyof typeof FIT_RESERVE;

/** B = V − 24 − R0 (6.7): the canvas viewport minus its padding (8 on top, 16 at the bottom) and the reserve. */
export function fitBudget(viewport: number, reserve: FitReserve): number {
  return viewport - 24 - FIT_RESERVE[reserve];
}

/** What the card's height depends on, apart from the media. */
export type CardFacts = {
  hasText: boolean;
  /** "Replying to @handle" (`post.replyingTo`). */
  replying: boolean;
  /** The quoted-source chip (`post.mediaSource`). */
  quoted: boolean;
  /** The stats row: likes, replies or a date to show. */
  stats: boolean;
  fontScale: number;
};

/** The facts of a post at a font scale. */
export function cardFacts(post: Post, fontScale: number, now: number = Date.now()): CardFacts {
  return {
    hasText: post.text.trim().length > 0,
    replying: Boolean(post.replyingTo),
    quoted: post.mediaSource !== undefined,
    stats: hasStats(post, now),
    fontScale,
  };
}

/**
 * Whether the stats row shows the post's date (6.7): only while the header's time is relative ("now", "5m", "2h"),
 * which doesn't say the day. From a day old the header shows the date itself, and the row leaves it out.
 */
export function statsShowDate(createdAt: string | undefined, now: number): boolean {
  const date = formatShortDate(createdAt, now);
  return date !== '' && formatRelativeTime(createdAt, now) !== date;
}

/** Whether the stats row has anything to show: likes, replies or, while the header's time is relative, the date. */
export function hasStats(post: Post, now: number = Date.now()): boolean {
  return isCount(post.stats.likes) || isCount(post.stats.replies) || statsShowDate(post.createdAt, now);
}

function isCount(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

/** The card's padding (6.7): its content sits this far in from the card's outer edge, in every theme. */
export const CARD_PADDING = 12;

/**
 * The padding inside the card's border. Dark mode's e1 is a 1 pt edge, not a shadow (3.5), and a border takes room,
 * so the padding gives that room back: the content stays 12 from the outer edge, which is what `cardChrome` counts
 * and what the card's first-frame width assumes.
 */
export function cardInset(borderWidth: unknown): number {
  return CARD_PADDING - (typeof borderWidth === 'number' && borderWidth > 0 ? borderWidth : 0);
}

/** The post text's `numberOfLines` at a level: 3 (6 at font scale ≥ 1.5), then 2, then 1. */
export function textLines(level: FitLevel, fontScale: number): number {
  if (level === 1) return fontScale >= LARGE_TEXT_SCALE ? 6 : 3;
  return level === 2 ? 2 : 1;
}

/** Whether "Replying to" and the stats row show at a level: they hide from level 3 (6.7). */
export function showsSecondaryRows(level: FitLevel): boolean {
  return level <= 2;
}

/** A line height grown by the font scale, up to the role's cap (0 or less: uncapped). */
function scaled(lineHeight: number, fontScale: number, cap: number): number {
  const scale = Math.max(1, fontScale);
  return lineHeight * (cap > 0 ? Math.min(scale, cap) : scale);
}

/**
 * The card's height without its media at a level (6.7 "Chrome"): padding 12, the 40 pt header (taller when its two
 * lines outgrow it), 10, the optional rows with 8 after each, the text and its 10, the media, 10 and the stats row,
 * padding 12. 175, 154 and 105 at font scale 1 for a post with text and stats. The same in dark mode, whose 1 pt
 * edge sits inside the padding (`cardInset`).
 */
export function cardChrome(level: FitLevel, facts: CardFacts): number {
  const s = facts.fontScale;
  const secondary = showsSecondaryRows(level);
  // name (21) over handle and time (18), both capped at 2× (3.2).
  let height = CARD_PADDING + Math.max(40, scaled(21, s, 2) + scaled(18, s, 2)) + 10;
  if (facts.replying && secondary) height += scaled(18, s, 2) + 8;
  // postText is uncapped (3.2).
  if (facts.hasText) height += textLines(level, s) * scaled(21, s, 0) + 10;
  // The chip is 28 tall around a footnote line, and grows with it.
  if (facts.quoted) height += 28 + (scaled(18, s, 2) - 18) + 8;
  if (facts.stats && secondary) height += 10 + scaled(18, s, 2) * (s >= LARGE_TEXT_SCALE ? 2 : 1);
  return height + CARD_PADDING;
}

/** heroMax = clamp(B − chrome, 190, 420) (6.9). */
export function heroMaxFor(budget: number, chrome: number): number {
  return clamp(budget - chrome, HERO_MIN, HERO_CAP);
}

export type Fit = { level: FitLevel; heroMax: number };

/** The first level where B − chrome ≥ 190 leaves the hero its minimum; level 4 (the canvas scrolls) otherwise. */
export function chooseFit(budget: number, facts: CardFacts): Fit {
  for (const level of [1, 2, 3] as const) {
    const chrome = cardChrome(level, facts);
    if (budget - chrome >= HERO_MIN) return { level, heroMax: heroMaxFor(budget, chrome) };
  }
  return { level: 4, heroMax: HERO_MIN };
}

// --- Hero (6.9) ------------------------------------------------------------------------------------

export type HeroSize = {
  height: number;
  /** `cover` at the exact aspect ratio, or `contain` over the blurred backdrop. */
  fit: 'cover' | 'contain';
};

/** The hero's displayed height, clamp(natural, 190, heroMax), and its fit. */
export function heroSize(width: number, aspectRatio: number, heroMax: number): HeroSize {
  const max = Math.max(HERO_MIN, heroMax);
  const natural = width / usableAspect(aspectRatio);
  const fits = natural >= HERO_MIN && natural <= max;
  return { height: clamp(natural, HERO_MIN, max), fit: fits ? 'cover' : 'contain' };
}

// --- Grid (6.10) ------------------------------------------------------------------------------------

export type TileFrame = { left: number; top: number; width: number; height: number };

export type GridLayout = { height: number; tiles: TileFrame[] };

/**
 * The tile frames for 2–4 items in a grid `width` wide, in the post's order (index 1 at top-left, then reading
 * order). Other counts never reach a grid (`mediaLayout`); they are laid out as the nearest of 2 and 4.
 */
export function gridLayout(count: number, width: number, heroMax: number, allPortrait: boolean): GridLayout {
  const g = GRID_GAP;
  const n = clamp(Math.round(count), 2, 4);
  if (n === 2) {
    const tileWidth = (width - g) / 2;
    const height = Math.min(heroMax, tileWidth * (allPortrait ? 1.25 : 1));
    return {
      height,
      tiles: [
        { left: 0, top: 0, width: tileWidth, height },
        { left: tileWidth + g, top: 0, width: tileWidth, height },
      ],
    };
  }
  if (n === 3) {
    const height = Math.min(heroMax, width * 0.75);
    const leftWidth = Math.round((width - g) * 0.6);
    const rightWidth = width - g - leftWidth;
    const rightHeight = (height - g) / 2;
    return {
      height,
      tiles: [
        { left: 0, top: 0, width: leftWidth, height },
        { left: leftWidth + g, top: 0, width: rightWidth, height: rightHeight },
        { left: leftWidth + g, top: rightHeight + g, width: rightWidth, height: rightHeight },
      ],
    };
  }
  const height = Math.min(heroMax, width);
  const tileWidth = (width - g) / 2;
  const tileHeight = (height - g) / 2;
  return {
    height,
    tiles: [
      { left: 0, top: 0, width: tileWidth, height: tileHeight },
      { left: tileWidth + g, top: 0, width: tileWidth, height: tileHeight },
      { left: 0, top: tileHeight + g, width: tileWidth, height: tileHeight },
      { left: tileWidth + g, top: tileHeight + g, width: tileWidth, height: tileHeight },
    ],
  };
}

/** Whether every item is portrait (aspect ratio under 1): two such items get taller tiles (6.10). */
export function allPortrait(media: readonly { aspectRatio: number }[]): boolean {
  return media.length > 0 && media.every((item) => usableAspect(item.aspectRatio) < 1);
}

// --- Which media view (6.9, 6.10, 6.13) -------------------------------------------------------------

export type MediaLayout = 'none' | 'hero' | 'grid' | 'list';

/**
 * One item: the hero. Two to four: the grid, or the list at font scale ≥ 1.5 or while a screen reader runs (6.13).
 * More than four never comes from X; the list holds any number.
 */
export function mediaLayout(count: number, fontScale: number, screenReader: boolean): MediaLayout {
  if (count <= 0) return 'none';
  if (count === 1) return 'hero';
  if (count > 4 || fontScale >= LARGE_TEXT_SCALE || screenReader) return 'list';
  return 'grid';
}
