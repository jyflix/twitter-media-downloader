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

const OTHER_SITES: ReadonlyArray<readonly [RegExp, string]> = [
  [/(?:^|\.)(?:youtube\.com|youtu\.be|youtube-nocookie\.com)$/, 'YouTube'],
  [/(?:^|\.)(?:instagram\.com|instagr\.am)$/, 'Instagram'],
  [/(?:^|\.)tiktok\.com$/, 'TikTok'],
  [/(?:^|\.)(?:facebook\.com|fb\.watch|fb\.com)$/, 'Facebook'],
  [/(?:^|\.)threads\.(?:net|com)$/, 'Threads'],
  [/(?:^|\.)(?:reddit\.com|redd\.it)$/, 'Reddit'],
  [/(?:^|\.)bsky\.app$/, 'Bluesky'],
  [/(?:^|\.)vimeo\.com$/, 'Vimeo'],
  [/(?:^|\.)twitch\.tv$/, 'Twitch'],
  [/(?:^|\.)linkedin\.com$/, 'LinkedIn'],
  [/(?:^|\.)snapchat\.com$/, 'Snapchat'],
  [/(?:^|\.)(?:pinterest\.[a-z.]+|pin\.it)$/, 'Pinterest'],
  [/(?:^|\.)dailymotion\.com$/, 'Dailymotion'],
  [/(?:^|\.)tumblr\.com$/, 'Tumblr'],
  [/(?:^|\.)discord(?:app)?\.com$/, 'Discord'],
  [/(?:^|\.)(?:spotify\.com|spotify\.link)$/, 'Spotify'],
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
 * Candidate links: with a scheme (any host), or without one (host checked afterwards). A link ends at
 * whitespace or at the first non-ASCII character, so text glued to it (CJK words and punctuation,
 * emoji, curly quotes, invisible marks such as ZWSP/LRM/RLM) is not read as part of it. Links
 * percent-encode anything beyond ASCII, so nothing real is cut off.
 */
const CANDIDATE = /(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d{1,5})?(?:[/?#][^\s<>"'`\u007f-\uffff]*)?/gi;
const TRAILING_PUNCTUATION = /[.,;:!?'"’”)\]}>…]+$/;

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

function knownSite(host: string): string | undefined {
  for (const [pattern, name] of OTHER_SITES) {
    if (pattern.test(host)) return name;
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
  CANDIDATE.lastIndex = 0;
  for (let match = CANDIDATE.exec(input); match !== null; match = CANDIDATE.exec(input)) {
    const hasScheme = /^https?:\/\//i.test(match[0]);
    // Without a scheme, skip e-mail addresses ("me@x.com") and the tail of longer tokens. "https://"
    // marks the start of a link even when glued to text ("so good...https://x.com/…").
    const before = match.index > 0 ? input[match.index - 1] : '';
    if (!hasScheme && before && /[@a-z0-9_.-]/i.test(before)) continue;
    const text = match[0].replace(TRAILING_PUNCTUATION, '');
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

    const site = knownSite(host);
    if (candidate.hasScheme || site) {
      otherSite ??= { kind: 'other_site', host, site, url: candidate.text };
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
