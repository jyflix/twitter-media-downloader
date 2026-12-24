import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseInput, parseXPath } from '@/engine/links';
import type { ParsedInput } from '@/engine/types';
import { parseInput as parseInputSimply } from './links-reference';

/** `unit` repeated to `length` characters. */
const fill = (unit: string, length = 100_000) => unit.repeat(Math.ceil(length / unit.length)).slice(0, length);

/**
 * 100,000 characters each: text the simple search of ./links-reference takes seconds over (long words, "a.b.c…" runs,
 * punctuation after a link, many "pinterest." labels) and text packed with links that each have to be looked at.
 */
const LONG_INPUTS: readonly (readonly [string, () => string, ParsedInput['kind']])[] = [
  ['letters', () => fill('a'), 'invalid'],
  ['capitals', () => fill('A'), 'invalid'],
  ['digits', () => fill('1'), 'invalid'],
  ['hyphenated', () => fill('a-'), 'invalid'],
  ['words', () => fill('lorem ipsum dolor '), 'invalid'],
  ['a dotted run', () => fill('a.'), 'invalid'],
  ['a dotted run of digits', () => fill('1.'), 'invalid'],
  ['doubled dots', () => fill('a..'), 'invalid'],
  ['a host without a top-level domain', () => fill('ab.c1.'), 'invalid'],
  ['"http" over and over', () => fill('hTtP'), 'invalid'],
  ['schemes without hosts', () => fill('http://'), 'invalid'],
  ['schemes glued to words', () => fill('xhttps://a'), 'invalid'],
  ['schemes before dots', () => fill('https://.'), 'invalid'],
  ['a scheme before a dotted run', () => `https://${fill('a.')}`, 'invalid'],
  ['a link ending in dots', () => `x.com/${fill('.')}a`, 'x_other'],
  ['a link ending in punctuation', () => `x.com/${fill('.,;:!?)')}a`, 'x_other'],
  ['a host of "pinterest." labels', () => `${fill('pinterest.', 99_995)}1a.bc`, 'invalid'],
  ['a link to a host of "pinterest." labels', () => `https://${fill('pinterest.', 99_987)}1a.bc`, 'other_site'],
  ['a host of "nitter." labels', () => `${fill('nitter.', 99_997)}com`, 'invalid'],
  ['a link with 50,000 path segments', () => `x.com/${fill('a/', 99_994)}`, 'x_other'],
  ['a post link after 99,970 letters', () => `${fill('a', 99_970)} https://x.com/a/status/1`, 'post'],
  ['CJK text', () => fill('你好'), 'invalid'],
  ['emoji', () => fill('😀'), 'invalid'],
  ['short hosts', () => fill('a.co '), 'invalid'],
  ['short hosts and commas', () => fill('ab.cd,'), 'invalid'],
  ['links to other sites', () => fill('https://ab.cd '), 'other_site'],
  ['e-mail addresses', () => fill('me@x.com '), 'invalid'],
  ['short links without paths', () => fill('t.co/ '), 'invalid'],
  ['X profile links', () => fill('x.com/a '), 'x_other'],
  ['X links that are almost posts', () => fill('x.com/a/status/1a '), 'x_other'],
  ['X links with stray "%"', () => fill('x.com/% '), 'x_other'],
  ['mirror links that are not posts', () => fill('fxtwitter.com/a '), 'invalid'],
];

describe('parseInput: long input', () => {
  // Generous on purpose, for slow machines: each of these takes a few milliseconds in Node (under 20 even on the first
  // run in a fresh process), while the simple search takes 0.6 to 7.7 seconds over thirteen of them.
  const BOUND_MS = 200;

  it.each(LONG_INPUTS)('reads %s in linear time', (_name, make, kind) => {
    const input = make();
    const start = performance.now();
    const result = parseInput(input);
    const elapsed = performance.now() - start;
    expect(result.kind).toBe(kind);
    expect(elapsed).toBeLessThan(BOUND_MS);
  });
});

