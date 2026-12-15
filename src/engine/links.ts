/**
 * Smart link detection for the single input. Pure, synchronous and allocation-light so it can run
 * on every keystroke.
 *
 * Accepts x.com / twitter.com post links in every common shape (mobile hosts, /i/status, /i/web/status,
 * /statuses, /video/N and /photo/N suffixes, tracking parameters), mirror domains (fxtwitter, vxtwitter,
 * fixupx, fixvx, twittpr, xcancel, nitter instances), scheme-less links, links buried in other text,
 * short links (t.co), and bare post IDs.
 *
 * Time is linear in the length of the input, whatever it holds: 100,000 pasted characters take milliseconds.
 */
import { parseTelegramPath, TELEGRAM_HOSTS, telegramId, telegramPostUrl } from './telegram';
import type { ParsedInput, XOtherKind } from './types';

const X_HOST = /^(?:(?:www|m|mobile)\.)?(?:x|twitter)\.com$/;
/** Two labels each, like every domain in OTHER_SITES (see lastTwoLabels). */
const MIRROR_DOMAINS = new Set(['fxtwitter.com', 'fixupx.com', 'vxtwitter.com', 'fixvx.com', 'twittpr.com', 'xcancel.com', 'nitter.net']);
const SHORT_HOSTS = new Set(['t.co', 'pic.x.com', 'pic.twitter.com']);

/**
 * Other sites people paste, checked in order: a host is on a site when it is one of the site's domains or ends with
 * "." and one. Every domain has two labels (see lastTwoLabels).
 */
const OTHER_SITES: readonly (readonly [string, readonly string[]])[] = [
  ['YouTube', ['youtube.com', 'youtu.be', 'youtube-nocookie.com']],
  ['Instagram', ['instagram.com', 'instagr.am']],
  ['TikTok', ['tiktok.com']],
  ['Facebook', ['facebook.com', 'fb.watch', 'fb.com']],
  ['Threads', ['threads.net', 'threads.com']],
  ['Reddit', ['reddit.com', 'redd.it']],
  ['Bluesky', ['bsky.app']],
  ['Vimeo', ['vimeo.com']],
  ['Twitch', ['twitch.tv']],
  ['LinkedIn', ['linkedin.com']],
  ['Snapchat', ['snapchat.com']],
  // Also any "pinterest." host (pinterest.com, pinterest.co.uk, pinterest.de…): see isPinterest.
  ['Pinterest', ['pin.it']],
  ['Dailymotion', ['dailymotion.com']],
  ['Tumblr', ['tumblr.com']],
  ['Discord', ['discord.com', 'discordapp.com']],
  ['Spotify', ['spotify.com', 'spotify.link']],
];
/** Where each domain's site is in OTHER_SITES. */
const SITE_INDEX = new Map(OTHER_SITES.flatMap(([, domains], index) => domains.map((domain) => [domain, index] as const)));
const PINTEREST = OTHER_SITES.findIndex(([name]) => name === 'Pinterest');

/** Paths under x.com that are not user handles. */
const RESERVED_ROOTS = new Set([
  'i',
  'home',
  'explore',
  'notifications',
  'messages',
  'settings',
  'compose',
  'login',
  'logout',
  'signup',
  'search',
  'hashtag',
  'tos',
  'privacy',
  'jobs',
  'intent',
  'share',
  'account',
  // Root-level /status/{id} and /statuses/{id}: old links without a handle.
  'status',
  'statuses',
]);

const PROFILE_TABS = new Set([
  'media',
  'likes',
  'with_replies',
  'highlights',
  'articles',
  'photo',
  'header_photo',
  'followers',
  'following',
  'verified_followers',
  'followers_you_follow',
  'superfollows',
  'creator-subscriptions',
]);

/** X handles are 1–15 word characters; mirrors are a little looser, so allow up to 50. */
const USER_SEGMENT = /^[A-Za-z0-9_]{1,50}$/;
const HANDLE = /^[A-Za-z0-9_]{1,15}$/;
/** Post ids are decimal; mirrors sometimes append ".mp4" or ".json". */
const ID_SEGMENT = /^(\d{1,20})(?:\.[a-z0-9]{1,5})?$/i;
const BARE_ID = /^\d{15,20}$/;

