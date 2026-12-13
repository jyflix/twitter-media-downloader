/**
 * The "From X" block (docs/DESIGN.md 8.3.6): its steps, its fixture table, and step 3 of the copy test (8.3.4), which
 * runs fromXText() on every tombstone fixture and on the synthetic list and asserts each result is empty or clean.
 */
import { describe, expect, it } from 'vitest';

import { FORBIDDEN_COPY, forbiddenWords } from '@/copy';
import { cleanTombstoneText, EngineError, type EngineErrorCode, normalizePost, type UnavailableReason } from '@/engine';
import tombstoneAge from '@/engine/__fixtures__/tombstone-age-restricted.json';
import tombstoneDeleted from '@/engine/__fixtures__/tombstone-deleted.json';
import tombstoneOther from '@/engine/__fixtures__/tombstone-other.json';
import tombstoneProtected from '@/engine/__fixtures__/tombstone-protected.json';
import tombstoneSuspended from '@/engine/__fixtures__/tombstone-suspended.json';
import tombstoneViolated from '@/engine/__fixtures__/tombstone-violated.json';
import tombstoneWithheld from '@/engine/__fixtures__/tombstone-withheld.json';

import { errorView } from '../error-view';
import { fromXText } from '../from-x';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const { readdirSync }: { readdirSync(directory: string): string[] } = nodeRequire('node:fs');
const { dirname }: { dirname(file: string): string } = nodeRequire('node:path');

const REASONS: Record<UnavailableReason, true> = {
  protected: true,
  suspended: true,
  age_restricted: true,
  sensitive: true,
  withheld: true,
  violated_rules: true,
  deleted: true,
  media_removed: true,
  other: true,
};

/** Every tombstone fixture (a test below fails when one is missing). */
const TOMBSTONES: [string, unknown][] = [
  ['tombstone-age-restricted', tombstoneAge],
  ['tombstone-deleted', tombstoneDeleted],
  ['tombstone-other', tombstoneOther],
  ['tombstone-protected', tombstoneProtected],
  ['tombstone-suspended', tombstoneSuspended],
  ['tombstone-violated', tombstoneViolated],
  ['tombstone-withheld', tombstoneWithheld],
];

/** 8.3.4, step 3. */
const SYNTHETIC = [
  "You're unable to view this Post because this account owner limits who can view their Posts. Learn more",
  'This Post is from an account that no longer exists. Learn more',
  "Age-restricted adult content. This content might not be appropriate for people under 18 years old. To view this media, you'll need to log in to X. Learn more",
  'Sign up for X to see this Post.',
  'Only approved followers can see this Post.',
  'Request to follow @nasa to see their Posts.',
  'You need to verify your age to view this content.',
  'This Post from @nasa has been withheld in Germany in response to a legal demand. Learn more',
  'This media has been disabled in response to a report by the copyright owner.',
];

/** The engine's error for a fixture, as normalizePost() throws it. */
function tombstoneError(raw: unknown): EngineError {
  try {
    normalizePost(raw, '1');
  } catch (error) {
    if (error instanceof EngineError) return error;
    throw error;
  }
  throw new Error('expected a tombstone');
}

/** The card a quote would sit in, and the block errorView() puts under it. */
function cardOf(error: EngineError) {
  const view = errorView(error, { phase: 'resolve', platform: 'ios', via: 'pasted' });
  if (!view) throw new Error('expected a card');
  return view;
}

const unavailable = (unavailableReason: UnavailableReason, xReason: string) =>
  new EngineError('unavailable', 'Unavailable', { unavailableReason, xReason });

/** A card that shares no long word with the quotes below. */
const PLAIN_CARD = { title: 'Gone', body: 'Nothing here.' };

