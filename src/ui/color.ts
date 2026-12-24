/**
 * Color tokens by name (docs/DESIGN.md 3.1, 15.2). Primitives take a token name such as `'text.secondary'` or
 * `'fixed.player.text'` and resolve it against `useTheme()`, so the scheme and Increase Contrast switch live and no
 * component holds a raw color value. Plain TypeScript: no React Native at run time.
 */
import type { ColorTokens, FixedTokens, Theme } from '@/theme';

/** The dotted paths to the string leaves of `T`. Tuples (the media gradient) and numbers (ring widths) are left out. */
type StringLeaves<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string
    ? `${Prefix}${K}`
    : T[K] extends readonly unknown[]
      ? never
      : T[K] extends object
        ? StringLeaves<T[K], `${Prefix}${K}.`>
        : never;
}[keyof T & string];

/** A palette token: `'bg.canvas'`, `'text.primary'`, `'status.warning'`… */
export type ColorToken = StringLeaves<ColorTokens>;

/** A fixed token, the same in every scheme (3.1.2): `'fixed.player.text'`, `'fixed.brand.ink'`… */
export type FixedColorToken = `fixed.${StringLeaves<FixedTokens>}`;

export type ThemeColor = ColorToken | FixedColorToken;

/**
 * The color of text that is there but not to be seen: read by a screen reader, or replaced by something drawn over it.
 * It isn't `'transparent'`, because React Native on Android takes that (0) for "no color" and draws such text black. Its
 * alpha has to be 0 all the same: Android's high contrast text draws every other color as solid black or white.
 */
export const UNSEEN_TEXT = '#01010100';
/**
 * The same in a text field on a dark surface: Android 16's high contrast text puts a box behind the characters of a
 * field, white for dark colors and black for light ones, whatever their alpha.
 */
export const UNSEEN_TEXT_ON_DARK = '#FFFFFF00';

/** The color a token names in this theme. */
export function resolveColor(theme: Pick<Theme, 'colors' | 'fixed'>, token: ThemeColor): string {
  const fixed = token.startsWith('fixed.');
  let node: unknown = fixed ? theme.fixed : theme.colors;
  for (const segment of (fixed ? token.slice('fixed.'.length) : token).split('.')) {
    node = typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[segment] : undefined;
  }
  // The type rules out any other name; one forced past it should fail loudly, not draw in black.
  if (typeof node !== 'string') throw new Error(`Unknown color token "${token}"`);
  return node;
}

/**
 * A fill: a token, or a token at a lower alpha for the few derived colors section 6 names without a token of their
 * own (the secondary button on media, 6.4; the on-media ring track, 6.15).
 */
export type Fill = ThemeColor | { readonly color: ThemeColor; readonly alpha: number };

/** The color a fill names in this theme. */
export function resolveFill(theme: Pick<Theme, 'colors' | 'fixed'>, fill: Fill): string {
  return typeof fill === 'string' ? resolveColor(theme, fill) : withAlpha(resolveColor(theme, fill.color), fill.alpha);
}

/**
 * `color` with its alpha multiplied by `alpha`, as `rgba()`. Takes `#RGB`, `#RRGGBB`, `#RRGGBBAA`, `rgb()` and
 * `rgba()`, the forms the palettes use. Derived colors (ripples, the on-media ring track) come from tokens this way,
 * never from literals.
 */
export function withAlpha(color: string, alpha: number): string {
  const [r, g, b, a] = channels(color);
  return `rgba(${r},${g},${b},${round(a * alpha)})`;
}

/**
 * `from` moved `amount` (0–1) of the way to `to`, channel by channel, as `rgba()`. Takes the forms `withAlpha()`
 * reads. Tints between two tokens (the Dock's moving border) come from tokens this way, never from literals.
 */
export function mixColor(from: string, to: string, amount: number): string {
  const a = channels(from);
  const b = channels(to);
  const t = Number.isFinite(amount) ? Math.min(1, Math.max(0, amount)) : 0;
  const channel = (index: number) => Math.round(a[index] + (b[index] - a[index]) * t);
  return `rgba(${channel(0)},${channel(1)},${channel(2)},${round(a[3] + (b[3] - a[3]) * t)})`;
}

function round(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 1000) / 1000;
}

function channels(color: string): [number, number, number, number] {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(color.trim());
  if (hex) {
    const digits = hex[1].length === 3 ? [...hex[1]].map((digit) => digit + digit).join('') : hex[1];
    const byte = (index: number) => Number.parseInt(digits.slice(index * 2, index * 2 + 2), 16);
    return [byte(0), byte(1), byte(2), digits.length === 8 ? byte(3) / 255 : 1];
  }
  const functional = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(color.trim());
  if (functional) {
    const [, r, g, b, a] = functional;
    return [Number(r), Number(g), Number(b), a === undefined ? 1 : Number(a)];
  }
  throw new Error(`Can't read the color "${color}"`);
}

/** What a pressable surface is filled with, for its Android ripple (6.4). */
export type RippleSurface = 'accent' | 'field' | 'danger' | 'media';

/**
 * The Android ripple for a surface (6.4): white at 0.16 on ink, ink at 0.12 on Volt (the label color on the primary
 * fill), the navigation ripple on `bg.field`, and the same rule as the primary for the destructive fill. On media the
 * label is white, so the ripple is white at 0.16.
 */
export function rippleColor(theme: Pick<Theme, 'colors' | 'fixed' | 'nav' | 'scheme'>, surface: RippleSurface): string {
  const onFill = theme.scheme === 'light' ? 0.16 : 0.12;
  switch (surface) {
    case 'accent':
      return withAlpha(theme.colors.accent.on, onFill);
    case 'danger':
      return withAlpha(theme.colors.status.onDanger, onFill);
    case 'media':
      return withAlpha(theme.fixed.player.text, 0.16);
    case 'field':
      return theme.nav.ripple;
  }
}
