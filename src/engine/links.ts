/**
 * Smart link detection for the single input. Pure, synchronous and allocation-light so it can run
 * on every keystroke.
 *
 * Accepts x.com / twitter.com post links in every common shape (mobile hosts, /i/status, /i/web/status,
 * /statuses, /video/N and /photo/N suffixes, tracking parameters), mirror domains (fxtwitter, vxtwitter,
 * fixupx, fixvx, twittpr, xcancel, nitter instances), scheme-less links, links buried in other text,
 * short links (t.co), and bare post IDs.
 */
import type { ParsedInput, XOtherKind } from './types';

const X_HOST = /^(?:(?:www|m|mobile)\.)?(?:x|twitter)\.com$/;
const MIRROR_DOMAINS = ['fxtwitter.com', 'fixupx.com', 'vxtwitter.com', 'fixvx.com', 'twittpr.com', 'xcancel.com', 'nitter.net'];
const SHORT_HOSTS = new Set(['t.co', 'pic.x.com', 'pic.twitter.com']);

/**
 * Other sites, told apart by their domains: a host is one of them or ends with "." and one of them. Checked in order;
 * plain string checks, because a pattern like "pinterest\.[a-z.]+$" re-reads a long host from every "pinterest." in it.
 */
const OTHER_SITES: ReadonlyArray<readonly [string, readonly string[]]> = [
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

/**
 * The next candidate link at or after `from`: the same leftmost match a global search with CANDIDATE finds, in time
 * linear in the input. A global search tries every position of a long word or "a.b.c…" run and reads to its end from
 * each, which is quadratic in pasted text (0.3 s for 20,000 letters, 7 s for 100,000). When no match starts at a
 * position, though, none without a scheme starts anywhere in the labels read from it (they lead to the same places,
 * with fewer choices), so those positions are skipped; only "http://" or "https://" can still start a match there.
 */
function nextCandidate(input: string, from: number): RegExpExecArray | null {
  // No match without a scheme starts before this.
  let bareFrom = from;
  for (let at = from; at < input.length; at++) {
    const code = input.charCodeAt(at);
    if (!isLabelChar(code)) continue;
    SCHEME.lastIndex = at;
    const host = (code | 0x20) === 0x68 && SCHEME.test(input) ? SCHEME.lastIndex : -1;
    if (host === -1 && at < bareFrom) continue;
    CANDIDATE.lastIndex = at;
    const match = CANDIDATE.exec(input);
    if (match) return match;
    bareFrom = Math.max(bareFrom, labelsEnd(input, host === -1 ? at : host));
  }
  return null;
}

/** `text` without the sentence punctuation it ends with (a loop: a regex anchored at the end is quadratic on long runs). */
function withoutTrailingPunctuation(text: string): string {
  let end = text.length;
  while (end > 0 && TRAILING_PUNCTUATION.includes(text.charAt(end - 1))) end--;
  return text.slice(0, end);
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

function isMirrorHost(host: string): boolean {
  if (host.includes('nitter')) return true;
  return MIRROR_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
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

/** The site a (lowercase) host belongs to, if it's one people often paste. */
function knownSite(host: string): string | undefined {
  for (const [name, domains] of OTHER_SITES) {
    if (domains.some((domain) => host === domain || host.endsWith(`.${domain}`))) return name;
    if (name === 'Pinterest' && isPinterest(host)) return name;
  }
  return undefined;
}

function canonicalPostUrl(id: string, handle?: string): string {
  return `https://x.com/${handle ?? 'i'}/status/${id}`;
}

type PathResult = { kind: 'post'; id: string; handle?: string; mediaIndex?: number } | { kind: 'x_other'; what: XOtherKind };

/** Interprets the path of an x.com (or mirror) URL. */
export function parseXPath(path: string, query = ''): PathResult {
  const segments = path
    .split('/')
    .filter(Boolean)
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    });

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

interface Candidate {
  text: string;
  url: SplitUrl;
  hasScheme: boolean;
}

function* candidates(input: string): Generator<Candidate> {
  for (let match = nextCandidate(input, 0); match !== null; match = nextCandidate(input, match.index + match[0].length)) {
    const hasScheme = /^https?:\/\//i.test(match[0]);
    // Without a scheme, skip e-mail addresses ("me@x.com") and the tail of longer tokens. "https://"
    // marks the start of a link even when glued to text ("so good...https://x.com/…").
    const before = match.index > 0 ? input[match.index - 1] : '';
    if (!hasScheme && before && /[@a-z0-9_.-]/i.test(before)) continue;
    const text = withoutTrailingPunctuation(match[0]);
    const url = splitUrl(text);
    if (!url) continue;
    yield { text, url, hasScheme };
  }
}

/**
 * Parses free-form input. Returns the first X post link if there is one; otherwise the most useful
 * explanation of what the input is (short link, other X page, another site, or invalid).
 */
export function parseInput(input: string): ParsedInput {
  const trimmed = input.trim();
  if (!trimmed) return { kind: 'empty' };

  if (BARE_ID.test(trimmed)) {
    return { kind: 'post', id: trimmed, url: canonicalPostUrl(trimmed), source: 'id', matched: trimmed };
  }

  let shortLink: ParsedInput | undefined;
  let xOther: ParsedInput | undefined;
  let otherSite: ParsedInput | undefined;

  for (const candidate of candidates(trimmed)) {
    const { host, path, query } = candidate.url;
    const isX = X_HOST.test(host);
    const isMirror = !isX && isMirrorHost(host);

    if (isX || isMirror) {
      const result = parseXPath(path, query);
      if (result.kind === 'post') {
        return {
          kind: 'post',
          id: result.id,
          url: canonicalPostUrl(result.id, result.handle),
          handle: result.handle,
          mediaIndex: result.mediaIndex,
          source: isX ? 'x' : 'mirror',
          matched: candidate.text,
        };
      }
      if (isX) xOther ??= { kind: 'x_other', what: result.what, url: candidate.text };
      continue;
    }

    if (SHORT_HOSTS.has(host)) {
      if (path.length > 1) shortLink ??= { kind: 'short_link', url: `https://${host}${path}`, matched: candidate.text };
      continue;
    }

    // Only the first other site is kept, so later ones aren't looked up.
    if (!otherSite) {
      const site = knownSite(host);
      if (candidate.hasScheme || site) otherSite = { kind: 'other_site', host, site, url: candidate.text };
    }
  }

  return shortLink ?? xOther ?? otherSite ?? { kind: 'invalid' };
}

/** Builds the canonical post URL for an id (and optional handle). */
export function postUrl(id: string, handle?: string): string {
  return canonicalPostUrl(id, handle && HANDLE.test(handle) ? handle : undefined);
}

/** True when the string is an X (or mirror) post link or a bare id. */
export function isPostLink(input: string): boolean {
  return parseInput(input).kind === 'post';
}
