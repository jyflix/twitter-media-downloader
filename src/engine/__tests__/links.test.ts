import { describe, expect, it } from 'vitest';
import { isPostLink, parseInput, postUrl, splitUrl } from '@/engine/links';

const ID = '1732824684683784516';

describe('parseInput: post links', () => {
  const cases: [string, { id: string; handle?: string; mediaIndex?: number; source: 'x' | 'mirror' | 'id' }][] = [
    [`https://x.com/SpaceX/status/${ID}`, { id: ID, handle: 'SpaceX', source: 'x' }],
    [`https://twitter.com/SpaceX/status/${ID}?s=20&t=AbCdEf`, { id: ID, handle: 'SpaceX', source: 'x' }],
    [`https://mobile.twitter.com/SpaceX/status/${ID}`, { id: ID, handle: 'SpaceX', source: 'x' }],
    [`https://m.x.com/SpaceX/status/${ID}`, { id: ID, handle: 'SpaceX', source: 'x' }],
    [`https://www.x.com/SpaceX/statuses/${ID}`, { id: ID, handle: 'SpaceX', source: 'x' }],
    [`http://X.COM/SpaceX/status/${ID}`, { id: ID, handle: 'SpaceX', source: 'x' }],
    [`x.com/SpaceX/status/${ID}`, { id: ID, handle: 'SpaceX', source: 'x' }],
    [`twitter.com/SpaceX/status/${ID}/`, { id: ID, handle: 'SpaceX', source: 'x' }],
    [`https://x.com/SpaceX/status/${ID}/video/1`, { id: ID, handle: 'SpaceX', mediaIndex: 1, source: 'x' }],
    [`https://x.com/SpaceX/status/${ID}/photo/2`, { id: ID, handle: 'SpaceX', mediaIndex: 2, source: 'x' }],
    [`https://x.com/SpaceX/status/${ID}/analytics`, { id: ID, handle: 'SpaceX', source: 'x' }],
    [`https://x.com/i/status/${ID}`, { id: ID, source: 'x' }],
    [`https://x.com/i/web/status/${ID}`, { id: ID, source: 'x' }],
    [`https://twitter.com/i/videos/tweet/${ID}`, { id: ID, source: 'x' }],
    [`https://twitter.com/i/videos/${ID}`, { id: ID, source: 'x' }],
    [`https://x.com/i/cards/tfw/v1/${ID}`, { id: ID, source: 'x' }],
    [`https://twitter.com/statuses/${ID}`, { id: ID, source: 'x' }],
    [`https://twitter.com/statuses/${ID}/`, { id: ID, source: 'x' }],
    [`x.com/statuses/${ID}`, { id: ID, source: 'x' }],
    [`https://x.com/status/${ID}`, { id: ID, source: 'x' }],
    [`https://x.com/status/${ID}/`, { id: ID, source: 'x' }],
    [`https://x.com/status/${ID}/video/2`, { id: ID, mediaIndex: 2, source: 'x' }],
    [`https://twitter.com/statuses/${ID}/video/1`, { id: ID, mediaIndex: 1, source: 'x' }],
    [`https://fxtwitter.com/SpaceX/status/${ID}`, { id: ID, handle: 'SpaceX', source: 'mirror' }],
    [`https://d.fxtwitter.com/SpaceX/status/${ID}.mp4`, { id: ID, handle: 'SpaceX', source: 'mirror' }],
    [`https://vxtwitter.com/SpaceX/status/${ID}`, { id: ID, handle: 'SpaceX', source: 'mirror' }],
    [`https://fixupx.com/SpaceX/status/${ID}`, { id: ID, handle: 'SpaceX', source: 'mirror' }],
    [`https://fixvx.com/SpaceX/status/${ID}`, { id: ID, handle: 'SpaceX', source: 'mirror' }],
    [`https://xcancel.com/SpaceX/status/${ID}#m`, { id: ID, handle: 'SpaceX', source: 'mirror' }],
    [`https://nitter.poast.org/SpaceX/status/${ID}#m`, { id: ID, handle: 'SpaceX', source: 'mirror' }],
    [ID, { id: ID, source: 'id' }],
    [`   ${ID}  `, { id: ID, source: 'id' }],
    ['https://x.com/a/status/00123', { id: '123', handle: 'a', source: 'x' }],
  ];

  it.each(cases)('%s', (input, expected) => {
    const result = parseInput(input);
    expect(result.kind).toBe('post');
    if (result.kind !== 'post') return;
    expect(result.id).toBe(expected.id);
    expect(result.handle).toBe(expected.handle);
    expect(result.mediaIndex).toBe(expected.mediaIndex);
    expect(result.source).toBe(expected.source);
    expect(result.url).toBe(`https://x.com/${expected.handle ?? 'i'}/status/${expected.id}`);
  });

  it('finds a link inside other text and reports the exact match', () => {
    const result = parseInput(`Look at this!! https://x.com/SpaceX/status/${ID}?s=46. So good`);
    expect(result).toMatchObject({ kind: 'post', id: ID, matched: `https://x.com/SpaceX/status/${ID}?s=46` });
  });

  it('strips wrapping punctuation', () => {
    expect(parseInput(`(https://x.com/SpaceX/status/${ID})`)).toMatchObject({ kind: 'post', matched: `https://x.com/SpaceX/status/${ID}` });
    expect(parseInput(`“https://x.com/SpaceX/status/${ID}”`)).toMatchObject({ kind: 'post', id: ID });
  });

  it('prefers a post link over other links in the same text', () => {
    const text = `https://www.youtube.com/watch?v=abc https://t.co/AbC123 https://x.com/SpaceX/status/${ID}`;
    expect(parseInput(text)).toMatchObject({ kind: 'post', id: ID });
  });

  it.each([
    ['CJK text after the link', `見て！https://x.com/SpaceX/status/${ID}の動画すごい`],
    ['Chinese text around the link', `这个视频https://x.com/SpaceX/status/${ID}太酷了`],
    ['ideographic full stop', `見て https://x.com/SpaceX/status/${ID}。`],
    ['ideographic comma', `https://x.com/SpaceX/status/${ID}、すごい`],
    ['fullwidth parentheses', `動画（https://x.com/SpaceX/status/${ID}）`],
    ['corner brackets', `「https://x.com/SpaceX/status/${ID}」`],
    ['emoji', `https://x.com/SpaceX/status/${ID}🔥`],
    ['zero-width space', `https://x.com/SpaceX/status/${ID}\u200b`],
    ['left-to-right mark', `https://x.com/SpaceX/status/${ID}\u200e`],
    ['right-to-left mark', `شاهد https://x.com/SpaceX/status/${ID}\u200f`],
    ['curly apostrophe', `https://x.com/SpaceX/status/${ID}’s video`],
    ['curly quotes', `‘https://x.com/SpaceX/status/${ID}’`],
    ['no scheme', `x.com/SpaceX/status/${ID}の動画`],
  ])('ends the link at glued non-ASCII text: %s', (_label, input) => {
    expect(parseInput(input)).toMatchObject({ kind: 'post', id: ID, matched: expect.stringMatching(new RegExp(`/status/${ID}$`)) });
  });

  it('keeps the query and media suffix before glued non-ASCII text', () => {
    expect(parseInput(`https://x.com/SpaceX/status/${ID}?s=20の動画`)).toMatchObject({
      kind: 'post',
      id: ID,
      matched: `https://x.com/SpaceX/status/${ID}?s=20`,
    });
    expect(parseInput(`https://x.com/SpaceX/status/${ID}/video/1の動画`)).toMatchObject({ kind: 'post', id: ID, mediaIndex: 1 });
  });

  it('still reads percent-encoded links', () => {
    const text = `https://x.com/SpaceX/status/${ID}?text=%E5%8B%95%E7%94%BB`;
    expect(parseInput(`${text}の動画`)).toMatchObject({ kind: 'post', id: ID, matched: text });
    expect(parseInput(`https://x.com/%53paceX/status/${ID}`)).toMatchObject({ kind: 'post', id: ID, handle: 'SpaceX' });
  });

  it.each([
    `so good...https://x.com/SpaceX/status/${ID}`,
    `Look at this...https://x.com/SpaceX/status/${ID}`,
    `clip-https://x.com/SpaceX/status/${ID}`,
    `wordhttps://x.com/SpaceX/status/${ID}`,
    `so_good_https://x.com/SpaceX/status/${ID}`,
  ])('reads a link with a scheme glued to the text before it: %s', (input) => {
    expect(parseInput(input)).toMatchObject({ kind: 'post', id: ID, matched: `https://x.com/SpaceX/status/${ID}` });
  });

  it('still ignores scheme-less hosts inside longer tokens', () => {
    expect(parseInput('me@x.com')).toEqual({ kind: 'invalid' });
    expect(parseInput(`foo_x.com/SpaceX/status/${ID}`).kind).not.toBe('post');
  });

  it('ignores handles that are not valid X handles but keeps the post', () => {
    const result = parseInput(`https://x.com/a_very_long_handle_name_over_15/status/${ID}`);
    expect(result).toMatchObject({ kind: 'post', id: ID, handle: undefined, url: `https://x.com/i/status/${ID}` });
  });
});

