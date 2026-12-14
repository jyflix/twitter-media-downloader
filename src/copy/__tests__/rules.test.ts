/**
 * The voice and label rules a test can check (DESIGN.md 10.1, 10.2, 10.3) and the error copy limits of 8.1, over
 * every string in strings.ts. Where the spec's own text departs from a general rule, the exemption names the key.
 */
import { describe, expect, it } from 'vitest';

import { ANDROID_ONLY, IOS_ONLY, strings } from '../strings';
import { copyFor } from '../t';
import { type Entry, entries, label, placeholdersIn } from './entries';

const all = entries();
const textsOf = (key: string) => all.filter((entry) => entry.key === key);
const offenders = (test: (entry: Entry) => boolean) => all.filter(test).map(label);

/** `{ key, sides }` for each pair group in strings.ts. */
function pairs(kind: 'platform' | 'plural') {
  const [a, b] = kind === 'platform' ? (['ios', 'android'] as const) : (['one', 'other'] as const);
  const found = new Map<string, Record<string, string>>();
  for (const entry of all) {
    if (entry.variant !== a && entry.variant !== b) continue;
    found.set(entry.key, { ...found.get(entry.key), [entry.variant]: entry.text });
  }
  return [...found].map(([key, sides]) => ({ key, first: sides[a], second: sides[b] }));
}

/**
 * The `error` group by what each string is on screen (8.1): card titles and bodies (variant A and the Library and
 * Settings cards of 8.9), Dock notice lines (variant B), and the rest (buttons, captions, labels).
 */
const NOTICE_TITLES = [
  'error.downloadStopped.title',
  'error.downloadNotStarted.title',
  'error.transferUnknown.title',
  'error.storage.title',
  'error.permission.title',
  'error.saveFailed.title',
  'error.partial.download',
  'error.partial.save',
];
const OTHER_ERROR_STRINGS =
  /^error\.(action\.|rateLimited\.(caption|captionLong|retryNow|retryNowPlain)$|fromX\.label$|library\.actionsUnavailable$)/;
const ERROR_KINDS = {
  noticeTitle: (key: string) => NOTICE_TITLES.includes(key),
  noticeBody: (key: string) =>
    /^error\.(downloadStopped\.body|downloadNotStarted\.bodyRefused|transferUnknown\.body|storage\.body\.\w+|permission\.body\w+|saveFailed\.body\.\w+)$/.test(
      key,
    ),
  cardTitle: (key: string) =>
    key.startsWith('error.') &&
    !NOTICE_TITLES.includes(key) &&
    (/(\.title|Title)$/.test(key) || /^error\.cantSave\.(space|broadcast|article)$/.test(key)),
  cardBody: (key: string) =>
    key.startsWith('error.') &&
    !OTHER_ERROR_STRINGS.test(key) &&
    !NOTICE_TITLES.includes(key) &&
    !ERROR_KINDS.noticeBody(key) &&
    !ERROR_KINDS.cardTitle(key),
};

/** Text as long as it can get: placeholders filled with their widest real values. */
function widest(text: string): string {
  const WIDEST: Record<string, string> = {
    percent: '99%',
    // formatBytes never writes more than 3 digits and a 2-letter unit.
    size: '999 MB',
    // A post has at most 4 media items.
    saved: '4',
    total: '4',
    failed: '4',
    count: '4',
    // The longest known site name (src/engine/links.ts, 10.2) and the longest {thing}.
    site: 'Dailymotion',
    thing: copyFor('ios').t('input.thing.hashtag'),
  };
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    if (!(name in WIDEST)) throw new Error(`No widest value for ${match}`);
    return WIDEST[name];
  });
}

const words = (text: string) =>
  text
    .replace(/X Video/g, 'XVideo')
    .split(/\s+/)
    .filter(Boolean).length;
const sentences = (text: string) => text.split(/[.?](?:\s|$)/).filter((part) => part.trim()).length;

