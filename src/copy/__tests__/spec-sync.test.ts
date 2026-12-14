/**
 * strings.ts and forbidden.ts against docs/DESIGN.md, read at test time: every key and string of 10.4 verbatim
 * (both directions, every platform side and plural form, the one-platform markers), the Photos/Gallery table of
 * 10.3, the input hints of 10.2, and FORBIDDEN_COPY and the allow-list of 8.3.2 and 8.3.3. A copy change goes into
 * the spec and strings.ts together.
 */
import { describe, expect, it } from 'vitest';

import { FORBIDDEN_COPY, NO_ACCOUNT_KEYS } from '../forbidden';
import { ANDROID_ONLY, IOS_ONLY, strings } from '../strings';
import { copyFor } from '../t';
import { entries, read } from './entries';

const DESIGN = read('docs/DESIGN.md');

/** The text from a heading to the next heading of the same or a higher level. */
function section(heading: string): string {
  const level = heading.indexOf(' ');
  const start = DESIGN.indexOf(`\n${heading}`);
  if (start === -1) throw new Error(`DESIGN.md has no "${heading}"`);
  const rest = DESIGN.slice(start + heading.length + 1);
  const next = new RegExp(`\\n#{1,${level}} `).exec(rest);
  return DESIGN.slice(start, next ? start + heading.length + 1 + next.index : undefined);
}

/** The cells of each table row in `text` whose first cell is a backticked key. */
const rows = (text: string) =>
  text
    .split('\n')
    .filter((line) => line.startsWith('| `'))
    .map((line) =>
      line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );

const unquote = (cell: string) => {
  const match = /^"(.*)"$/.exec(cell);
  if (!match) throw new Error(`Not a quoted string: ${cell}`);
  return match[1];
};

/** A blockquote following `marker`, with its paragraphs separated by one blank line. */
function blockquote(text: string, marker: string): string {
  const lines = text
    .slice(text.indexOf(marker) + marker.length)
    .split('\n')
    .slice(1);
  const quoted: string[] = [];
  for (const line of lines) {
    if (line === '' && quoted.length === 0) continue;
    if (!line.startsWith('>')) break;
    quoted.push(line.replace(/^> ?/, ''));
  }
  return quoted.join('\n');
}

