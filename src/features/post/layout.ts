/**
 * The post card's geometry (docs/DESIGN.md 6.7 to 6.13): how much of the card fits the screen, the hero's height, and the
 * grid's tile frames. Pure numbers, so the Save screen can decide before anything renders.
 *
 * The card has four fit levels, tried from the roomiest: 1 shows the most text, 2 less, 3 also hides "Replying to" and the
 * stats row, and 4 is level 3 in a canvas that scrolls. What the text and the rows leave goes to the media (`heroMax`).
 */
import { formatRelativeTime, formatShortDate } from '@/engine/format';
import type { Post } from '@/engine/types';

/** The least height a hero gets. A level fits when it leaves this much for the media. */
export const HERO_MIN = 190;
/** The most height a hero gets. */
export const HERO_CAP = 420;
/** The gap between grid tiles. */
export const GRID_GAP = 4;
/** From this font scale the text gets 6 lines at level 1, the stats row wraps and a list replaces the grid. */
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

export type FitLevel = 1 | 2 | 3 | 4;

/** The room kept free under the card. */
const FIT_RESERVE = 64;

/** The height the card may take: the canvas less its padding (8 on top, 16 at the bottom) and the reserve. */
export function fitBudget(viewport: number): number {
  return viewport - 24 - FIT_RESERVE;
}

/** What the card's height depends on, apart from the media. */
export type CardFacts = {
  hasText: boolean;
  /** "Replying to @handle" (`post.replyingTo`). */
  replying: boolean;
  /** The stats row: likes, replies or a date to show. */
  stats: boolean;
  fontScale: number;
};

export function cardFacts(post: Post, fontScale: number, now: number = Date.now()): CardFacts {
  return {
    hasText: post.text.trim().length > 0,
    replying: Boolean(post.replyingTo),
    stats: hasStats(post, now),
    fontScale,
  };
}

/**
 * Whether the stats row shows the post's date: only while the header's time is relative ("now", "5m", "2h"),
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

/** Whether X gave a count that can be shown. */
export function isCount(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

/** How far the card's content sits in from its outer edge, in every theme. */
export const CARD_PADDING = 12;

/**
 * The padding to set on a card with this border. Dark mode draws a 1 pt border where light mode has a shadow, and a border
 * takes room, so the padding is that much less: the content stays `CARD_PADDING` from the outer edge.
 */
export function cardInset(borderWidth: unknown): number {
  return CARD_PADDING - (typeof borderWidth === 'number' && borderWidth > 0 ? borderWidth : 0);
}

/** The post text's `numberOfLines` at a level: 3 (6 at font scale ≥ 1.5), then 2, then 1. */
export function textLines(level: FitLevel, fontScale: number): number {
  if (level === 1) return fontScale >= LARGE_TEXT_SCALE ? 6 : 3;
  return level === 2 ? 2 : 1;
}

/** Whether "Replying to" and the stats row show at a level. */
export function showsSecondaryRows(level: FitLevel): boolean {
  return level <= 2;
}

/** A line height grown by the font scale, up to the role's cap (0 or less: uncapped). */
function scaled(lineHeight: number, fontScale: number, cap: number): number {
  const scale = Math.max(1, fontScale);
  return lineHeight * (cap > 0 ? Math.min(scale, cap) : scale);
}

/**
 * The card's height without its media ("chrome") at a level. It adds up the line heights and gaps of post-card.tsx, so
 * the two have to change together. At font scale 1 a post with text and stats gives 175, 154 and 105 for levels 1 to 3.
 */
export function cardChrome(level: FitLevel, facts: CardFacts): number {
  const s = facts.fontScale;
  const secondary = showsSecondaryRows(level);
  // The header is 40 tall, or its two lines when they outgrow that: the name (21) over the handle and time (18). Both
  // stop growing at 2×.
  let height = CARD_PADDING + Math.max(40, scaled(21, s, 2) + scaled(18, s, 2)) + 10;
  if (facts.replying && secondary) height += scaled(18, s, 2) + 8;
  // The post text grows without a cap.
  if (facts.hasText) height += textLines(level, s) * scaled(21, s, 0) + 10;
  if (facts.stats && secondary) height += 10 + scaled(18, s, 2) * (s >= LARGE_TEXT_SCALE ? 2 : 1);
  return height + CARD_PADDING;
}

/** What `budget` leaves for the media, within the hero's limits. */
export function heroMaxFor(budget: number, chrome: number): number {
  return clamp(budget - chrome, HERO_MIN, HERO_CAP);
}

export type Fit = { level: FitLevel; heroMax: number };

/** The first level that leaves the hero its minimum height; level 4, where the canvas scrolls, when none does. */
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
  /** `cover` fills the hero, cropping `HERO_CROP` at most; `contain` shows the whole image over a blurred backdrop. */
  fit: 'cover' | 'contain';
};

/**
 * The most of the image `cover` may cut. Media that misses the height range by less is cropped instead of letterboxed:
 * `contain` would leave strips of backdrop a few points thick beside it, which read as a drawing fault. A 16:9 video
 * is 189.6 tall on the 393 pt phone, 0.4 under the minimum.
 */
export const HERO_CROP = 0.08;

/** The height the image has at this width, kept between `HERO_MIN` and `heroMax`, and how it fits in there. */
export function heroSize(width: number, aspectRatio: number, heroMax: number): HeroSize {
  const max = Math.max(HERO_MIN, heroMax);
  const natural = width / usableAspect(aspectRatio);
  const height = clamp(natural, HERO_MIN, max);
  const cut = 1 - Math.min(natural / height, height / natural);
  return { height, fit: cut <= HERO_CROP ? 'cover' : 'contain' };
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

/** Whether every item is portrait: two such items get taller tiles. */
export function allPortrait(media: readonly { aspectRatio: number }[]): boolean {
  return media.length > 0 && media.every((item) => usableAspect(item.aspectRatio) < 1);
}

// --- Which media view (6.9, 6.10, 6.13) -------------------------------------------------------------

export type MediaLayout = 'none' | 'hero' | 'grid' | 'list';

/**
 * One item: the hero. Two to four: the grid, or the list at font scale ≥ 1.5 or while a screen reader runs (6.13).
 * More than four, such as a post with seven photos: always the list.
 */
export function mediaLayout(count: number, fontScale: number, screenReader: boolean): MediaLayout {
  if (count <= 0) return 'none';
  if (count === 1) return 'hero';
  if (count > 4 || fontScale >= LARGE_TEXT_SCALE || screenReader) return 'list';
  return 'grid';
}