describe('structure', () => {
  it('has only strings, exact { ios, android } pairs and exact { one, other } pairs as leaves', () => {
    const misshapen: string[] = [];
    const walk = (node: object, path: string) => {
      const keys = Object.keys(node);
      if (keys.some((key) => key === 'ios' || key === 'android' || key === 'one')) {
        const platform = keys.length === 2 && keys.includes('ios') && keys.includes('android');
        const plural = keys.length === 2 && keys.includes('one') && keys.includes('other');
        if (!(platform || plural) || !Object.values(node).every((value) => typeof value === 'string')) misshapen.push(path);
        return;
      }
      for (const [key, value] of Object.entries(node)) {
        if (typeof value === 'object' && value !== null) walk(value, path ? `${path}.${key}` : key);
        else if (typeof value !== 'string') misshapen.push(`${path}.${key}`);
      }
    };
    walk(strings, '');
    expect(misshapen).toEqual([]);
  });

  it('writes placeholders only as {name}', () => {
    expect(
      offenders((entry) => entry.text.replace(/\{\w+\}/g, '').includes('{') || entry.text.replace(/\{\w+\}/g, '').includes('}')),
    ).toEqual([]);
  });

  it('has no empty strings, doubled spaces or stray line breaks', () => {
    expect(offenders((entry) => entry.text.trim() === '')).toEqual([]);
    expect(offenders((entry) => / {2}/.test(entry.text))).toEqual([]);
    // Only the privacy page has paragraphs, separated by one blank line.
    expect(offenders((entry) => entry.key !== 'privacy.body' && entry.text.includes('\n'))).toEqual([]);
    expect(offenders((entry) => entry.text.split('\n\n').some((paragraph) => paragraph.trim() === '' || paragraph.includes('\n')))).toEqual(
      [],
    );
  });

  it('pads only the fragments that are appended to other text', () => {
    expect(offenders((entry) => /^\s|\s$/.test(entry.text))).toEqual([
      'dock.primary.sizeSuffix',
      'library.row.time',
      'library.row.meta.position',
      'library.row.fileRemoved',
      'player.time',
      'settings.current',
      'offline.detail',
    ]);
  });
});

describe('platform pairs (10.3, 10.4)', () => {
  it('differ, since a pair exists only when Android says something else', () => {
    expect(pairs('platform').filter(({ first, second }) => first === second)).toEqual([]);
  });

  it('use the same placeholders on both sides', () => {
    const mismatched = pairs('platform').filter(
      ({ first, second }) => placeholdersIn(first).sort().join() !== placeholdersIn(second).sort().join(),
    );
    expect(mismatched).toEqual([]);
  });

  it('keep one-platform strings plain, and on one platform only', () => {
    const plain = (key: string) => textsOf(key).length === 1 && textsOf(key)[0].variant === 'text';
    expect([...IOS_ONLY, ...ANDROID_ONLY].filter((key) => !plain(key))).toEqual([]);
    expect(IOS_ONLY.filter((key) => (ANDROID_ONLY as readonly string[]).includes(key))).toEqual([]);
  });
});