describe('8.3.6 The "From X" block: fixtures', () => {
  it.each([
    ['tombstone-protected', tombstoneProtected, 'protected'],
    ['tombstone-suspended', tombstoneSuspended, 'suspended'],
    ['tombstone-age-restricted', tombstoneAge, 'age_restricted'],
    ['tombstone-violated', tombstoneViolated, 'violated_rules'],
    ['tombstone-deleted', tombstoneDeleted, 'deleted'],
  ] as const)('%s (%s): hidden', (_name, raw, reason) => {
    const error = tombstoneError(raw);
    expect(error.unavailableReason).toBe(reason);
    expect(fromXText(error, cardOf(error))).toBeUndefined();
    expect(cardOf(error).fromX).toBeUndefined();
  });

  it('tombstone-withheld (withheld): shown, because only 3 of its 10 long words are in the card', () => {
    const error = tombstoneError(tombstoneWithheld);
    expect(error.unavailableReason).toBe('withheld');
    const quote = '“This Post from @nasa has been withheld in Germany in response to a legal demand.”';
    expect(fromXText(error, cardOf(error))).toBe(quote);
    expect(cardOf(error).fromX).toEqual({ label: 'FROM X', text: quote });
  });

  it('tombstone-other (other): shown', () => {
    const error = tombstoneError(tombstoneOther);
    expect(error.unavailableReason).toBe('other');
    const quote = '“This media has been disabled in response to a report by the copyright owner.”';
    expect(fromXText(error, cardOf(error))).toBe(quote);
    expect(cardOf(error).fromX).toEqual({ label: 'FROM X', text: quote });
  });

  it('"This Post is unavailable. Learn more" (other): hidden, as 2 of its 3 long words are already in the card', () => {
    const error = unavailable('other', cleanTombstoneText('This Post is unavailable. Learn more'));
    expect(fromXText(error, cardOf(error))).toBeUndefined();
    expect(cardOf(error).fromX).toBeUndefined();
  });

  it('covers every tombstone fixture there is', () => {
    const directory = dirname(nodeRequire.resolve('../../../engine/__fixtures__/README.md'));
    const files = readdirSync(directory).filter((file) => file.startsWith('tombstone-') && file.endsWith('.json'));
    expect(TOMBSTONES.map(([name]) => `${name}.json`).sort()).toEqual(files.sort());
  });
});

