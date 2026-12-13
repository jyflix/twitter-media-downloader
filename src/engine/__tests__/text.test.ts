import { describe, expect, it } from 'vitest';
import { buildSegments, decodeHtmlEntities, segmentsToText } from '../text';

const cp = (text: string, token: string) => {
  const points = Array.from(text);
  const tokenPoints = Array.from(token);
  for (let i = 0; i <= points.length - tokenPoints.length; i++) {
    if (points.slice(i, i + tokenPoints.length).join('') === token) return [i, i + tokenPoints.length] as [number, number];
  }
  throw new Error(`${token} not in ${text}`);
};

describe('decodeHtmlEntities', () => {
  it('decodes named, decimal and hex entities', () => {
    expect(decodeHtmlEntities('Tom &amp; Jerry &lt;3 &quot;hi&quot; &#39;x&#39; &#128512; &#x1F680;')).toBe(
      `Tom & Jerry <3 "hi" 'x' 😀 🚀`,
    );
  });

  it('leaves unknown or invalid entities alone', () => {
    expect(decodeHtmlEntities('&unknown; &#0; &#x110000; & plain')).toBe('&unknown; &#0; &#x110000; & plain');
  });
});

describe('buildSegments', () => {
  it('drops trailing media links', () => {
    const text = 'At dawn from the gateway to Mars https://t.co/ffKnsVKwG4';
    const segments = buildSegments(text, { media: [{ url: 'https://t.co/ffKnsVKwG4', indices: cp(text, 'https://t.co/ffKnsVKwG4') }] });
    expect(segments).toEqual([{ kind: 'text', text: 'At dawn from the gateway to Mars' }]);
  });

  it('expands links to their display form', () => {
    const text = 'Read https://t.co/abc now';
    const segments = buildSegments(text, {
      urls: [
        { url: 'https://t.co/abc', expanded_url: 'https://example.com/article', display_url: 'example.com/article', indices: [5, 21] },
      ],
    });
    expect(segments).toEqual([
      { kind: 'text', text: 'Read ' },
      { kind: 'link', text: 'example.com/article', url: 'https://example.com/article' },
      { kind: 'text', text: ' now' },
    ]);
    expect(segmentsToText(segments)).toBe('Read example.com/article now');
  });

  it('relocates entities whose indices are stale', () => {
    const text = 'Read https://t.co/abc now';
    const segments = buildSegments(text, {
      urls: [{ url: 'https://t.co/abc', expanded_url: 'https://example.com', display_url: 'example.com', indices: [0, 3] }],
    });
    expect(segmentsToText(segments)).toBe('Read example.com now');
  });

  it('counts indices in code points (emoji before entities)', () => {
    const text = '🚀🚀 launch #Starship with @SpaceX $TSLA';
    const segments = buildSegments(text, {
      hashtags: [{ text: 'Starship', indices: cp(text, '#Starship') }],
      user_mentions: [{ screen_name: 'SpaceX', indices: cp(text, '@SpaceX') }],
      symbols: [{ text: 'TSLA', indices: cp(text, '$TSLA') }],
    });
    expect(segments).toEqual([
      { kind: 'text', text: '🚀🚀 launch ' },
      { kind: 'hashtag', text: '#Starship', tag: 'Starship', url: 'https://x.com/hashtag/Starship' },
      { kind: 'text', text: ' with ' },
      { kind: 'mention', text: '@SpaceX', handle: 'SpaceX', url: 'https://x.com/SpaceX' },
      { kind: 'text', text: ' ' },
      { kind: 'cashtag', text: '$TSLA', symbol: 'TSLA', url: 'https://x.com/search?q=%24TSLA' },
    ]);
  });

  it('decodes entities and still finds mentions after them', () => {
    const text = 'A &amp; B @nasa';
    const segments = buildSegments(text, { user_mentions: [{ screen_name: 'nasa', indices: [6, 11] }] });
    expect(segmentsToText(segments)).toBe('A & B @nasa');
    expect(segments[1]).toMatchObject({ kind: 'mention', handle: 'nasa' });
  });

  it('applies the display range (reply prefixes and trailing links)', () => {
    const text = '@NASA @esa Great shot https://t.co/abc';
    const segments = buildSegments(
      text,
      {
        user_mentions: [
          { screen_name: 'NASA', indices: [0, 5] },
          { screen_name: 'esa', indices: [6, 10] },
        ],
        media: [{ url: 'https://t.co/abc', indices: [22, 38] }],
      },
      { displayRange: [11, 21] },
    );
    expect(segments).toEqual([{ kind: 'text', text: 'Great shot' }]);
  });

  it('hides URLs the caller asks to hide (quoted post permalinks)', () => {
    const text = 'this is me https://t.co/QuOtE';
    const segments = buildSegments(
      text,
      {
        urls: [
          { url: 'https://t.co/QuOtE', expanded_url: 'https://x.com/a/status/42', display_url: 'x.com/a/status/42', indices: [11, 29] },
        ],
      },
      { hideUrlsMatching: (url) => url.includes('/status/42') },
    );
    expect(segments).toEqual([{ kind: 'text', text: 'this is me' }]);
  });

  it('keeps newlines and trims outer whitespace', () => {
    expect(segmentsToText(buildSegments('  line one\nline two  '))).toBe('line one\nline two');
  });

  it('returns no segments for empty text', () => {
    expect(buildSegments('')).toEqual([]);
  });
});
