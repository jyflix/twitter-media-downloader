/**
 * The letter an avatar shows for an author without a usable picture (docs/DESIGN.md 9.8): the first letter or digit of the
 * display name, else of the handle, in upper case. Never one that looks like an X, in any script, because the app must not
 * show anything like X's logo.
 */

/** A letter or digit, with the combining marks that belong to it ("é" written as e + U+0301). */
const FIRST_LETTER = /[\p{L}\p{N}]\p{M}*/u;

/** Capitals that draw an X: Latin X, Greek Chi and Cyrillic Ha. Compatibility forms (Ｘ, 𝐗, ⅹ) fold into X first. */
const X_LIKE = new Set(['X', '\u03A7', '\u0425']);

/** The monogram, or null when the avatar shows the `user` icon instead: no letter or digit to take, or an X. */
export function monogram(name: string | undefined, handle: string | undefined): string | null {
  const match = FIRST_LETTER.exec(name ?? '') ?? FIRST_LETTER.exec(handle ?? '');
  if (!match) return null;
  const character = match[0];
  const upper = character.toLocaleUpperCase();
  // A letter that uppercases to several ("ß" → "SS") keeps its own form: the avatar holds one character.
  const shown = [...upper.normalize('NFC')].filter((point) => !/\p{M}/u.test(point)).length > 1 ? character : upper;
  return looksLikeX(shown) ? null : shown;
}

/** Whether a character's base letter, folded to its plain capital, draws an X. */
function looksLikeX(character: string): boolean {
  const base = [...character.normalize('NFKD')][0] ?? '';
  return X_LIKE.has(base.toLocaleUpperCase());
}