/** A small seeded generator (mulberry32), so every run tries the same inputs. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SCHEMES = ['', '', 'https://', 'http://', 'HTTPS://', 'https:/', '//', 'ftp://'];
const HOSTS = [
  ...['x.com', 'X.com', 'twitter.com', 'www.x.com', 'm.twitter.com', 'mobile.x.com', 'ww.x.com', 'x.com.evil.com', 'user@x.com', 'x.com.'],
  ...['fxtwitter.com', 'd.fxtwitter.com', 'vxtwitter.com', 'fixupx.com', 'fixvx.com', 'twittpr.com', 'xcancel.com', 'nitter.net'],
  ...['nitter.poast.org', 'xnitter.de', 't.co', 'pic.x.com', 'pic.twitter.com', 'youtube.com', 'www.youtube.com', 'youtu.be'],
  ...['pinterest.com', 'pinterest.co.uk', 'pinterest.discord.com', 'pinterest.youtube.com', 'pin.it', 'example.com', 'a.co', '1a.co'],
  ...['t.me', 'news.t.me', 'www.telegram.org', 'pinterest.t.me', '-a.co', 'a.b1', 'localhost', 'x.c'],
];
const PORTS = ['', '', '', ':443', ':80', ':', ':123456', ':8a'];
const SEGMENTS = [
  ...['i', 'I', 'status', 'Status', 'statuses', 'web', 'videos', 'tweet', 'cards', 'tfw', 'v1', 'video', 'photo', 'SpaceX', 'a_b'],
  ...['home', 'search', 'explore', 'hashtag', 'messages', 'spaces', 'broadcasts', 'lists', 'communities', 'article', 'chat', 'likes'],
  ...['1', '2', '20', '100', '1234567890123456789', '00012', '1.mp4', '1.json', '1a', '12345678901234567890123', '%31', '%73tatus'],
  ...['stat%75s', '%2F', '%E2%84%AA', '%ff', '%', '%C4%B0', '%69', ''],
];
const QUERIES = ['', '', '?s=20', '?q=x', '?a=1&q=2', '?', '?t=1#', '&q=1'];
const FRAGMENTS = ['', '', '#x', '#', '#/status/1'];
const TRAILING = ['', '', '.', ',', ')', '...', '?!', '"', '’', '>'];
const BEFORE = ['', '', 'see ', 'look:', '(', '"', 'me@', 'a', '.', 'so good...', '你好', '😀', '_', '-'];
const AFTER = ['', '', ' thanks', ' ', '你好', '\n', 'x', '@', '/'];
const POST_PATHS = [
  ['@user', 'status', '@id'],
  ['@user', 'statuses', '@id'],
  ['i', 'status', '@id'],
  ['i', 'web', 'status', '@id'],
  ['i', 'videos', '@id'],
  ['i', 'videos', 'tweet', '@id'],
  ['i', 'cards', 'tfw', 'v1', '@id'],
  ['status', '@id'],
  ['statuses', '@id'],
];
const USERS = ['SpaceX', 'jack', 'a_b', 'x', 'abcdefghijklmnop', 'a'.repeat(51), '%53paceX', 'i', 'home'];
const IDS = ['1', '20', '1234567890123456789', '00012', '1.mp4', '1.JSON', '1a', '12345678901234567890123', '%31%32', '0'];
const WORDS = [...SEGMENTS, ...HOSTS, ...SCHEMES, ...TRAILING, ...BEFORE, 'h', 'http', 'https', '.com', '..', '/', ':', '@', '?', '#'];

/** Inputs of three shapes: links of every kind with things around them, post links bent out of shape, and word soup. */
function generatedInputs(count: number, seed: number): string[] {
  const next = random(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)] as T;
  const around = (link: string) => pick(BEFORE) + link + pick(QUERIES) + pick(FRAGMENTS) + pick(TRAILING) + pick(AFTER);
  const link = () => {
    const segments = Array.from({ length: Math.floor(next() * 7) }, () => pick(SEGMENTS));
    return around(pick(SCHEMES) + pick(HOSTS) + pick(PORTS) + (segments.length ? `/${segments.join('/')}` : pick(['', '/'])));
  };
  const postLink = () => {
    const bend = (segment: string) => {
      const roll = next();
      if (roll < 0.1) return segment.toUpperCase();
      if (roll < 0.15) return segment.replace(/[a-z]/, (letter) => `%${letter.charCodeAt(0).toString(16)}`);
      return roll < 0.18 ? segment + pick(['%', '%ff', '%E2%84%AA', '.']) : segment;
    };
    const segments = pick(POST_PATHS).map((part) => bend(part === '@user' ? pick(USERS) : part === '@id' ? pick(IDS) : part));
    if (next() < 0.4) segments.push(pick(['video', 'photo', 'Video']), pick(['1', '2', '0', '10', '100', 'a']));
    if (next() < 0.1) segments.splice(Math.floor(next() * segments.length), 0, pick(['', 'x', '1']));
    return around(`${pick(SCHEMES)}${pick(HOSTS)}${pick(PORTS)}/${segments.join('/')}`);
  };
  const soup = () => Array.from({ length: 1 + Math.floor(next() * 14) }, () => pick(WORDS)).join('');
  return Array.from({ length: count }, (_, index) => {
    if (index % 3 === 2) return soup();
    return Array.from({ length: 1 + Math.floor(next() * 3) }, () => (next() < 0.5 ? postLink() : link())).join(pick([' ', '', '\n', ', ']));
  });
}