describe('parseInput: everything else', () => {
  it('detects empty input', () => {
    expect(parseInput('')).toEqual({ kind: 'empty' });
    expect(parseInput('   \n ')).toEqual({ kind: 'empty' });
  });

  it('detects short links', () => {
    expect(parseInput('https://t.co/AbCdEf123')).toEqual({
      kind: 'short_link',
      url: 'https://t.co/AbCdEf123',
      matched: 'https://t.co/AbCdEf123',
    });
    expect(parseInput('t.co/AbCdEf123')).toMatchObject({ kind: 'short_link', url: 'https://t.co/AbCdEf123' });
    expect(parseInput('pic.x.com/abc123')).toMatchObject({ kind: 'short_link', url: 'https://pic.x.com/abc123' });
    expect(parseInput('https://pic.twitter.com/abc123')).toMatchObject({ kind: 'short_link' });
    expect(parseInput('https://t.co/')).toEqual({ kind: 'invalid' });
  });

  it('detects short links glued to non-ASCII text', () => {
    expect(parseInput('t.co/AbCdEf123の動画')).toEqual({ kind: 'short_link', url: 'https://t.co/AbCdEf123', matched: 't.co/AbCdEf123' });
    expect(parseInput('見てhttps://t.co/AbCdEf123🔥')).toMatchObject({ kind: 'short_link', url: 'https://t.co/AbCdEf123' });
    expect(parseInput('「https://pic.x.com/abc123」')).toMatchObject({ kind: 'short_link', url: 'https://pic.x.com/abc123' });
  });

  const xOther: [string, string][] = [
    ['https://x.com/SpaceX', 'profile'],
    ['https://x.com/SpaceX/media', 'profile'],
    ['https://twitter.com/SpaceX/with_replies', 'profile'],
    ['https://x.com/i/spaces/1DemoSpaceAbc', 'space'],
    ['https://x.com/i/broadcasts/1MKgNNXAZdmxL', 'broadcast'],
    ['https://x.com/i/lists/123456', 'list'],
    ['https://x.com/SpaceX/lists', 'list'],
    ['https://x.com/i/communities/123456', 'community'],
    ['https://x.com/home', 'home'],
    ['https://x.com', 'home'],
    ['x.com.', 'home'],
    ['https://x.com/search?q=starship', 'search'],
    ['https://x.com/explore', 'search'],
    ['https://x.com/hashtag/Starship', 'hashtag'],
    ['https://x.com/messages', 'messages'],
    ['https://x.com/i/article/123', 'article'],
    ['https://x.com/SpaceX/status/not-a-number', 'other'],
    ['https://twitter.com/intent/tweet?text=hi', 'other'],
    ['https://x.com/settings/account', 'other'],
    ['https://x.com/status', 'other'],
    ['https://twitter.com/statuses/not-a-number', 'other'],
  ];

  it.each(xOther)('%s → x_other/%s', (input, what) => {
    expect(parseInput(input)).toMatchObject({ kind: 'x_other', what });
  });

  const otherSites: [string, string | undefined][] = [
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'YouTube'],
    ['youtu.be/dQw4w9WgXcQ', 'YouTube'],
    ['https://www.instagram.com/reel/abc/', 'Instagram'],
    ['https://vm.tiktok.com/abc', 'TikTok'],
    ['https://www.threads.net/@nasa/post/abc', 'Threads'],
    ['https://bsky.app/profile/a/post/b', 'Bluesky'],
    ['https://www.reddit.com/r/videos', 'Reddit'],
    ['https://t.me/telegram/300', 'Telegram'],
    ['t.me/telegram/300', 'Telegram'],
    ['t.me/telegram', 'Telegram'],
    ['https://news.t.me/12', 'Telegram'],
    ['telegram.me/telegram', 'Telegram'],
    ['telegram.dog/telegram/300', 'Telegram'],
    ['https://web.telegram.org/k/', 'Telegram'],
    ['https://example.com/video.mp4', undefined],
  ];

  it.each(otherSites)('%s → other_site', (input, site) => {
    const result = parseInput(input);
    expect(result.kind).toBe('other_site');
    if (result.kind === 'other_site') expect(result.site).toBe(site);
  });

  it('treats unrecognized text as invalid', () => {
    for (const input of ['hello world', '12345', 'me@x.com', 'example.com', 'not a link at all', 'https://']) {
      expect(parseInput(input), input).toEqual({ kind: 'invalid' });
    }
  });

  it('rejects non-http schemes', () => {
    expect(splitUrl('javascript:alert(1)')).toBeNull();
    expect(splitUrl('file:///etc/passwd')).toBeNull();
  });
});

describe('helpers', () => {
  it('builds canonical post URLs', () => {
    expect(postUrl('123', 'SpaceX')).toBe('https://x.com/SpaceX/status/123');
    expect(postUrl('123')).toBe('https://x.com/i/status/123');
    expect(postUrl('123', 'not valid!')).toBe('https://x.com/i/status/123');
  });

  it('isPostLink', () => {
    expect(isPostLink(`x.com/a/status/${ID}`)).toBe(true);
    expect(isPostLink('https://x.com/a')).toBe(false);
  });

  it('splits URLs without the URL global', () => {
    expect(splitUrl('HTTPS://User@X.com:443/a/b?c=d#e')).toEqual({ host: 'x.com', path: '/a/b', query: '?c=d' });
  });
});
