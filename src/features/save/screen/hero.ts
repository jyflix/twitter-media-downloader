/**
 * The idle canvas's hero (docs/DESIGN.md 7.1): one brand moment and one line, centered in the canvas, so the Dock's
 * input and Paste link stay the main things on screen. Plain TypeScript; src/features/save/components/home-hero.tsx
 * draws it.
 *
 * - **Line.** "Share a post from X, or paste its link below." Offline, what still works instead: "You can still paste
 *   a link. X Video finds the post when you're back online." (7.8). None while the Dock offers a copied link (the
 *   suggestion or the nudge, 6.3): the Dock is then the call to action, and the hero steps back.
 * - **Size.** `full`: the 64 pt brand tile in its breathing volt glow, 20 above the line. `compact`: the tile at 44 pt
 *   (scale 0.6875), no glow, 14 above the line. `none`: nothing. The largest that fits the canvas wins; the keyboard
 *   always hides it, since the Dock rides up over the canvas.
 * - **Glow.** Only at `full`, online and with no copied link on offer: offline, the mark rests.
 */

export type HeroSize = 'full' | 'compact' | 'none';
export type HeroLine = 'home' | 'offline';

export interface Hero {
  readonly size: HeroSize;
  readonly line: HeroLine | null;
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
  /** `body`: 22 pt lines, scaled up to 2.0. */
  lineHeight: 22,
  maxScale: 2,
  /** Room kept above and below the full hero: the glow's reach. */
  fullPad: 56,
  compactPad: 16,
} as const;

/** An average `body` character's width over its 16 pt size, generous so the estimate errs toward more lines. */
const CHAR_WIDTH = 0.53;

/** The line's characters, for the fit (src/copy/strings.ts `save.home.*`; the length, not the words). */
export interface HeroCopy {
  readonly home: string;
  readonly offline: string;
}

/** What the hero shows on the idle canvas. */
export function heroFor(scene: HeroScene, copy: HeroCopy): Hero {
  const line: HeroLine | null = scene.dockOffer ? null : scene.offline ? 'offline' : 'home';
  if (scene.keyboardUp || scene.height === undefined) return { size: 'none', line, glow: false };
  const text = line === null ? '' : copy[line];
  const lines = text ? lineCount(text.length, scene.width, scene.fontScale) : 0;
  const size = heroSize(scene.height, lines, scene.fontScale, line === null);
  return { size, line: size === 'none' ? null : line, glow: size === 'full' && line === 'home' };
}

/** The largest size whose content fits `height`. Without a line, the mark alone at `compact`: the hero steps back. */
export function heroSize(height: number, lines: number, fontScale: number, markOnly: boolean): HeroSize {
  const text = lines * HERO.lineHeight * Math.min(Math.max(fontScale, 1), HERO.maxScale);
  const full = 2 * HERO.fullPad + HERO.tile + (lines > 0 ? HERO.gap + text : 0);
  const compact = 2 * HERO.compactPad + HERO.tile * HERO.compactScale + (lines > 0 ? HERO.compactGap + text : 0);
  if (!markOnly && height >= full) return 'full';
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
