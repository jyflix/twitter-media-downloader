/**
 * The "From X" block of an error card (docs/DESIGN.md 8.3.6). When X says why a post can't be shown (its "tombstone" text),
 * the card quotes that, but only when it adds something to the card's own words, and never a sentence that asks for a
 * sign-in: the app has none, so none of its texts may mention one (8.3.1).
 */
import { FORBIDDEN_COPY } from '@/copy';
import type { EngineErrorCode, UnavailableReason } from '@/engine';

/** The card says all there is to say about every other reason, and X's text for those often asks for a sign-in. */
const QUOTED_REASONS: ReadonlySet<UnavailableReason> = new Set(['withheld', 'other']);
/** X's pointers to its help pages, which mean nothing without the link. */
const MORE_LINK = /\b(?:learn|read|find out) more\b|\bhelp cent(?:er|re)\b/i;
const MIN_LENGTH = 12;
const MAX_LENGTH = 200;
const MIN_WORD_LETTERS = 4;
/** With this share of its long words already on the card, the quote adds nothing. */
const REPEAT_SHARE = 0.6;

/** The fields of an EngineError it reads. */
interface FromXSource {
  readonly code: EngineErrorCode;
  readonly unavailableReason?: UnavailableReason;
  /** X's tombstone text, already cleaned by the engine's cleanTombstoneText(). */
  readonly xReason?: string;
}

/** The card the quote would sit in. */
interface CardText {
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

/** The words long enough to compare, in lower case. */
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
  // The whole text once more: joined sentences could make a phrase that none of them had.
  if (text.length < MIN_LENGTH || FORBIDDEN_COPY.test(text)) return undefined;
  const words = longWords(text);
  const cardWords = new Set(longWords(`${card.title ?? ''} ${card.body ?? ''}`));
  const repeated = words.filter((word) => cardWords.has(word)).length;
  if (words.length > 0 && repeated / words.length >= REPEAT_SHARE) return undefined;
  return `“${text}”`;
}
