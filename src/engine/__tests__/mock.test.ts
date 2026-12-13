import { describe, expect, it, vi } from 'vitest';
import { EngineError } from '../errors';
import { abortableSleep, createMockClient, MOCK_CRASH_MARK, MOCK_FAIL_HOST, MOCK_SCENARIOS, MOCK_SLOW_MARK, mockPost } from '../mock';
import type { SilentRetry } from '../syndication';
import type { Media } from '../types';

const instant = async () => {};

async function outcome(id: string) {
  const client = createMockClient({ sleep: instant });
  try {
    const post = await client.getPost(id);
    return { ok: true as const, post };
  } catch (error) {
    expect(error).toBeInstanceOf(EngineError);
    return { ok: false as const, code: (error as EngineError).code, error: error as EngineError };
  }
}

describe('mock client', () => {
  it('has unique scenario ids', () => {
    expect(new Set(MOCK_SCENARIOS.map((s) => s.id)).size).toBe(MOCK_SCENARIOS.length);
  });

  it.each([
    ['1001', 'video', 1],
    ['1002', 'video', 2],
    ['1003', 'gif', 1],
    ['1004', 'photo', 2],
    ['1005', 'video', 3],
    ['1006', 'video', 1],
    ['1007', 'video', 4],
    ['1008', 'video', 2],
  ] as const)('scenario %s loads %s ×%d', async (id, firstType, count) => {
    const result = await outcome(id);
    if (!result.ok) throw new Error(`expected post, got ${result.code}`);
    expect(result.post.media[0]?.type).toBe(firstType);
    expect(result.post.media).toHaveLength(count);
  });

  it.each([
    ['1009', 'unavailable'],
    ['4040', 'not_found'],
    ['4100', 'unavailable'],
    ['4101', 'unavailable'],
    ['4102', 'unavailable'],
    ['4103', 'unavailable'],
    ['4104', 'unavailable'],
    ['4200', 'no_media'],
    ['4201', 'no_media'],
    ['4290', 'rate_limited'],
    ['5000', 'network'],
    ['5001', 'x_changed'],
    ['5004', 'offline'],
  ] as const)('scenario %s fails with %s', async (id, code) => {
    const result = await outcome(id);
    expect(result.ok ? 'ok' : result.code).toBe(code);
  });

  it.each([
    ['4105', { code: 'unavailable', unavailableReason: 'withheld' }],
    ['4106', { code: 'unavailable', unavailableReason: 'deleted' }],
    [
      '4107',
      {
        code: 'unavailable',
        unavailableReason: 'other',
        xReason: 'This media has been disabled in response to a report by the copyright owner.',
      },
    ],
    ['4202', { code: 'no_media', noMediaKind: 'link_card' }],
    ['4203', { code: 'no_media', noMediaKind: 'poll' }],
    ['4204', { code: 'no_media', noMediaKind: 'space' }],
    ['4205', { code: 'no_media', noMediaKind: 'stream_only' }],
    ['4291', { code: 'rate_limited', status: 429, retryAfterMs: 180_000 }],
    ['5010', { code: 'unknown' }],
    ['5013', { code: 'network', detail: 'timeout' }],
    ['5014', { code: 'network', status: 503 }],
  ] as const)('scenario %s fails as DESIGN.md 8.12 lists it', async (id, fields) => {
    const result = await outcome(id);
    if (result.ok) throw new Error('expected an error');
    expect(result.error).toMatchObject(fields);
  });

  it.each([
    ['1001', 900],
    ['5003', 4000],
    ['5012', 9000],
    ['5013', 15_000],
  ] as const)('scenario %s answers after %d ms', async (id, ms) => {
    const sleep = vi.fn(async () => {});
    await createMockClient({ sleep })
      .getPost(id)
      .catch(() => undefined);
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(ms, undefined);
  });

  it('gives no-media errors a preview of the post, with demo avatars when the client has them (8.5)', async () => {
    const plain = await outcome('4203');
    if (plain.ok) throw new Error('expected an error');
    expect(plain.error.preview).toMatchObject({ author: { handle: 'mayachen' }, text: expect.stringContaining('Quick poll') });
    const demo = createMockClient({ sleep: instant, images: { avatars: ['asset:/a1'] } });
    const error = await demo.getPost('4203').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(EngineError);
    expect(error).toMatchObject({
      code: 'no_media',
      noMediaKind: 'poll',
      preview: { author: { avatarUrl: 'asset:/a1', handle: 'mayachen' } },
    });
  });

  it('rigs download scenarios through media URLs', async () => {
    const failing = await outcome('5002');
    const slow = await outcome('5003');
    if (!failing.ok || !slow.ok) throw new Error('expected posts');
    const failUrl = failing.post.media[0]?.type === 'video' ? failing.post.media[0].variants[0]?.url : '';
    const slowUrl = slow.post.media[0]?.type === 'video' ? slow.post.media[0].variants[0]?.url : '';
    expect(failUrl).toContain(MOCK_FAIL_HOST);
    expect(slowUrl?.endsWith(MOCK_SLOW_MARK)).toBe(true);
  });

  it('loads real fixture ids and defaults unknown ids to a video', async () => {
    const byFixture = await outcome('1866123456789012402');
    const unknown = await outcome('123456789');
    expect(byFixture.ok && byFixture.post.media.length).toBe(4);
    expect(unknown.ok && unknown.post.media[0]?.type).toBe('video');
  });

  it('swaps in local images', async () => {
    const client = createMockClient({ sleep: instant, images: { thumbnails: ['asset:/t1', 'asset:/t2'], avatars: ['asset:/a1'] } });
    const post = await client.getPost('1004');
    expect(post.author.avatarUrl).toBe('asset:/a1');
    expect(post.media.map((m) => m.thumbnail.small)).toEqual(['asset:/t1', 'asset:/t2']);
    expect(post.media[0]?.type === 'photo' && post.media[0].url).toBe('asset:/t1');
  });

  it('resolves short links', async () => {
    const client = createMockClient({ sleep: instant });
    await expect(client.resolveShortLink('https://t.co/abc')).resolves.toMatchObject({ kind: 'post', id: '1001' });
    await expect(client.resolveShortLink('https://t.co/ext1')).resolves.toMatchObject({ kind: 'other_site', site: 'YouTube' });
    await expect(client.resolveShortLink('https://t.co/broken')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('cancels waits', async () => {
    const controller = new AbortController();
    const pending = abortableSleep(10_000, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: 'cancelled' });
    await expect(createMockClient().getPost('1001', { signal: controller.signal })).rejects.toMatchObject({ code: 'cancelled' });
  });
});

describe('mock client: screenshot and QA scenarios (DESIGN.md 16.2)', () => {
  async function post(id: string) {
    const result = await outcome(id);
    if (!result.ok) throw new Error(`expected post, got ${result.code}`);
    return result.post;
  }
  const urlsOf = (media: Media[]) =>
    media.flatMap((item) =>
      item.type === 'video' ? item.variants.map((v) => v.url) : item.type === 'gif' ? [item.variant.url] : [item.url],
    );

  it('1010 is the default video marked sensitive', async () => {
    const [video, sensitive] = [await post('1001'), await post('1010')];
    expect(video.sensitive).toBe(false);
    expect(sensitive).toEqual({ ...video, sensitive: true });
  });

  it('1011 is one photo', async () => {
    const [two, one] = [await post('1004'), await post('1011')];
    expect(one.media).toEqual(two.media.slice(0, 1));
    expect(one.media[0]?.type).toBe('photo');
  });

  it('1012 is two videos, the second unavailable', async () => {
    const media = (await post('1012')).media;
    expect(media.map((item) => [item.type, item.available])).toEqual([
      ['video', true],
      ['video', false],
    ]);
  });

  it('1013 is four videos, every URL slow', async () => {
    const media = (await post('1013')).media;
    expect(media.map((item) => item.type)).toEqual(['video', 'video', 'video', 'video']);
    expect(urlsOf(media).every((url) => url.endsWith(MOCK_SLOW_MARK))).toBe(true);
    expect(urlsOf((await post('1007')).media).some((url) => url.includes('#'))).toBe(false);
  });

  it('9000 is the default video with the crash mark at the end of its text', async () => {
    const [video, crash] = [await post('1001'), await post('9000')];
    expect(crash.text).toBe(`${video.text} ${MOCK_CRASH_MARK}`);
    expect(crash.segments.at(-1)).toEqual({ kind: 'text', text: ` ${MOCK_CRASH_MARK}` });
    expect(crash.media).toEqual(video.media);
    expect(video.text).not.toContain(MOCK_CRASH_MARK);
  });

  it('answers synchronously through mockPost, as getPost does after its wait', async () => {
    const images = { thumbnails: ['asset:/t1'], avatars: ['asset:/a1'] };
    expect(mockPost('1007', images)).toEqual(await createMockClient({ sleep: instant, images }).getPost('1007'));
    expect(() => mockPost('4040')).toThrow(EngineError);
    expect(mockPost('1866123456789012402').media).toHaveLength(4);
  });
});

describe('mock client: silent retries (DESIGN.md 8.11)', () => {
  it('asks once per failed request, waiting the scenario’s latency again', async () => {
    const sleep = vi.fn(async () => {});
    const silentRetry = vi.fn<SilentRetry>(async () => true);
    await expect(createMockClient({ sleep }).getPost('5000', { silentRetry })).rejects.toMatchObject({ code: 'network' });
    expect(silentRetry).toHaveBeenCalledTimes(1);
    expect(silentRetry).toHaveBeenCalledWith(expect.objectContaining({ code: 'network', detail: 'mock' }), expect.any(Number));
    expect(sleep.mock.calls).toEqual([
      [2500, undefined],
      [2500, undefined],
    ]);
  });

  it('keeps the error when the policy says no, and never asks after a success', async () => {
    const silentRetry = vi.fn<SilentRetry>(async () => false);
    const client = createMockClient({ sleep: instant });
    await expect(client.getPost('5014', { silentRetry })).rejects.toMatchObject({ code: 'network', status: 503 });
    expect(silentRetry).toHaveBeenCalledTimes(1);
    silentRetry.mockClear();
    await client.getPost('1001', { silentRetry });
    await client.resolveShortLink('https://t.co/abc', { silentRetry });
    expect(silentRetry).not.toHaveBeenCalled();
  });

  it('covers short links too', async () => {
    const silentRetry = vi.fn<SilentRetry>(async () => false);
    await expect(createMockClient({ sleep: instant }).resolveShortLink('https://t.co/broken', { silentRetry })).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(silentRetry).toHaveBeenCalledTimes(1);
  });
});