describe('plural pairs (10.3, 9.4 plural())', () => {
  it('write "1" in the one form, never {count}', () => {
    expect(pairs('plural').filter(({ first }) => placeholdersIn(first).includes('count'))).toEqual([]);
  });

  it('keep every other placeholder of the other form in the one form', () => {
    // The one form may name the item instead of counting it: a11y.pill.saving says "saving {type}" for one item.
    const missing = pairs('plural').filter(({ first, second }) =>
      placeholdersIn(second).some((name) => name !== 'count' && !placeholdersIn(first).includes(name)),
    );
    expect(missing).toEqual([]);
  });

  it('never write a count of 1 in a Save label: the one form uses the type word', () => {
    for (const key of ['saveVideo', 'saveGif', 'savePhoto'] as const) {
      expect(strings.dock.primary[key].one).toMatch(/^Save (video|GIF|photo)$/);
    }
  });

  /**
   * Strings for two or more items, each with the key its caller uses for one item instead (10.4: "Delete one",
   * "Remove files, several", "count is 2 or more"), so none of them can read "1 items".
   */
  const SEVERAL_ONLY: Readonly<Record<string, string>> = {
    'dock.primary.saveItems': 'dock.primary.saveVideo',
    'transfers.pill.savingItems': 'transfers.pill.savingVideo',
    'transfers.pill.savedItems': 'transfers.pill.savedVideo',
    'toast.deletedItems': 'toast.deleted',
    'toast.filesRemoved': 'toast.fileRemoved',
    'toast.savedItemsToPhotos': 'toast.savedToPhotos',
    'a11y.progress.items': 'a11y.progress.video',
  };

  it('are used wherever a count comes before a plural noun, except in the strings for several items', () => {
    // "{count} items", "{seconds} seconds"; not "{count} selected" or "{saved} of {total}".
    const counted = all.filter(
      (entry) =>
        entry.variant !== 'one' &&
        entry.variant !== 'other' &&
        /\{(count|seconds|minutes|saved|failed|total|selected)\} \w+s\b/.test(entry.text),
    );
    expect([...new Set(counted.map((entry) => entry.key))].sort()).toEqual(Object.keys(SEVERAL_ONLY).sort());
  });

  it('give each string for several items a key for one', () => {
    expect(Object.values(SEVERAL_ONLY).filter((key) => textsOf(key).length === 0)).toEqual([]);
  });
});

describe('Photos and Gallery (10.3)', () => {
  // The media type: the Library filter, its empty state and the Storage legend. Never "Gallery".
  const MEDIA_TYPE = ['library.filter.photos', 'library.filterEmpty.photos.body', 'settings.storagePage.photos'];

  it('say Gallery only on the Android side, and Photos (the app) only on the iOS side', () => {
    expect(offenders((entry) => entry.variant !== 'android' && /Gallery/.test(entry.text))).toEqual([]);
    expect(offenders((entry) => entry.variant === 'android' && /\bPhotos\b/.test(entry.text))).toEqual([]);
  });

  it('are pairs wherever a string names the Photos app', () => {
    expect(
      offenders(
        (entry) =>
          entry.variant !== 'ios' && entry.variant !== 'android' && /\bPhotos\b/.test(entry.text) && !MEDIA_TYPE.includes(entry.key),
      ),
    ).toEqual([]);
  });
});

describe('paste wording (10.1 rule 10)', () => {
  // iOS taps the system Paste control; Android (and the iOS fallback button) says "Paste link".
  it('says "tap Paste" only on iOS', () => {
    expect(
      offenders(
        (entry) =>
          /\btap Paste\b(?! link)/i.test(entry.text) && entry.variant !== 'ios' && !(IOS_ONLY as readonly string[]).includes(entry.key),
      ),
    ).toEqual([]);
  });

  it('never says "Paste link" on the iOS side of a pair', () => {
    expect(offenders((entry) => entry.variant === 'ios' && /Paste link/.test(entry.text))).toEqual([]);
  });
});