describe('parseInput: the same answers as the simple version', () => {
  const differences = (inputs: readonly string[]) =>
    inputs
      .map((input) => ({ input, simple: parseInputSimply(input), now: parseInput(input) }))
      .filter(({ simple, now }) => JSON.stringify(simple) !== JSON.stringify(now));

  it('for 20,000 generated inputs, every kind of answer among them', () => {
    const inputs = generatedInputs(20_000, 1);
    expect(differences(inputs)).toEqual([]);
    const kinds = new Set(inputs.map((input) => parseInputSimply(input).kind));
    expect([...kinds].sort()).toEqual(['empty', 'invalid', 'other_site', 'post', 'short_link', 'x_other']);
  });

  it('for the long inputs, cut short enough for the simple search', () => {
    const inputs = LONG_INPUTS.flatMap(([, make]) => {
      const start = make().slice(0, 2_000);
      return [start, start.slice(1), `${start} https://x.com/a/status/12`, `see ${start}.`];
    });
    expect(differences(inputs)).toEqual([]);
  });

  it.each<[string, ParsedInput]>([
    // Without a scheme, "x.com:443" reads as the scheme "x.com", so the link is dropped; with one, the port is.
    ['x.com:443/SpaceX/status/20', { kind: 'invalid' }],
    [
      'https://x.com:443/SpaceX/status/20',
      {
        kind: 'post',
        id: '20',
        url: 'https://x.com/SpaceX/status/20',
        handle: 'SpaceX',
        source: 'x',
        matched: 'https://x.com:443/SpaceX/status/20',
      },
    ],
    // Posts are still found after an X page, also when escapes spell their path.
    [
      'x.com/home x.com/i/%73tatus/%31%32',
      { kind: 'post', id: '12', url: 'https://x.com/i/status/12', source: 'x', matched: 'x.com/i/%73tatus/%31%32' },
    ],
    ['x.com/home x.com/i/status/12%', { kind: 'x_other', what: 'home', url: 'x.com/home' }],
    [
      'fxtwitter.com/%41 fxtwitter.com/a/status/3',
      { kind: 'post', id: '3', url: 'https://x.com/a/status/3', handle: 'a', source: 'mirror', matched: 'fxtwitter.com/a/status/3' },
    ],
    [
      'x.com/a/status/5/%',
      { kind: 'post', id: '5', url: 'https://x.com/a/status/5', handle: 'a', source: 'x', matched: 'x.com/a/status/5/%' },
    ],
    // Sites are checked in order: Pinterest comes before Discord and after YouTube.
    ['pinterest.discord.com', { kind: 'other_site', host: 'pinterest.discord.com', site: 'Pinterest', url: 'pinterest.discord.com' }],
    ['pinterest.youtube.com', { kind: 'other_site', host: 'pinterest.youtube.com', site: 'YouTube', url: 'pinterest.youtube.com' }],
    ['t.co/ t.co/abc t.co/def', { kind: 'short_link', url: 'https://t.co/abc', matched: 't.co/abc' }],
    ['a.b.c.d.example.com/x https://ok.example', { kind: 'other_site', host: 'ok.example', url: 'https://ok.example' }],
  ])('%s', (input, expected) => {
    expect(parseInput(input)).toEqual(expected);
    expect(parseInputSimply(input)).toEqual(expected);
  });
});

