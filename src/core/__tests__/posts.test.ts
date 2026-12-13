import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createMockClient, EngineError, type ParsedInput, type Post, parseInput } from '@/engine';

const mock = createMockClient({ latencyMs: 0 });
const getPost = vi.fn<(id: string) => Promise<Post>>();
const resolveShortLink = vi.fn<(url: string) => Promise<ParsedInput>>();
let offline = false;

vi.mock('../client', () => ({
  xClient: {
    getPost: (id: string) => getPost(id),
    resolveShortLink: (url: string) => resolveShortLink(url),
  },
}));
vi.mock('../network', () => ({
  checkOffline: async () => offline,
  onReconnect: () => () => undefined,
}));
vi.mock('react', () => ({ useEffect: () => undefined, useState: (value: unknown) => [value, () => undefined] }));

const { fetchPost, getCachedPost, resolveShortLink: resolve } = await import('../posts');

beforeEach(() => {
  offline = false;
  getPost.mockReset().mockImplementation((id) => mock.getPost(id));
  resolveShortLink.mockReset();
});

describe('fetchPost', () => {
  it('caches successful loads', async () => {
    const first = await fetchPost('1002');
    const second = await fetchPost('1002');
    expect(second).toBe(first);
    expect(getPost).toHaveBeenCalledTimes(1);
    expect(getCachedPost('1002')).toBe(first);
  });

  it("doesn't cache failures", async () => {
    await expect(fetchPost('4040')).rejects.toMatchObject({ code: 'not_found' });
    await expect(fetchPost('4040')).rejects.toMatchObject({ code: 'not_found' });
    expect(getPost).toHaveBeenCalledTimes(2);
    expect(getCachedPost('4040')).toBeUndefined();
  });

  it('fails fast while offline', async () => {
    offline = true;
    await expect(fetchPost('1003')).rejects.toMatchObject({ code: 'offline' });
    expect(getPost).not.toHaveBeenCalled();
  });

  it('turns network errors into offline when the connection dropped meanwhile', async () => {
    getPost.mockImplementationOnce(async () => {
      offline = true;
      throw new EngineError('network', "Couldn't reach X");
    });
    await expect(fetchPost('1005')).rejects.toMatchObject({ code: 'offline' });
  });

  it('keeps other errors as they are', async () => {
    await expect(fetchPost('4290')).rejects.toMatchObject({ code: 'rate_limited' });
    await expect(fetchPost('5001')).rejects.toMatchObject({ code: 'x_changed' });
  });
});

describe('resolveShortLink', () => {
  it('returns the post a short link leads to', async () => {
    resolveShortLink.mockResolvedValue(parseInput('https://x.com/SpaceX/status/1866123456789012352/video/2'));
    await expect(resolve('https://t.co/abc')).resolves.toEqual({ id: '1866123456789012352', mediaIndex: 2 });
  });

  it('explains where other links lead', async () => {
    resolveShortLink.mockResolvedValue(parseInput('https://www.youtube.com/watch?v=abc'));
    await expect(resolve('https://t.co/yt')).rejects.toMatchObject({ code: 'not_x_link' });
    resolveShortLink.mockResolvedValue(parseInput('https://x.com/SpaceX'));
    await expect(resolve('https://t.co/profile')).rejects.toMatchObject({ code: 'unsupported_x_link' });
    resolveShortLink.mockResolvedValue({ kind: 'invalid' });
    await expect(resolve('https://t.co/weird')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('fails fast while offline', async () => {
    offline = true;
    await expect(resolve('https://t.co/abc')).rejects.toMatchObject({ code: 'offline' });
    expect(resolveShortLink).not.toHaveBeenCalled();
  });
});
