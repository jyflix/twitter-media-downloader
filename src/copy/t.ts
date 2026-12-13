/**
 * Copy lookup (DESIGN.md 10.4). t(key, params) returns the string at a key for the running platform with its
 * {placeholders} filled; tp(key, count, params) first picks the plural form for `count` and fills {count}.
 *
 * The compiler checks every call: a key that doesn't exist, a plural key passed to t() (or the reverse), a
 * missing placeholder and an unknown one are all type errors. Placeholders take formatted text (9.4), never raw
 * numbers: {size} is "24 MB", {percent} is "62%" (a bare "62" in the spoken a11y keys), counts are "1,204".
 *
 * t() and tp() read the platform side from ./side.ts (the 11.14 rule). Pure code that is told the platform, such
 * as errorView's context, dockModel or a test, picks a side explicitly with copyFor(side).
 */
import { currentSide } from './side';
import { type Strings, strings } from './strings';

/** Which platform's wording to use: "Photos" or "Gallery", "Paste" or "Paste link", menu casing (10.3). */
export type Side = 'ios' | 'android';

interface PlatformPair {
  readonly ios: string;
  readonly android: string;
}

interface PluralPair {
  readonly one: string;
  readonly other: string;
}

type Leaf = string | PlatformPair | PluralPair;

type Segment<T> = keyof T & (string | number);

/** The dotted paths to the leaves of `T` that are `Wanted`. */
type KeysOf<T, Wanted, Prefix extends string = ''> = {
  [K in Segment<T>]: T[K] extends Leaf ? (T[K] extends Wanted ? `${Prefix}${K}` : never) : KeysOf<T[K], Wanted, `${Prefix}${K}.`>;
}[Segment<T>];

/** A key t() reads: a string or an `{ ios, android }` pair. */
export type TextKey = KeysOf<Strings, string | PlatformPair>;

/** A key tp() reads: a `{ one, other }` pair. */
export type PluralKey = KeysOf<Strings, PluralPair>;

export type CopyKey = TextKey | PluralKey;

/** One path segment; the What's new entries use numeric segments (`settings.whatsNew.v1_0_0.1`). */
type Field<T, K extends string> = K extends keyof T
  ? T[K]
  : K extends `${infer N extends number}`
    ? N extends keyof T
      ? T[N]
      : never
    : never;

type LeafAt<T, K extends string> = K extends `${infer Head}.${infer Rest}` ? LeafAt<Field<T, Head>, Rest> : Field<T, K>;

type TextsOf<L> = L extends string
  ? L
  : L extends PlatformPair
    ? L['ios'] | L['android']
    : L extends PluralPair
      ? L['one'] | L['other']
      : never;

type PlaceholdersIn<S> = S extends `${string}{${infer Name}}${infer Rest}` ? Name | PlaceholdersIn<Rest> : never;

/** The {placeholders} of a key, across both platform sides and both plural forms. */
export type Placeholder<K extends CopyKey> = PlaceholdersIn<TextsOf<LeafAt<Strings, K>>>;

/** Formatted text for each placeholder. */
export type Params<Name extends string> = { readonly [P in Name]: string };

/**
 * Nothing when the key has no placeholders, else its params. A key that isn't one (a typo) leaves the compiler with
 * every key, `All`: the params are left open then, so the error it reports is the key itself, not a missing argument.
 */
type ParamsArg<K, All, Name extends string> = [All] extends [K]
  ? [params?: Readonly<Record<string, string>>]
  : [Name] extends [never]
    ? []
    : [params: Params<Name>];

/** What follows the key in a t() call. */
export type TextArgs<K extends TextKey> = ParamsArg<K, TextKey, Placeholder<K>>;

/** What follows the count in a tp() call. tp() fills {count} itself. */
export type PluralArgs<K extends PluralKey> = ParamsArg<K, PluralKey, Exclude<Placeholder<K>, 'count'>>;