describe('parseInput: links after the answer is narrowed down', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('skips X and mirror links that cannot be posts without reading their paths', () => {
    // Decoding is the part of reading a path that shows: "%41" would be decoded if these paths were read.
    const decode = vi.spyOn(globalThis, 'decodeURIComponent');
    const input = `x.com/home ${fill('x.com/%41 fxtwitter.com/%41 ', 5_000)}`;
    expect(parseInput(input)).toEqual({ kind: 'x_other', what: 'home', url: 'x.com/home' });
    expect(decode).not.toHaveBeenCalled();
    expect(parseInput(`${input} x.com/i/status/%31`)).toMatchObject({ kind: 'post', id: '1' });
    expect(decode).toHaveBeenCalledWith('%31');
  });
});

describe('parseXPath: percent-encoding', () => {
  const decodeOriginal = decodeURIComponent;
  const accepts = (text: string) => {
    try {
      decodeOriginal(text);
      return true;
    } catch {
      return false;
    }
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('never makes decodeURIComponent throw, which takes microseconds each time', () => {
    const decode = vi.spyOn(globalThis, 'decodeURIComponent');
    const result = parseXPath('/%/a%2/%ff/%C0%80/%ED%A0%80/%F4%90%80%80/%E2%84/x%E2%84%AA/status/%31');
    expect(result).toEqual({ kind: 'x_other', what: 'other' });
    expect(decode.mock.calls).toEqual([['x%E2%84%AA'], ['%31']]);
    expect(decode.mock.results.every((call) => call.type === 'return')).toBe(true);
  });

  it('decodes a segment exactly when decodeURIComponent accepts it', () => {
    const hex = (byte: number) => `%${byte.toString(16).padStart(2, '0')}`;
    // Every escaped byte and pair of bytes, and three- and four-byte sequences with every lead and second byte.
    const segments: string[] = ['%', '%4', '%4g', '%g4', 'a%', '%%41', '%41%', '%C3%A', '%C3A9', 'x%41y', '%e2%84%aa'];
    for (let lead = 0; lead < 256; lead++) {
      segments.push(hex(lead), hex(lead).toUpperCase());
      for (let second = 0; second < 256; second++) {
        segments.push(hex(lead) + hex(second));
        if (lead < 0xe0) continue;
        for (const last of [0x7f, 0x80, 0xbf, 0xc0]) {
          segments.push(hex(lead) + hex(second) + hex(last));
          if (lead >= 0xf0) segments.push(hex(lead) + hex(second) + hex(0x80) + hex(last));
        }
      }
    }
    const decode = vi.spyOn(globalThis, 'decodeURIComponent');
    parseXPath(`/${segments.join('/')}`);
    const decoded = new Set(decode.mock.calls.map(([segment]) => segment));
    expect(segments.filter((segment) => decoded.has(segment) !== accepts(segment))).toEqual([]);
    expect(decoded.size).toBeGreaterThan(20_000);
  });
});