/**
 * A candidate link starting at `lastIndex` (sticky): with a scheme (any host), or without one (host checked
 * afterwards). A link ends at whitespace or at the first non-ASCII character, so text glued to it (CJK words and
 * punctuation, emoji, curly quotes, invisible marks such as ZWSP/LRM/RLM) is not read as part of it. Links
 * percent-encode anything beyond ASCII, so nothing real is cut off.
 */
const CANDIDATE = /(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d{1,5})?(?:[/?#][^\s<>"'`\u007f-\uffff]*)?/iy;
const SCHEME = /https?:\/\//iy;
/** Dropped from the end of a candidate: sentence punctuation and closing brackets or quotes. */
const TRAILING_PUNCTUATION = '.,;:!?\'"’”)]}>…';
/** Every post link's path has a digit and one of these words (see mayBePost). */
const DIGIT = /\d/;
const POST_WORD = /status|videos|cards/i;
const ASCII_ESCAPE = /%[0-7][\da-f]/gi;

/** [A-Za-z0-9-]: a character of a host label, where a candidate can start. */
function isLabelChar(code: number): boolean {
  return (code >= 0x61 && code <= 0x7a) || (code >= 0x41 && code <= 0x5a) || (code >= 0x30 && code <= 0x39) || code === 0x2d;
}

/** Where the "label." units and the last label that CANDIDATE reads without a scheme from `start` end. */
function labelsEnd(input: string, start: number): number {
  let end = start;
  for (;;) {
    let run = end;
    while (run < input.length && isLabelChar(input.charCodeAt(run))) run++;
    if (run === end || input.charCodeAt(run) !== 0x2e) return run;
    end = run + 1;
  }
}

/** The first index from `from` up to `to` where the input holds `code` or `other`, or `to`. */
function indexOfEither(input: string, from: number, to: number, code: number, other: number): number {
  let at = from;
  while (at < to && input.charCodeAt(at) !== code && input.charCodeAt(at) !== other) at++;
  return at;
}

/**
 * Walks the candidate links in a string, left to right, in time linear in its length, and splits each the way
 * splitUrl would (the tests hold them to it): CANDIDATE has already found its scheme, host, port and path, so they are
 * read from where they are instead of matched again.
 *
 * A global search with CANDIDATE tries every position of a long word or "a.b.c…" run and reads to its end from each,
 * which is quadratic in pasted text (0.3 s for 20,000 letters, 7 s for 100,000). When no match starts at a position,
 * though, none without a scheme starts anywhere in the labels read from it (they lead to the same places, with fewer
 * choices), so those positions are skipped; only "http://" or "https://" can still start a match there.
 */
class CandidateScanner {
  readonly input: string;
  /** The current candidate is input.slice(start, end): a CANDIDATE match without the punctuation it ends with. */
  start = 0;
  end = 0;
  /** Where its host starts (after "http://" or "https://") and ends, and where its path starts (after any port). */
  hostStart = 0;
  hostEnd = 0;
  pathStart = 0;
  /** Where the search goes on: after the whole match. */
  private from = 0;

  constructor(input: string) {
    this.input = input;
  }

  get hasScheme(): boolean {
    return this.hostStart > this.start;
  }

  /**
   * False when splitUrl rejects the candidate: without a scheme, "host:port" reads as the scheme "host" when the host
   * starts with a letter ("x.com:443/…"), and only http and https are links.
   */
  get accepted(): boolean {
    const first = this.input.charCodeAt(this.start) | 0x20;
    return this.hasScheme || this.pathStart === this.hostEnd || first < 0x61 || first > 0x7a;
  }

  /** The candidate as typed. */
  text(): string {
    return this.input.slice(this.start, this.end);
  }

  /** Its host, lowercase and without the port. */
  host(): string {
    return this.input.slice(this.hostStart, this.hostEnd).toLowerCase();
  }

  path(): string {
    return this.input.slice(this.pathStart, indexOfEither(this.input, this.pathStart, this.end, 0x3f, 0x23));
  }

  /** "?" and what follows it up to the fragment, or "" without a query. */
  query(): string {
    const start = indexOfEither(this.input, this.pathStart, this.end, 0x3f, 0x23);
    if (start === this.end || this.input.charCodeAt(start) !== 0x3f) return '';
    return this.input.slice(start, indexOfEither(this.input, start, this.end, 0x23, 0x23));
  }

  /**
   * False when the candidate, an X link, can't be a post: a post's path holds an id (digits) and a "status", "videos"
   * or "cards" segment. Escapes of ASCII characters could spell those, so they are decoded first; escapes of other
   * bytes decode to other characters, and a stray "%" keeps its segment from decoding at all. The query and fragment
   * are read too, which only says true more often.
   */
  mayBePost(): boolean {
    let rest = this.input.slice(this.pathStart, this.end);
    if (rest.includes('%')) rest = rest.replace(ASCII_ESCAPE, (code) => String.fromCharCode(Number.parseInt(code.slice(1), 16)));
    return DIGIT.test(rest) && POST_WORD.test(rest);
  }

  /** Moves to the next candidate; false when there are none left. */
  next(): boolean {
    const input = this.input;
    // No match without a scheme starts before this.
    let bareFrom = this.from;
    for (let at = this.from; at < input.length; at++) {
      const code = input.charCodeAt(at);
      if (!isLabelChar(code)) continue;
      // Where the host starts after "http://" or "https://", or -1 without them.
      SCHEME.lastIndex = at;
      const afterScheme = (code | 0x20) === 0x68 && SCHEME.test(input) ? SCHEME.lastIndex : -1;
      if (afterScheme === -1 && at < bareFrom) continue;
      CANDIDATE.lastIndex = at;
      if (!CANDIDATE.test(input)) {
        bareFrom = Math.max(bareFrom, labelsEnd(input, afterScheme === -1 ? at : afterScheme));
        continue;
      }
      const matchEnd = CANDIDATE.lastIndex;
      // Without a scheme, skip e-mail addresses ("me@x.com") and the tail of longer tokens. "https://"
      // marks the start of a link even when glued to text ("so good...https://x.com/…").
      const before = input.charCodeAt(at - 1);
      if (afterScheme === -1 && at > 0 && (isLabelChar(before) || before === 0x40 || before === 0x5f || before === 0x2e)) {
        bareFrom = matchEnd;
        at = matchEnd - 1;
        continue;
      }
      this.from = matchEnd;
      this.start = at;
      this.hostStart = afterScheme === -1 ? at : afterScheme;
      this.setParts(matchEnd);
      return true;
    }
    this.from = input.length;
    return false;
  }

  /** Finds where the candidate, matched up to `matchEnd`, ends, and where its host and port do. */
  private setParts(matchEnd: number): void {
    const input = this.input;
    let end = matchEnd;
    while (end > this.start && TRAILING_PUNCTUATION.includes(input.charAt(end - 1))) end--;
    // The host is labels and dots, and a port is ":" and digits.
    let hostEnd = this.hostStart;
    while (hostEnd < end && (isLabelChar(input.charCodeAt(hostEnd)) || input.charCodeAt(hostEnd) === 0x2e)) hostEnd++;
    let pathStart = hostEnd;
    if (pathStart < end && input.charCodeAt(pathStart) === 0x3a) {
      pathStart++;
      while (pathStart < end && input.charCodeAt(pathStart) >= 0x30 && input.charCodeAt(pathStart) <= 0x39) pathStart++;
    }
    this.end = end;
    this.hostEnd = hostEnd;
    this.pathStart = pathStart;
  }
}

interface SplitUrl {
  host: string;
  path: string;
  query: string;
}

/** Minimal URL splitter. React Native's URL polyfill is incomplete, so we avoid `new URL()`. */
export function splitUrl(raw: string): SplitUrl | null {
  const match = /^(?:([a-z][a-z0-9+.-]*):)?(?:\/\/)?([^/?#\s]+)([^?#\s]*)(\?[^#\s]*)?(#\S*)?$/i.exec(raw.trim());
  if (!match) return null;
  const scheme = match[1]?.toLowerCase();
  if (scheme && scheme !== 'http' && scheme !== 'https') return null;
  let host = match[2] ?? '';
  const at = host.lastIndexOf('@');
  if (at !== -1) host = host.slice(at + 1);
  host = host.replace(/:\d+$/, '').replace(/\.$/, '').toLowerCase();
  if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) return null;
  return { host, path: match[3] ?? '', query: match[4] ?? '' };
}

/**
 * The last two labels of a host ("www.youtube.com" → "youtube.com"), or the host when it has fewer. A host is on a
 * domain of two labels (is it, or ends with "." and it) exactly when its last two labels are that domain.
 */
function lastTwoLabels(host: string): string {
  const last = host.lastIndexOf('.');
  return host.slice(last > 0 ? host.lastIndexOf('.', last - 1) + 1 : 0);
}

/**
 * A "pinterest." label followed by letters and dots only (pinterest.com, pinterest.co.uk). Such a label can only be in
 * the part of the host made of letters and dots, so only that part is searched, once.
 */
function isPinterest(host: string): boolean {
  let tail = host.length;
  for (let code = host.charCodeAt(tail - 1); (code >= 0x61 && code <= 0x7a) || code === 0x2e; code = host.charCodeAt(tail - 1)) tail--;
  for (let at = host.indexOf('pinterest.', tail); at !== -1; at = host.indexOf('pinterest.', at + 1)) {
    if ((at === 0 || host[at - 1] === '.') && at + 'pinterest.'.length < host.length) return true;
  }
  return false;
}

/** The site a (lowercase) host on `domain`, its last two labels, belongs to: the first in OTHER_SITES it is on. */
function knownSite(host: string, domain: string): string | undefined {
  let index = SITE_INDEX.get(domain) ?? OTHER_SITES.length;
  if (index > PINTEREST && isPinterest(host)) index = PINTEREST;
  return OTHER_SITES[index]?.[0];
}

function hexValue(code: number): number {
  if (code >= 0x30 && code <= 0x39) return code - 0x30;
  const lower = code | 0x20;
  return lower >= 0x61 && lower <= 0x66 ? lower - 0x57 : -1;
}

/** The byte the escape "%XX" at `at` stands for, or -1 when there is none there. */
function escapedByte(text: string, at: number): number {
  if (text.charCodeAt(at) !== 0x25) return -1;
  const high = hexValue(text.charCodeAt(at + 1));
  const low = hexValue(text.charCodeAt(at + 2));
  return high === -1 || low === -1 ? -1 : high * 16 + low;
}

/**
 * Whether decodeURIComponent accepts `text`: every "%" starts an escape, and escaped bytes from 0x80 up form UTF-8 as
 * the Unicode Standard's table 3-7 has it (no overlong forms, surrogates or code points past U+10FFFF).
 */
function isDecodable(text: string): boolean {
  for (let at = text.indexOf('%'); at !== -1; at = text.indexOf('%', at)) {
    const lead = escapedByte(text, at);
    at += 3;
    if (lead === -1) return false;
    if (lead < 0x80) continue;
    // The lead byte sets the sequence's length and the range of its second byte; later ones are 0x80–0xBF.
    let length: number;
    if (lead >= 0xc2 && lead <= 0xdf) length = 2;
    else if (lead >= 0xe0 && lead <= 0xef) length = 3;
    else if (lead >= 0xf0 && lead <= 0xf4) length = 4;
    else return false;
    let low = lead === 0xe0 ? 0xa0 : lead === 0xf0 ? 0x90 : 0x80;
    let high = lead === 0xed ? 0x9f : lead === 0xf4 ? 0x8f : 0xbf;
    for (let index = 1; index < length; index++, at += 3) {
      const byte = escapedByte(text, at);
      if (byte < low || byte > high) return false;
      low = 0x80;
      high = 0xbf;
    }
  }
  return true;
}

/**
 * A path segment decoded, or as it is when it isn't valid percent-encoding. Checked rather than caught: a thrown
 * URIError takes microseconds, which adds up over thousands of malformed links pasted at once.
 */
function decodeSegment(segment: string): string {
  if (!segment.includes('%') || !isDecodable(segment)) return segment;
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function canonicalPostUrl(id: string, handle?: string): string {
  return `https://x.com/${handle ?? 'i'}/status/${id}`;
}

type PathResult = { kind: 'post'; id: string; handle?: string; mediaIndex?: number } | { kind: 'x_other'; what: XOtherKind };

/** Interprets the path of an x.com (or mirror) URL. */
export function parseXPath(path: string, query = ''): PathResult {
  const segments = path.split('/').filter(Boolean).map(decodeSegment);

  const post = (idSegment: string | undefined, handle: string | undefined, rest: string[]): PathResult | null => {
    const idMatch = idSegment ? ID_SEGMENT.exec(idSegment) : null;
    if (!idMatch?.[1]) return null;
    const id = idMatch[1].replace(/^0+(?=\d)/, '');
    let mediaIndex: number | undefined;
    if ((rest[0] === 'video' || rest[0] === 'photo') && rest[1] && /^[1-9]\d?$/.test(rest[1])) {
      mediaIndex = Number(rest[1]);
    }
    return { kind: 'post', id, handle: handle && HANDLE.test(handle) ? handle : undefined, mediaIndex };
  };

  const [first, second, third, fourth, fifth] = segments;
  const lowerFirst = first?.toLowerCase();

  if (lowerFirst === 'i') {
    const lowerSecond = second?.toLowerCase();
    if (lowerSecond === 'status') return post(third, undefined, segments.slice(3)) ?? { kind: 'x_other', what: 'other' };
    if (lowerSecond === 'web' && third?.toLowerCase() === 'status') {
      return post(fourth, undefined, segments.slice(4)) ?? { kind: 'x_other', what: 'other' };
    }
    if (lowerSecond === 'videos') {
      const idSegment = third?.toLowerCase() === 'tweet' ? fourth : third;
      return post(idSegment, undefined, []) ?? { kind: 'x_other', what: 'other' };
    }
    if (lowerSecond === 'cards' && third === 'tfw' && fourth === 'v1') {
      return post(fifth, undefined, []) ?? { kind: 'x_other', what: 'other' };
    }
    if (lowerSecond === 'spaces') return { kind: 'x_other', what: 'space' };
    if (lowerSecond === 'broadcasts') return { kind: 'x_other', what: 'broadcast' };
    if (lowerSecond === 'lists') return { kind: 'x_other', what: 'list' };
    if (lowerSecond === 'communities') return { kind: 'x_other', what: 'community' };
    if (lowerSecond === 'article' || lowerSecond === 'articles') return { kind: 'x_other', what: 'article' };
    if (lowerSecond === 'chat' || lowerSecond === 'messages') return { kind: 'x_other', what: 'messages' };
    return { kind: 'x_other', what: 'other' };
  }

  if (first && second && (second.toLowerCase() === 'status' || second.toLowerCase() === 'statuses')) {
    if (USER_SEGMENT.test(first)) {
      const result = post(third, first, segments.slice(3));
      if (result) return result;
    }
    return { kind: 'x_other', what: 'other' };
  }

  if (!first) {
    return /[?&]q=/.test(query) ? { kind: 'x_other', what: 'search' } : { kind: 'x_other', what: 'home' };
  }
  if (lowerFirst === 'home') return { kind: 'x_other', what: 'home' };
  if (lowerFirst === 'search' || lowerFirst === 'explore') return { kind: 'x_other', what: 'search' };
  if (lowerFirst === 'hashtag') return { kind: 'x_other', what: 'hashtag' };
  if (lowerFirst === 'messages') return { kind: 'x_other', what: 'messages' };
  if (lowerFirst === 'status' || lowerFirst === 'statuses') {
    return post(second, undefined, segments.slice(2)) ?? { kind: 'x_other', what: 'other' };
  }
  if (lowerFirst && RESERVED_ROOTS.has(lowerFirst)) return { kind: 'x_other', what: 'other' };

  if (USER_SEGMENT.test(first)) {
    const lowerSecond = second?.toLowerCase();
    if (!lowerSecond || PROFILE_TABS.has(lowerSecond)) return { kind: 'x_other', what: 'profile' };
    if (lowerSecond === 'lists') return { kind: 'x_other', what: 'list' };
    if (lowerSecond === 'article') return { kind: 'x_other', what: 'article' };
    return { kind: 'x_other', what: 'profile' };
  }
  return { kind: 'x_other', what: 'other' };
}

/**
 * Parses free-form input. Returns the first X or Telegram post link if there is one; otherwise the most useful
 * explanation of what the input is (short link, other X page, other t.me page, another site, or invalid).
 */
export function parseInput(input: string): ParsedInput {
  const trimmed = input.trim();
  if (!trimmed) return { kind: 'empty' };

  if (BARE_ID.test(trimmed)) {
    return { kind: 'post', id: trimmed, url: canonicalPostUrl(trimmed), source: 'id', matched: trimmed };
  }

  let shortLink: ParsedInput | undefined;
  let xOther: ParsedInput | undefined;
  let telegramOther: ParsedInput | undefined;
  let otherSite: ParsedInput | undefined;

  // A long paste can hold 20,000 candidates. Only a post or the first link of each other kind decides the answer, so
  // the others are told apart by their host and skipped before their path is read.
  for (const candidate = new CandidateScanner(trimmed); candidate.next(); ) {
    if (!candidate.accepted) continue;
    const host = candidate.host();
    const domain = lastTwoLabels(host);
    const isX = (domain === 'x.com' || domain === 'twitter.com') && X_HOST.test(host);
    const isMirror = !isX && (MIRROR_DOMAINS.has(domain) || host.includes('nitter'));

    if (isX || isMirror) {
      if ((isMirror || xOther) && !candidate.mayBePost()) continue;
      const result = parseXPath(candidate.path(), candidate.query());
      if (result.kind === 'post') {
        return {
          kind: 'post',
          id: result.id,
          url: canonicalPostUrl(result.id, result.handle),
          handle: result.handle,
          mediaIndex: result.mediaIndex,
          source: isX ? 'x' : 'mirror',
          matched: candidate.text(),
        };
      }
      if (isX) xOther ??= { kind: 'x_other', what: result.what, url: candidate.text() };
      continue;
    }

    if (TELEGRAM_HOSTS.includes(host.startsWith('www.') ? host.slice(4) : host)) {
      const result = parseTelegramPath(candidate.path());
      if (result.kind === 'post') {
        return {
          kind: 'post',
          id: telegramId(result.channel, result.message),
          url: telegramPostUrl(result.channel, result.message),
          handle: result.channel,
          source: 'telegram',
          matched: candidate.text(),
        };
      }
      telegramOther ??= { kind: 'telegram_other', what: result.what, url: candidate.text() };
      continue;
    }

    if (SHORT_HOSTS.has(host)) {
      const path = shortLink ? '' : candidate.path();
      if (path.length > 1) shortLink = { kind: 'short_link', url: `https://${host}${path}`, matched: candidate.text() };
      continue;
    }

    if (otherSite) continue;
    const site = knownSite(host, domain);
    if (candidate.hasScheme || site) otherSite = { kind: 'other_site', host, site, url: candidate.text() };
  }

  return shortLink ?? xOther ?? telegramOther ?? otherSite ?? { kind: 'invalid' };
}

/** Builds the canonical post URL for an id (and optional handle). */
export function postUrl(id: string, handle?: string): string {
  return canonicalPostUrl(id, handle && HANDLE.test(handle) ? handle : undefined);
}

/** True when the string is an X (or mirror) post link, a bare id, or a Telegram post link. */
export function isPostLink(input: string): boolean {
  return parseInput(input).kind === 'post';
}
