/**
 * Post text: HTML entity decoding and segmentation into rich spans.
 *
 * X returns post text HTML-escaped ("&amp;") with entity indices counted in Unicode code points.
 * Indices are not always trustworthy (escaping, edits, emoji), so every entity is verified against
 * the text and re-located by search when its indices don't line up.
 */
import type { TextSegment } from './types';

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return whole;
        }
      }
      return whole;
    }
    return NAMED[body.toLowerCase()] ?? whole;
  });
}

export interface RawIndexed {
  indices?: [number, number] | number[];
}
export interface RawUrlEntity extends RawIndexed {
  url?: string;
  expanded_url?: string;
  display_url?: string;
}
export interface RawHashtagEntity extends RawIndexed {
  text?: string;
}
export interface RawMentionEntity extends RawIndexed {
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
  segment: TextSegment | null; // null = remove from display (media links)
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

export interface SegmentOptions {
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

  for (const media of entities.media ?? []) {
    if (!media.url) continue;
    const at = locate(points, media.url, media.indices, used);
    if (at) used.push({ start: at[0], end: at[1], segment: null });
  }
  for (const url of entities.urls ?? []) {
    if (!url.url) continue;
    const at = locate(points, url.url, url.indices, used);
    if (!at) continue;
    const expanded = url.expanded_url || url.url;
    const hidden = options.hideUrlsMatching?.(expanded) ?? false;
    used.push({
      start: at[0],
      end: at[1],
      segment: hidden ? null : { kind: 'link', text: url.display_url || expanded, url: expanded },
    });
  }
  for (const mention of entities.user_mentions ?? []) {
    if (!mention.screen_name) continue;
    const at = locate(points, `@${mention.screen_name}`, mention.indices, used);
    if (!at) continue;
    const text = points.slice(at[0], at[1]).join('');
    used.push({
      start: at[0],
      end: at[1],
      segment: { kind: 'mention', text, handle: mention.screen_name, url: `https://x.com/${mention.screen_name}` },
    });
  }
  for (const hashtag of entities.hashtags ?? []) {
    if (!hashtag.text) continue;
    const at = locate(points, `#${hashtag.text}`, hashtag.indices, used) ?? locate(points, `＃${hashtag.text}`, hashtag.indices, used);
    if (!at) continue;
    const text = points.slice(at[0], at[1]).join('');
    used.push({
      start: at[0],
      end: at[1],
      segment: { kind: 'hashtag', text, tag: hashtag.text, url: `https://x.com/hashtag/${encodeURIComponent(hashtag.text)}` },
    });
  }
  for (const symbol of entities.symbols ?? []) {
    if (!symbol.text) continue;
    const at = locate(points, `$${symbol.text}`, symbol.indices, used);
    if (!at) continue;
    used.push({
      start: at[0],
      end: at[1],
      segment: {
        kind: 'cashtag',
        text: points.slice(at[0], at[1]).join(''),
        symbol: symbol.text,
        url: `https://x.com/search?q=%24${encodeURIComponent(symbol.text)}`,
      },
    });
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
