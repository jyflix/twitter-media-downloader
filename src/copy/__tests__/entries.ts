/** Shared by the copy tests: every string in strings.ts as a flat list, and file access for the scans. */
import { strings } from '../strings';

export type Variant = 'text' | 'ios' | 'android' | 'one' | 'other';

/** One value in strings.ts: a plain string, one side of a platform pair, or one plural form. */
export interface Entry {
  /** The dotted key, as strings.ts nests it: a pair's key has no `.ios` or `.one`. */
  key: string;
  variant: Variant;
  text: string;
}

const isPair = (node: object, a: string, b: string) => {
  const keys = Object.keys(node);
  return keys.length === 2 && keys.includes(a) && keys.includes(b);
};

/** A no-break space only decides where a line may end. To the rules, and in DESIGN.md, it's a space. */
export const plain = (text: string) => text.replaceAll('\u00a0', ' ');

/** Every value in `strings`, including both sides of every platform pair and both plural forms (8.3.4 step 1). */
export function entries(node: object = strings, path: string[] = []): Entry[] {
  const out: Entry[] = [];
  for (const [name, value] of Object.entries(node)) {
    const key = [...path, name].join('.');
    if (typeof value === 'string') out.push({ key, variant: 'text', text: plain(value) });
    else if (isPair(value, 'ios', 'android'))
      out.push({ key, variant: 'ios', text: plain(value.ios) }, { key, variant: 'android', text: plain(value.android) });
    else if (isPair(value, 'one', 'other'))
      out.push({ key, variant: 'one', text: plain(value.one) }, { key, variant: 'other', text: plain(value.other) });
    else if (typeof value === 'object' && value !== null) out.push(...entries(value, [...path, name]));
    else throw new Error(`${key} is neither a string, a pair nor a group`);
  }
  return out;
}

/** "dock.caption.video (ios)" */
export const label = (entry: Entry) => (entry.variant === 'text' ? entry.key : `${entry.key} (${entry.variant})`);

/** The {placeholder} names in a string, in order of first use. */
export const placeholdersIn = (text: string) => [...new Set(Array.from(text.matchAll(/\{(\w+)\}/g), (match) => match[1]))];

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const fs: {
  readFileSync(file: string, encoding: 'utf8'): string;
  readdirSync(directory: string, options: { withFileTypes: true }): { name: string; isDirectory(): boolean; isFile(): boolean }[];
  existsSync(file: string): boolean;
} = nodeRequire('node:fs');
const path: { dirname(file: string): string; join(...parts: string[]): string; relative(from: string, to: string): string } =
  nodeRequire('node:path');

/** The repository root. */
const ROOT = path.dirname(nodeRequire.resolve('../../../package.json'));

/** A file's text, by its path from the repository root. */
export const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');

/** The files under a directory (from the repository root) whose names match, as paths from the root; [] if it doesn't exist. */
export function filesUnder(directory: string, name: RegExp): string[] {
  const absolute = path.join(ROOT, directory);
  if (!fs.existsSync(absolute)) return [];
  const found: string[] = [];
  for (const item of fs.readdirSync(absolute, { withFileTypes: true })) {
    const child = path.join(directory, item.name);
    if (item.isDirectory()) found.push(...filesUnder(child, name));
    else if (item.isFile() && name.test(item.name)) found.push(child);
  }
  return found.sort();
}
