/**
 * The avatar monogram of docs/DESIGN.md 9.8: the fallback for an author with no usable avatar. One character, the
 * first letter or digit of the display name, else of the handle, uppercased. When that character would draw an X
 * (in any script or width), or neither name nor handle has a letter or digit, there is no monogram and the `user`
 * icon shows instead, so no X-like glyph ever appears in an avatar (0.2).
 */

/** A letter or digit, with the combining marks that belong to it ("é" written as e + U+0301). */
const FIRST_LETTER = /[\p{L}\p{N}]\p{M}*/u;

/** Capitals that draw an X: Latin X, Greek Chi and Cyrillic Ha. Compatibility forms (Ｘ, 𝐗, ⅹ) fold into X first. */
const X_LIKE = new Set(['X', '\u03A7', '\u0425']);

/** The monogram for an author, or null when the `user` icon shows instead. */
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