describe('10.4 strings', () => {
  const STRINGS = section('### 10.4 Strings');
  const table = rows(STRINGS);

  /** The spec's value for each entry: "key (variant)" → text. */
  function specEntries(): Map<string, string> {
    const spec = new Map<string, string>();
    for (const [cell, text, android] of table) {
      const key = cell.slice(1, -1);
      if (key === 'privacy.body') {
        spec.set('privacy.body (ios)', blockquote(STRINGS, '`privacy.body`, iOS:'));
        spec.set('privacy.body (android)', blockquote(STRINGS, '`privacy.body`, Android:'));
      } else if (/\.(one|other)$/.test(key) && !key.startsWith('input.thing.')) {
        const [, pair, form] = /^(.*)\.(one|other)$/.exec(key) ?? [];
        spec.set(`${pair} (${form})`, unquote(text));
      } else if (android.startsWith('"')) {
        spec.set(`${key} (ios)`, unquote(text));
        spec.set(`${key} (android)`, unquote(android));
      } else {
        if (android && android !== 'iOS only' && android !== 'Android only')
          throw new Error(`Unexpected Android cell for ${key}: ${android}`);
        spec.set(key, unquote(text));
      }
    }
    return spec;
  }

  it('reads the whole table', () => {
    expect(table.length).toBeGreaterThan(360);
  });

  it('has exactly the keys of 10.4, each verbatim on every side and in every form', () => {
    const ours = new Map(entries().map((entry) => [entry.variant === 'text' ? entry.key : `${entry.key} (${entry.variant})`, entry.text]));
    const spec = specEntries();
    expect([...ours.keys()].filter((key) => !spec.has(key))).toEqual([]);
    expect([...spec.keys()].filter((key) => !ours.has(key))).toEqual([]);
    expect([...ours].filter(([key, text]) => spec.get(key) !== text)).toEqual([]);
  });

  it('marks the same strings "iOS only" and "Android only"', () => {
    const marked = (marker: string) => table.filter((cells) => cells[2] === marker).map((cells) => cells[0].slice(1, -1));
    expect([...IOS_ONLY]).toEqual(marked('iOS only'));
    expect([...ANDROID_ONLY]).toEqual(marked('Android only'));
  });

  it('keeps the groups in the spec’s order', () => {
    const groups = [...STRINGS.matchAll(/^#### (\w+)$/gm)].map((match) => match[1]);
    expect(Object.keys(strings)).toEqual(groups);
  });
});

describe('10.3 Photos and Gallery', () => {
  it('pairs every key the table lists, with its iOS and Android text', () => {
    const labelRules = section('### 10.3 Label rules');
    const table = rows(labelRules.slice(labelRules.indexOf('**Photos and Gallery**')));
    expect(table.length).toBeGreaterThan(12);
    for (const [cell, iosText, androidText] of table) {
      const key = cell.slice(1, -1);
      // privacy.body's row describes the text ("Mentions Photos"); 10.4 quotes it, and the test above checks it.
      if (key === 'privacy.body') continue;
      const sides = entries().filter((entry) => entry.key === key);
      expect(Object.fromEntries(sides.map((entry) => [entry.variant, entry.text])), key).toEqual({
        ios: unquote(iosText),
        android: unquote(androidText),
      });
    }
  });
});

describe('10.2 input hints', () => {
  it('reads each caption from its key', () => {
    // Every body row: some start with plain text ("Android Paste link, …").
    const table = section('### 10.2 Input hints')
      .split('\n')
      .filter((line) => line.startsWith('| ') && !line.startsWith('| Parsed input'))
      .map((line) =>
        line
          .split('|')
          .slice(1, -1)
          .map((cell) => cell.trim()),
      );
    expect(table.length).toBe(20);
    let checked = 0;
    for (const side of ['ios', 'android'] as const) {
      const text = copyFor(side);
      for (const cells of table) {
        const caption = cells[3];
        const keyCell = cells[4];
        const keys = [...keyCell.matchAll(/`([\w.]+)`/g)].map((match) => match[1]);
        const quoted = [...caption.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
        if (quoted.length === 0) continue; // "The idle caption": the same key as the first row.
        // The first row gives both platforms: iOS: "…". Android: "…".
        const expected = quoted.length === 2 ? quoted[side === 'ios' ? 0 : 1] : quoted[0];
        const thing = keys.find((key) => key.startsWith('input.thing.'));
        let actual: string;
        if (thing) actual = text.t('input.hint.notPost', { thing: text.t(thing as `input.thing.${keyof typeof strings.input.thing}`) });
        else if (keys[0] === 'input.hint.otherSite') actual = text.t('input.hint.otherSite', { site: 'YouTube' });
        else actual = text.t(keys[0] as 'dock.caption.idle');
        expect(actual, `${side} ${keyCell}`).toBe(expected);
        checked++;
      }
    }
    expect(checked).toBe(38);
  });
});

describe('8.3 forbidden terms', () => {
  it('builds FORBIDDEN_COPY from exactly the patterns of 8.3.2, case-insensitive', () => {
    const block = section('#### 8.3.2 Forbidden terms');
    const patterns = [...block.matchAll(/String\.raw`([^`]+)`/g)].map((match) => match[1]);
    expect(patterns.length).toBe(13);
    expect(FORBIDDEN_COPY.source).toBe(patterns.join('|'));
    expect(FORBIDDEN_COPY.flags).toBe('i');
  });

  it('allow-lists exactly the keys of 8.3.3, whose texts match the table', () => {
    const table = rows(section('#### 8.3.3 The five allow-listed keys'));
    expect(table.map((cells) => cells[0].slice(1, -1))).toEqual([...NO_ACCOUNT_KEYS]);
    for (const [cell, text] of table) {
      const key = cell.slice(1, -1);
      if (key === 'privacy.body') continue; // "Section 10.4, group privacy"
      expect(copyFor('ios').t(key as 'privacy.promise'), key).toBe(unquote(text));
    }
  });
});