describe('characters and punctuation (10.1 rules 7 and 8)', () => {
  it('has no exclamation marks', () => {
    expect(offenders((entry) => entry.text.includes('!'))).toEqual([]);
  });

  it('writes "…" (U+2026), never three periods', () => {
    expect(offenders((entry) => entry.text.includes('...'))).toEqual([]);
  });

  it('uses straight apostrophes, and curly double quotes only around quoted text', () => {
    expect(offenders((entry) => /[‘’"]/.test(entry.text))).toEqual([]);
    // Quoted text is a placeholder: the search query (X's own words are quoted by fromXText, not here).
    expect(offenders((entry) => /[“”]/.test(entry.text.replace(/“\{\w+\}”/g, '')))).toEqual([]);
    expect(offenders((entry) => /“/.test(entry.text))).toEqual(['library.noResults.title']);
  });

  it('separates facts with " · ", at most three facts in a row', () => {
    expect(offenders((entry) => /[^ ]·|·[^ ]/.test(entry.text))).toEqual([]);
    expect(offenders((entry) => (entry.text.match(/·/g) ?? []).length > 2)).toEqual([]);
  });

  it('leaves "~" to the size formatter, writes places with "›" and dimensions with "×"', () => {
    expect(offenders((entry) => entry.text.includes('~'))).toEqual([]);
    expect(offenders((entry) => / > /.test(entry.text))).toEqual([]);
    expect(offenders((entry) => /\}\s*[xX*]\s*\{/.test(entry.text))).toEqual([]);
  });

  it('ends no fragment with a period: titles, buttons, captions, toasts', () => {
    const fragment = (key: string) =>
      /(^|\.)(title|\w+Title)$/.test(key) ||
      key.startsWith('toast.') ||
      key.startsWith('error.action.') ||
      key.startsWith('dock.primary.') ||
      key.startsWith('dock.caption.') ||
      key.startsWith('error.partial.');
    expect(offenders((entry) => fragment(entry.key) && entry.text.endsWith('.'))).toEqual([]);
  });

  it('ends footnotes, error bodies and the privacy text with a period', () => {
    const sentence = (key: string) =>
      /\.footnote$/.test(key) ||
      (key.startsWith('privacy.') && key !== 'privacy.title') ||
      ERROR_KINDS.cardBody(key) ||
      ERROR_KINDS.noticeBody(key);
    expect(offenders((entry) => sentence(entry.key) && !entry.text.endsWith('.'))).toEqual([]);
  });
});

describe('words (10.1 rules 3 to 5)', () => {
  const plain = (entry: Entry) => entry.text.replace(/\{\w+\}/g, '');

  it('never speaks as "we", apologizes, or says Tweet, Twitter or user', () => {
    expect(offenders((entry) => /\b(we|us|our|ours)\b/i.test(plain(entry)))).toEqual([]);
    expect(offenders((entry) => /\b(sorry|oops)\b/i.test(plain(entry)))).toEqual([]);
    // Domain names stay (share help: "x.com, twitter.com and t.co links").
    expect(offenders((entry) => /\b(re)?tweet/i.test(plain(entry)) || /twitter(?!\.com)/i.test(plain(entry)))).toEqual([]);
    expect(offenders((entry) => /\busers?\b/i.test(plain(entry)))).toEqual([]);
  });

  it('avoids technical words: error, invalid, failed to, URL, request, server', () => {
    // "Copy error details" is the one "error" rule 3 allows. The privacy page's "X's servers" is the spec's own text.
    expect(offenders((entry) => /\berror\b/i.test(plain(entry)))).toEqual(['crash.copyDetails']);
    expect(offenders((entry) => /\b(invalid|failed to|urls?|request\w*)\b/i.test(plain(entry)))).toEqual([]);
    expect(offenders((entry) => /\bservers?\b/i.test(plain(entry)))).toEqual(['privacy.body (ios)', 'privacy.body (android)']);
  });

  it('says "failed" only in counts and as the DownloadCard status', () => {
    expect(offenders((entry) => /\bfailed\b/i.test(plain(entry)))).toEqual([
      'transfers.failedRow',
      'transfers.status.failed',
      'transfers.pill.failed (one)',
      'transfers.pill.failed (other)',
    ]);
  });
});

describe('spoken text (10.1 rule 12)', () => {
  it('uses words, not symbols, and never repeats the role', () => {
    const spoken = (entry: Entry) => entry.key.startsWith('a11y.');
    expect(offenders((entry) => spoken(entry) && /[·›×~@%…#&“”]/.test(entry.text))).toEqual([]);
    expect(offenders((entry) => spoken(entry) && /\bbutton\b/i.test(entry.text))).toEqual([]);
  });
});

describe('error copy (8.1)', () => {
  const errors = all.filter((entry) => entry.key.startsWith('error.'));

  it('sorts every error string into one kind', () => {
    const kinds = (key: string) =>
      [
        ERROR_KINDS.noticeTitle,
        ERROR_KINDS.noticeBody,
        ERROR_KINDS.cardTitle,
        ERROR_KINDS.cardBody,
        (k: string) => OTHER_ERROR_STRINGS.test(k),
      ].filter((kind) => kind(key)).length;
    expect(errors.filter((entry) => kinds(entry.key) !== 1).map(label)).toEqual([]);
    expect(errors.filter((entry) => ERROR_KINDS.noticeBody(entry.key)).length).toBeGreaterThanOrEqual(14);
  });

  it('titles say what happened in 6 words or fewer, without a period', () => {
    // "X Video" is one name: "Your Library needs a newer X Video" is six words. The partial-batch notices (8.8) are a
    // title-only notice of two facts, "Saved 3 of 4 · 1 couldn't download"; the 34-character notice limit bounds them.
    const PARTIAL = ['error.partial.download', 'error.partial.save'];
    const titles = errors.filter((entry) => ERROR_KINDS.cardTitle(entry.key) || ERROR_KINDS.noticeTitle(entry.key));
    expect(titles.length).toBeGreaterThan(30);
    expect(
      titles.filter((entry) => (words(entry.text) > 6 && !PARTIAL.includes(entry.key)) || entry.text.endsWith('.')).map(label),
    ).toEqual([]);
  });

  it('bodies are one or two full sentences', () => {
    const bodies = errors.filter((entry) => ERROR_KINDS.cardBody(entry.key) || ERROR_KINDS.noticeBody(entry.key));
    expect(bodies.length).toBeGreaterThan(40);
    expect(bodies.filter((entry) => sentences(entry.text) > 2 || !entry.text.endsWith('.')).map(label)).toEqual([]);
  });

  it('fits notice titles in 34 characters and bodies in 44, at their widest', () => {
    const over = (limit: number, test: (key: string) => boolean) =>
      errors
        .filter((entry) => test(entry.key) && widest(entry.text).length > limit)
        .map((entry) => `${label(entry)}: ${widest(entry.text)}`);
    expect(over(34, ERROR_KINDS.noticeTitle)).toEqual([]);
    expect(over(44, ERROR_KINDS.noticeBody)).toEqual([]);
    // Row 17's offline notice shares the layout.
    expect(widest(strings.dock.notice.offlineTitle).length).toBeLessThanOrEqual(34);
    expect(widest(strings.dock.notice.offlineBody).length).toBeLessThanOrEqual(44);
  });

  it('never says "error" or "failed", and never apologizes', () => {
    expect(errors.filter((entry) => /\b(error|failed|sorry|oops)\b/i.test(entry.text.replace(/\{\w+\}/g, ''))).map(label)).toEqual([]);
  });
});

describe('inline hints (10.2)', () => {
  it('fit the caption row: 46 characters at most, at their widest', () => {
    const hints = all.filter(
      (entry) =>
        /^input\.hint\./.test(entry.key) ||
        /^error\.cantSave\.(space|broadcast|article)$/.test(entry.key) ||
        entry.key === 'dock.caption.idle',
    );
    expect(hints.length).toBeGreaterThanOrEqual(12);
    expect(hints.filter((entry) => widest(entry.text).length > 46).map((entry) => `${label(entry)}: ${widest(entry.text)}`)).toEqual([]);
  });

  it('fit with every {thing} and every known site', () => {
    const ios = copyFor('ios');
    const things = Object.keys(strings.input.thing).map((thing) =>
      ios.t('input.hint.notPost', { thing: ios.t(`input.thing.${thing as keyof typeof strings.input.thing}`) }),
    );
    const SITES = [
      'YouTube',
      'Instagram',
      'TikTok',
      'Facebook',
      'Threads',
      'Reddit',
      'Bluesky',
      'Vimeo',
      'Twitch',
      'LinkedIn',
      'Snapchat',
      'Pinterest',
      'Dailymotion',
      'Tumblr',
      'Discord',
      'Spotify',
    ];
    const sites = SITES.map((site) => ios.t('input.hint.otherSite', { site }));
    expect([...things, ...sites].filter((hint) => hint.length > 46)).toEqual([]);
  });
});
