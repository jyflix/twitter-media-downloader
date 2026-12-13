/**
 * The "From X" block (docs/DESIGN.md 8.3.6, 6.18): an `unavailable` card quotes X's own tombstone text only when it
 * adds something the card's copy doesn't say, and never a sentence that breaks the no-sign-in rule (hard rule 1).
 */
import { FORBIDDEN_COPY } from '@/copy';
import type { EngineErrorCode, UnavailableReason } from '@/engine';

/** Every other reason has complete copy of its own, and X's text for them often breaks hard rule 1 (step 1). */
const QUOTED_REASONS: ReadonlySet<UnavailableReason> = new Set(['withheld', 'other']);
/** X's pointers to its help pages, which mean nothing without the link (step 3). */
const MORE_LINK = /\b(?:learn|read|find out) more\b|\bhelp cent(?:er|re)\b/i;
const MIN_LENGTH = 12;
const MAX_LENGTH = 200;
const MIN_WORD_LETTERS = 4;
/** From this share of its long words already in the card, the quote adds nothing (step 7). */
const REPEAT_SHARE = 0.6;

/** The fields of an EngineError the block reads. */
export interface FromXSource {
  readonly code: EngineErrorCode;
  readonly unavailableReason?: UnavailableReason;
  /** X's tombstone text, already cleaned by the engine's cleanTombstoneText(). */
  readonly xReason?: string;
}

/** The card the quote would sit in. */
export interface CardText {
  readonly title?: string;
  readonly body?: string;
}

/** Sentences, split the way the engine's cleanTombstoneText() splits them: after ".", "!", "?" or "…" and a space. */
function sentencesOf(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/([.!?…]) /g, '$1\n')
    .split('\n')
    .filter(Boolean);
}

/** The words of 4 or more letters, lowercased, split on anything that isn't a letter. */
function longWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((word) => word.length >= MIN_WORD_LETTERS);
}

/** The quote in curly quotes (“…”), or undefined when the card shows no "From X" block. */
export function fromXText(error: FromXSource, card: CardText): string | undefined {
  if (error.code !== 'unavailable' || !QUOTED_REASONS.has(error.unavailableReason ?? 'other') || !error.xReason) return undefined;
  const sentences = sentencesOf(error.xReason).filter((sentence) => !FORBIDDEN_COPY.test(sentence) && !MORE_LINK.test(sentence));
  // Joined with single spaces, and cut after the last sentence that ends within 200 characters.
  let text = '';
  for (const sentence of sentences) {
    const longer = text ? `${text} ${sentence}` : sentence;
    if (longer.length > MAX_LENGTH) break;
    text = longer;
  }
  // The length rule applies to what is left after the cut, too. The whole-text check is a backstop for the rule.
  if (text.length < MIN_LENGTH || FORBIDDEN_COPY.test(text)) return undefined;
  const words = longWords(text);
  const cardWords = new Set(longWords(`${card.title ?? ''} ${card.body ?? ''}`));
  const repeated = words.filter((word) => cardWords.has(word)).length;
  if (words.length > 0 && repeated / words.length >= REPEAT_SHARE) return undefined;
  return `“${text}”`;
}