describe('8.3.6 The "From X" block: steps', () => {
  it('1. only withheld and other can show the block', () => {
    const text = 'X keeps this media offline in Germany for now.';
    for (const reason of Object.keys(REASONS) as UnavailableReason[]) {
      const quote = fromXText(unavailable(reason, text), PLAIN_CARD);
      if (reason === 'withheld' || reason === 'other') expect(quote).toBe(`“${text}”`);
      else expect(quote).toBeUndefined();
    }
    for (const code of ['not_found', 'no_media', 'unknown'] as EngineErrorCode[]) {
      expect(fromXText({ code, xReason: text }, PLAIN_CARD)).toBeUndefined();
    }
  });

  it('2. the input is error.xReason; without one there is no block', () => {
    expect(fromXText({ code: 'unavailable', unavailableReason: 'other' }, PLAIN_CARD)).toBeUndefined();
    expect(fromXText({ code: 'unavailable', unavailableReason: 'other', xReason: '' }, PLAIN_CARD)).toBeUndefined();
    // A reason the engine left out counts as `other`.
    expect(fromXText({ code: 'unavailable', xReason: 'X keeps this media offline in Germany.' }, PLAIN_CARD)).toBe(
      '“X keeps this media offline in Germany.”',
    );
  });

  it('3. drops every sentence that matches FORBIDDEN_COPY', () => {
    const text = 'Only approved followers can see this Post. X keeps this media offline in Germany. Sign up to see more!';
    expect(fromXText(unavailable('other', text), PLAIN_CARD)).toBe('“X keeps this media offline in Germany.”');
  });

  it("3. drops sentences that point to X's help pages", () => {
    for (const pointer of ['Learn more', 'Read more.', 'Find out more about it.', 'Visit the Help Center.', 'See the help centre!']) {
      expect(fromXText(unavailable('withheld', `X keeps this media offline in Germany. ${pointer}`), PLAIN_CARD)).toBe(
        '“X keeps this media offline in Germany.”',
      );
    }
  });

  it('3. splits sentences the way cleanTombstoneText() does: after ".", "!", "?" or "…" and a space', () => {
    expect(fromXText(unavailable('other', 'X keeps this media offline… Log in to see it? It stays in Germany!'), PLAIN_CARD)).toBe(
      '“X keeps this media offline… It stays in Germany!”',
    );
  });

  it("4. joins with single spaces and trims, keeping X's wording and capitals", () => {
    expect(fromXText(unavailable('other', '  This Post is held\n in Germany.   Learn more  '), PLAIN_CARD)).toBe(
      '“This Post is held in Germany.”',
    );
  });

  it('5. hides the block when fewer than 12 characters are left', () => {
    expect(fromXText(unavailable('other', 'Not here.'), PLAIN_CARD)).toBeUndefined();
    expect(fromXText(unavailable('other', 'Held there.'), PLAIN_CARD)).toBeUndefined();
    expect(fromXText(unavailable('other', 'Held abroad.'), PLAIN_CARD)).toBe('“Held abroad.”');
  });

  it('6. over 200 characters, cuts after the last sentence that ends within 200', () => {
    const first = `X keeps this media offline in ${'Germany, '.repeat(10).trim()} for now.`;
    const second = 'The Post itself stays up everywhere else.';
    const third = 'Some regions see the media again after review by the local courts, usually within weeks.';
    const text = `${first} ${second} ${third}`;
    expect(text.length).toBeGreaterThan(200);
    expect(`${first} ${second}`.length).toBeLessThanOrEqual(200);
    expect(fromXText(unavailable('other', text), PLAIN_CARD)).toBe(`“${first} ${second}”`);
  });

  it('6. hides the block when no sentence ends within 200 characters', () => {
    const long = `X keeps this media offline in ${'Germany and '.repeat(20)}elsewhere.`;
    expect(long.length).toBeGreaterThan(200);
    expect(fromXText(unavailable('other', long), PLAIN_CARD)).toBeUndefined();
  });

  it("7. hides the block when 60% or more of its words of 4+ letters are in the card's title and body", () => {
    const card = { title: 'Alpha bravo', body: 'Charlie delta echo.' };
    // alpha, bravo, charlie of alpha, bravo, charlie, golf, hotel: 3 of 5.
    expect(fromXText(unavailable('other', 'Alpha bravo charlie golf hotel.'), card)).toBeUndefined();
    // alpha, bravo of alpha, bravo, kilo, golf, hotel: 2 of 5.
    expect(fromXText(unavailable('other', 'Alpha bravo kilo golf hotel.'), card)).toBe('“Alpha bravo kilo golf hotel.”');
    // Shorter words don't count, and case doesn't matter: alpha, bravo of alpha, bravo, zone.
    expect(fromXText(unavailable('other', 'ALPHA, bravo: on the zone.'), card)).toBeUndefined();
  });

  it('8. shows the text in curly quotes', () => {
    expect(fromXText(unavailable('withheld', 'X keeps this media offline in Germany.'), PLAIN_CARD)).toMatch(/^“[^“”]+”$/);
  });
});

describe("8.3.4 step 3: X's own words come out empty or clean", () => {
  const inputs = [
    ...TOMBSTONES.map(([name, raw]) => [name, tombstoneError(raw).xReason ?? ''] as const),
    ...SYNTHETIC.map((text) => [text, text] as const),
    ...SYNTHETIC.map((text) => [`${text} (cleaned)`, cleanTombstoneText(text)] as const),
  ];

  it.each(inputs)('%s', (_name, xReason) => {
    for (const reason of Object.keys(REASONS) as UnavailableReason[]) {
      const error = unavailable(reason, xReason);
      for (const card of [cardOf(error), PLAIN_CARD]) {
        const quote = fromXText(error, card) ?? '';
        expect(forbiddenWords(quote)).toEqual([]);
        expect(quote).not.toMatch(FORBIDDEN_COPY);
      }
    }
  });

  it('keeps what the synthetic list allows and drops the rest', () => {
    const quotes = SYNTHETIC.map((text) => fromXText(unavailable('other', text), PLAIN_CARD));
    expect(quotes).toEqual([
      undefined,
      undefined,
      '“Age-restricted adult content. This content might not be appropriate for people under 18 years old.”',
      undefined,
      undefined,
      undefined,
      undefined,
      '“This Post from @nasa has been withheld in Germany in response to a legal demand.”',
      '“This media has been disabled in response to a report by the copyright owner.”',
    ]);
  });
});
