import { describe, expect, it } from 'vitest';
import { isPostLink, parseInput, postUrl, splitUrl } from '../links';

const ID = '1732824684683784516';

describe('parseInput: post links', () => {
  const cases: Array<[string, { id: string; handle?: string; mediaIndex?: number; source: 'x' | 'mirror' | 'id' }]> = [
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

  const xOther: Array<[string, string]> = [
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
  ];

  it.each(xOther)('%s → x_other/%s', (input, what) => {
    expect(parseInput(input)).toMatchObject({ kind: 'x_other', what });
  });

  const otherSites: Array<[string, string | undefined]> = [
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'YouTube'],
    ['youtu.be/dQw4w9WgXcQ', 'YouTube'],
    ['https://www.instagram.com/reel/abc/', 'Instagram'],
    ['https://vm.tiktok.com/abc', 'TikTok'],
    ['https://www.threads.net/@nasa/post/abc', 'Threads'],
    ['https://bsky.app/profile/a/post/b', 'Bluesky'],
    ['https://www.reddit.com/r/videos', 'Reddit'],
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
