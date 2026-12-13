import { describe, expect, it } from 'vitest';
import { EngineError } from '../errors';
import { abortableSleep, createMockClient, MOCK_FAIL_HOST, MOCK_SCENARIOS, MOCK_SLOW_MARK } from '../mock';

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
