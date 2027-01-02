/**
 * The idle canvas's hero (docs/DESIGN.md 7.1): one calm brand moment, centered in the canvas, so the Dock's input and
 * Paste link stay the main things on screen. ../components/home-hero.tsx draws it.
 *
 * - **Line.** Offline, under the mark, what still works: "You can still paste a link. X Downloader finds it when you're
 *   back online." (7.8). None while the Dock offers a copied link (the suggestion or the nudge, 6.3): the Dock is then
 *   the call to action, and the hero steps back to the compact mark.
 * - **Size.** `full`: the 64 pt brand tile in its breathing volt glow (20 above the line). `compact`: the tile at 44 pt
 *   (scale 0.6875), no glow, 14 above the line. `none`: nothing. The largest that fits the canvas together with its
 *   line wins; the keyboard always hides it, since the Dock rides up over the canvas.
 * - **Glow.** Only at `full` and online: offline, the mark rests.
 */

export type HeroSize = 'full' | 'compact' | 'none';

export interface Hero {
  readonly size: HeroSize;
  /** Whether the line about being offline shows. */
  readonly line: boolean;
  readonly glow: boolean;
}

export interface HeroScene {
  /** The canvas's height; undefined before its first layout. */
  readonly height: number | undefined;
  /** The canvas's width. */
  readonly width: number;
  readonly fontScale: number;
  readonly offline: boolean;
  readonly keyboardUp: boolean;
  /** The Dock shows its clipboard suggestion (Android) or nudge (iOS). */
  readonly dockOffer: boolean;
}

export const HERO = {
  tile: 64,
  tileRadius: 16,
  mark: 32,
  /** The compact tile, as a scale of the full one: 44 pt. */
  compactScale: 44 / 64,
  /** The glow's diameter, centered on the tile. */
  glow: 184,
  gap: 20,
  compactGap: 14,
  /** The line's widest measure. */
  lineWidth: 320,
  /** The line, `body`: 22 pt lines, scaled up to 2.0. */
  lineHeight: 22,
  maxScale: 2,
  /** Room kept above and below the full hero: the glow's reach. */
  fullPad: 56,
  compactPad: 16,
} as const;

/** An average `body` character's width over its 16 pt size, generous so the estimate errs toward more lines. */
const CHAR_WIDTH = 0.53;

/** The offline line's characters, for the fit (src/copy/strings.ts `save.home.offline`; the length, not the words). */
export interface HeroCopy {
  readonly offline: string;
}

/** What the hero shows on the idle canvas. */
export function heroFor(scene: HeroScene, copy: HeroCopy): Hero {
  const line = scene.offline && !scene.dockOffer;
  if (scene.keyboardUp || scene.height === undefined) return { size: 'none', line, glow: false };
  const size = heroSize(scene.height, line ? lineHeight(scene, copy) : 0, scene.dockOffer);
  return { size, line: line && size !== 'none', glow: size === 'full' && !scene.offline };
}

/** How tall the line is, which takes some lines of text. */
function lineHeight({ width, fontScale }: HeroScene, copy: HeroCopy): number {
  const scale = Math.min(Math.max(fontScale, 1), HERO.maxScale);
  return lineCount(copy.offline.length, width, fontScale) * HERO.lineHeight * scale;
}

/**
 * The largest size that fits `height` with a line this tall. While the Dock offers a copied link, `compact` at most: it
 * steps back.
 */
function heroSize(height: number, line: number, stepBack: boolean): HeroSize {
  const full = 2 * HERO.fullPad + HERO.tile + (line > 0 ? HERO.gap + line : 0);
  const compact = 2 * HERO.compactPad + HERO.tile * HERO.compactScale + (line > 0 ? HERO.compactGap + line : 0);
  if (!stepBack && height >= full) return 'full';
  if (height >= compact) return 'compact';
  return 'none';
}

/** How many lines `chars` characters of the line take at this width and font scale. */
export function lineCount(chars: number, width: number, fontScale: number): number {
  if (chars <= 0) return 0;
  const measure = Math.max(1, Math.min(width, HERO.lineWidth));
  const charWidth = 16 * CHAR_WIDTH * Math.min(Math.max(fontScale, 1), HERO.maxScale);
  return Math.max(1, Math.ceil((chars * charWidth) / measure));
}
