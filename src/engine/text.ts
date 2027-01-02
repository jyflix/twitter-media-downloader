/**
 * Post text: decodes it and splits it into plain text, links, mentions and hashtags.
 *
 * X sends the text HTML-escaped ("&amp;") and says where each entity is, counted in Unicode code points. Those places
 * aren't always right, and some sources give none. So each entity is checked against the text, and searched for when
 * it isn't where it should be.
 */
import type { TextSegment } from './types';

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return NAMED[body.toLowerCase()] ?? whole;
  });
}

interface RawIndexed {
  indices?: [number, number] | number[];
}
interface RawUrlEntity extends RawIndexed {
  url?: string;
  expanded_url?: string;
  display_url?: string;
}
interface RawHashtagEntity extends RawIndexed {
  text?: string;
}
interface RawMentionEntity extends RawIndexed {
  screen_name?: string;
}
export interface RawEntities {
  hashtags?: RawHashtagEntity[];
  urls?: RawUrlEntity[];
  user_mentions?: RawMentionEntity[];
  symbols?: RawHashtagEntity[];
  media?: RawUrlEntity[];
}

interface Span {
  start: number;
  end: number;
  /** Null takes the span out of the text (media links). */
  segment: TextSegment | null;
}

function codePointIndexOf(points: string[], needle: string, from: number): number {
  const target = Array.from(needle);
  if (target.length === 0) return -1;
  outer: for (let i = Math.max(0, from); i <= points.length - target.length; i++) {
    for (let j = 0; j < target.length; j++) {
      if (points[i + j]?.toLowerCase() !== target[j]?.toLowerCase()) continue outer;
    }
    return i;
  }
  return -1;
}

/** Finds `token` at the claimed indices, or nearby by search. Returns [start, end) or null. */
function locate(points: string[], token: string, indices: RawIndexed['indices'], used: Span[]): [number, number] | null {
  const length = Array.from(token).length;
  const claimed = Array.isArray(indices) && typeof indices[0] === 'number' ? (indices[0] as number) : -1;
  const overlaps = (start: number) => used.some((span) => start < span.end && start + length > span.start);
  if (
    claimed >= 0 &&
    points
      .slice(claimed, claimed + length)
      .join('')
      .toLowerCase() === token.toLowerCase() &&
    !overlaps(claimed)
  ) {
    return [claimed, claimed + length];
  }
  let from = 0;
  while (from <= points.length) {
    const found = codePointIndexOf(points, token, from);
    if (found === -1) return null;
    if (!overlaps(found)) return [found, found + length];
    from = found + 1;
  }
  return null;
}

interface SegmentOptions {
  /** [start, end) of displayable text in code points (X's display_text_range). */
  displayRange?: number[];
  /** URLs to drop from display entirely (e.g. the quoted post's permalink). */
  hideUrlsMatching?: (expandedUrl: string) => boolean;
}

/**
 * Builds display segments: decoded text with links expanded to their display form, mentions,
 * hashtags and cashtags marked up, and trailing media links / reply prefixes removed.
 */
export function buildSegments(rawText: string, entities: RawEntities = {}, options: SegmentOptions = {}): TextSegment[] {
  const points = Array.from(decodeHtmlEntities(rawText));
  const used: Span[] = [];
  /** Marks `token` where it's found in the text, as the segment `segmentOf` makes of the text there. */
  const mark = (token: string, { indices }: RawIndexed, segmentOf: (shown: string) => TextSegment | null): boolean => {
    const at = locate(points, token, indices, used);
    if (at) used.push({ start: at[0], end: at[1], segment: segmentOf(points.slice(at[0], at[1]).join('')) });
    return at !== null;
  };

  for (const media of entities.media ?? []) {
    if (media.url) mark(media.url, media, () => null);
  }
  for (const link of entities.urls ?? []) {
    if (!link.url) continue;
    const url = link.expanded_url || link.url;
    mark(link.url, link, () => (options.hideUrlsMatching?.(url) ? null : { kind: 'link', text: link.display_url || url, url }));
  }
  for (const mention of entities.user_mentions ?? []) {
    const handle = mention.screen_name;
    if (handle) mark(`@${handle}`, mention, (text) => ({ kind: 'mention', text, handle, url: `https://x.com/${handle}` }));
  }
  for (const hashtag of entities.hashtags ?? []) {
    const tag = hashtag.text;
    if (!tag) continue;
    const url = `https://x.com/hashtag/${encodeURIComponent(tag)}`;
    const segmentOf = (text: string): TextSegment => ({ kind: 'hashtag', text, tag, url });
    // Japanese and Chinese keyboards type a full-width "＃", which X accepts as well.
    if (!mark(`#${tag}`, hashtag, segmentOf)) mark(`＃${tag}`, hashtag, segmentOf);
  }
  for (const cashtag of entities.symbols ?? []) {
    const symbol = cashtag.text;
    if (!symbol) continue;
    const url = `https://x.com/search?q=%24${encodeURIComponent(symbol)}`;
    mark(`$${symbol}`, cashtag, (text) => ({ kind: 'cashtag', text, symbol, url }));
  }

  // Display range: drop leading reply mentions and anything X marks as non-display.
  let rangeStart = 0;
  let rangeEnd = points.length;
  const range = options.displayRange;
  if (Array.isArray(range) && typeof range[0] === 'number' && typeof range[1] === 'number') {
    rangeStart = Math.min(Math.max(0, range[0]), points.length);
    rangeEnd = Math.min(Math.max(rangeStart, range[1]), points.length);
    // A display range that ends inside a kept entity is stale; extend to cover it.
    for (const span of used) {
      if (span.segment && span.start < rangeEnd && span.end > rangeEnd) rangeEnd = span.end;
    }
  }

  used.sort((a, b) => a.start - b.start);
  const segments: TextSegment[] = [];
  let cursor = rangeStart;
  const pushText = (from: number, to: number) => {
    if (to <= from) return;
    const text = points.slice(from, to).join('');
    const last = segments[segments.length - 1];
    if (last?.kind === 'text') last.text += text;
    else segments.push({ kind: 'text', text });
  };
  for (const span of used) {
    if (span.end <= rangeStart || span.start >= rangeEnd) continue;
    const start = Math.max(span.start, rangeStart);
    pushText(cursor, start);
    if (span.segment) segments.push(span.segment);
    cursor = Math.max(cursor, span.end);
  }
  pushText(cursor, rangeEnd);

  return tidy(segments);
}

/** Trims outer whitespace and collapses whitespace left behind by removed links. */
function tidy(segments: TextSegment[]): TextSegment[] {
  const result = segments
    .map((segment) =>
      segment.kind === 'text' ? { ...segment, text: segment.text.replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ') } : segment,
    )
    .filter((segment) => segment.text.length > 0);
  const first = result[0];
  if (first?.kind === 'text') first.text = first.text.replace(/^\s+/, '');
  const last = result[result.length - 1];
  if (last?.kind === 'text') last.text = last.text.replace(/\s+$/, '');
  return result.filter((segment) => segment.text.length > 0);
}

export function segmentsToText(segments: TextSegment[]): string {
  return segments.map((segment) => segment.text).join('');
}