/** t() and tp() for one platform side. */
export interface Copy {
  t<K extends TextKey>(key: K, ...args: TextArgs<K>): string;
  tp<K extends PluralKey>(key: K, count: number, ...args: PluralArgs<K>): string;
}

type LooseParams = Readonly<Record<string, string>> | undefined;

const PLACEHOLDER = /\{(\w+)\}/g;

function isPlural(node: unknown): node is PluralPair {
  const pair = node as Partial<PluralPair> | null;
  return typeof node === 'object' && typeof pair?.one === 'string' && typeof pair.other === 'string';
}

function isPlatformPair(node: unknown): node is PlatformPair {
  const pair = node as Partial<PlatformPair> | null;
  return typeof node === 'object' && typeof pair?.ios === 'string' && typeof pair.android === 'string';
}

function leafAt(key: string): Leaf {
  let node: unknown = strings;
  for (const segment of key.split('.')) {
    node = typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[segment] : undefined;
  }
  if (typeof node === 'string' || isPlural(node) || isPlatformPair(node)) return node;
  // The types rule out any other key; one that gets past them through a cast should fail loudly, not show "undefined".
  throw new Error(`Unknown copy key "${key}"`);
}

/** Replaces each {name} that `params` has. Inserted values aren't scanned again, so a post's own braces stay as typed. */
function fill(text: string, params: LooseParams): string {
  if (!params) return text;
  return text.replace(PLACEHOLDER, (match, name: string) => {
    const value = params[name];
    return typeof value === 'string' ? value : match;
  });
}

/**
 * 9.4 formatInteger(): a whole number with comma thousands separators (33,700). The formatter set of 9.4 belongs in
 * src/engine/format.ts, which doesn't have this one yet; when it does, tp() should use that one.
 */
function formatInteger(value: number): string {
  if (!Number.isFinite(value)) return '';
  const whole = Math.round(value);
  const grouped = String(Math.abs(whole)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return whole < 0 ? `-${grouped}` : grouped;
}

/** 9.4 plural(): English only, no Intl.PluralRules. */
function plural(count: number, forms: PluralPair): string {
  return count === 1 ? forms.one : forms.other;
}

function text(side: Side, key: string, params: LooseParams): string {
  const leaf = leafAt(key);
  if (isPlural(leaf)) throw new Error(`"${key}" has plural forms: use tp()`);
  const template = isPlatformPair(leaf) ? leaf[side] : leaf;
  return fill(template, params);
}

function pluralText(key: string, count: number, params: LooseParams): string {
  const leaf = leafAt(key);
  if (!isPlural(leaf)) throw new Error(`"${key}" has no plural forms: use t()`);
  return fill(plural(count, leaf), { ...params, count: formatInteger(count) });
}

function paramsOf(args: readonly unknown[]): LooseParams {
  return args[0] as LooseParams;
}

function sideCopy(side: Side): Copy {
  return {
    t: (key, ...args) => text(side, key, paramsOf(args)),
    // Plural pairs have no platform variants (10.4), so the side doesn't matter here.
    tp: (key, count, ...args) => pluralText(key, count, paramsOf(args)),
  };
}

const COPY: Readonly<Record<Side, Copy>> = { ios: sideCopy('ios'), android: sideCopy('android') };

/** t() and tp() for an explicit platform side. */
export function copyFor(side: Side): Copy {
  return COPY[side];
}

/** The string at `key` for the running platform, with its {placeholders} filled. */
export function t<K extends TextKey>(key: K, ...args: TextArgs<K>): string {
  return COPY[currentSide()].t(key, ...args);
}

/** The plural form of `key` for `count` ("1 item", "128 items"), with {count} written by formatInteger (9.4). */
export function tp<K extends PluralKey>(key: K, count: number, ...args: PluralArgs<K>): string {
  return COPY[currentSide()].tp(key, count, ...args);
}
