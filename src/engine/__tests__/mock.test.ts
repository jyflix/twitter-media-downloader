import { describe, expect, it, vi } from 'vitest';
import { EngineError } from '../errors';
import type { SilentRetry } from '../http';
import {
  abortableSleep,
  createMockClient,
  hasMockMark,
  MOCK_BYTES_MARK,
  MOCK_CRASH_MARK,
  MOCK_FAIL_HOST,
  MOCK_IMAGE_CUTS,
  MOCK_SCENARIOS,
  MOCK_SLOW_MARK,
  mockFileBytes,
  mockImageFiles,
  mockPost,
  withMockMarksOf,
} from '../mock';
import type { Media, Post } from '../types';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const { existsSync, readFileSync }: { existsSync(file: string): boolean; readFileSync(file: string): Uint8Array } = nodeRequire('node:fs');
const { dirname }: { dirname(file: string): string } = nodeRequire('node:path');
const PUBLIC = `${dirname(nodeRequire.resolve('../../../package.json'))}/public`;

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
    ['4041', { code: 'not_found', status: 404, unsure: true }],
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

  it('opens the posts of text, a link preview and a poll (4200, 4202, 4203) as posts without media', async () => {
    for (const id of ['4200', '4202', '4203']) {
      const result = await outcome(id);
      expect(result.ok, id).toBe(true);
    }
    expect(mockPost('4203').text).toContain('Quick poll');
    expect(mockPost('4203').media).toEqual([]);
  });

  it('gives no-media errors a preview of the post, with demo avatars when the client has them (8.5)', async () => {
    const plain = await outcome('4204');
    if (plain.ok) throw new Error('expected an error');
    expect(plain.error.preview).toMatchObject({ author: { handle: 'launchclub' }, text: expect.stringContaining('Join our Space') });
    const demo = createMockClient({ sleep: instant, images: { avatars: ['asset:/a1'] } });
    const error = await demo.getPost('4204').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(EngineError);
    expect(error).toMatchObject({
      code: 'no_media',
      noMediaKind: 'space',
      preview: { author: { avatarUrl: 'asset:/a1', handle: 'launchclub' } },
    });
  });

  it('rigs download scenarios through media URLs', async () => {
    const failing = await outcome('5002');
    const slow = await outcome('5003');
    if (!failing.ok || !slow.ok) throw new Error('expected posts');
    const failUrl = failing.post.media[0]?.type === 'video' ? failing.post.media[0].variants[0]?.url : '';
    const slowUrl = slow.post.media[0]?.type === 'video' ? slow.post.media[0].variants[0]?.url : '';
    expect(failUrl).toContain(MOCK_FAIL_HOST);
    expect(hasMockMark(slowUrl ?? '', MOCK_SLOW_MARK)).toBe(true);
  });

  it('loads real fixture ids and defaults unknown ids to a video', async () => {
    const byFixture = await outcome('1866123456789012402');
    const unknown = await outcome('123456789');
    expect(byFixture.ok && byFixture.post.media.length).toBe(4);
    expect(unknown.ok && unknown.post.media[0]?.type).toBe('video');
  });

  it('swaps in local images, each scene cut to the shape of its item', async () => {
    const client = createMockClient({ sleep: instant, images: { thumbnails: ['asset:/t1', 'asset:/t2'], avatars: ['asset:/a1'] } });
    const post = await client.getPost('1004');
    expect(post.author.avatarUrl).toBe('asset:/a1');
    // A 2048×1365 photo, then a 1365×2048 one.
    expect(post.media.map((m) => m.thumbnail)).toEqual([
      { small: 'asset:/t2-3x2', medium: 'asset:/t2-3x2', large: 'asset:/t2-3x2' },
      { small: 'asset:/t1-2x3', medium: 'asset:/t1-2x3', large: 'asset:/t1-2x3' },
    ]);
    expect(post.media[0]?.type === 'photo' && post.media[0].url).toBe(`asset:/t2-3x2${MOCK_BYTES_MARK}559104`);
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
    expect(urlsOf(media).every((url) => hasMockMark(url, MOCK_SLOW_MARK))).toBe(true);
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

describe('mock client: how the posts look (DESIGN.md 16.2)', () => {
  /** The web preview's images (src/core/client.web.ts). */
  const DEMO = {
    thumbnails: [1, 2, 3, 4, 5, 6].map((n) => `/demo/media-${n}.jpg`),
    avatars: [2, 3, 4].map((n) => `/demo/avatar-${n}.png`),
  };
  /** Every scenario that answers with a post, as the web preview shows it. */
  const POSTS = MOCK_SCENARIOS.flatMap(({ id }): [string, Post][] => {
    try {
      return [[id, mockPost(id, DEMO)]];
    } catch {
      return [];
    }
  });
  /** The authors of every no-media preview, as the web preview shows them. */
  const PREVIEWS = MOCK_SCENARIOS.flatMap(({ id }) => {
    try {
      mockPost(id, DEMO);
      return [];
    } catch (error) {
      return error instanceof EngineError && error.preview ? [[id, error.preview.author] as const] : [];
    }
  });

  /** A JPEG's width and height, from its start-of-frame segment. */
  function jpegSize(file: Uint8Array): [number, number] {
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    for (let at = 2; at + 9 < file.byteLength; at += 2 + view.getUint16(at + 2)) {
      const marker = view.getUint16(at);
      if (marker >= 0xffc0 && marker <= 0xffc3) return [view.getUint16(at + 7), view.getUint16(at + 5)];
    }
    throw new Error('no start-of-frame segment');
  }

  it('has a scenario of every kind', () => {
    expect(POSTS.length).toBeGreaterThan(20);
    expect(PREVIEWS.length).toBeGreaterThanOrEqual(3);
  });

  it('names each square scene’s cuts after their shape', () => {
    expect(mockImageFiles({ thumbnails: ['/demo/media-1.jpg'], avatars: ['/demo/avatar-2.png'] })).toEqual([
      '/demo/media-1.jpg',
      ...MOCK_IMAGE_CUTS.map(([width, height]) => `/demo/media-1-${width}x${height}.jpg`),
      '/demo/avatar-2.png',
    ]);
  });

  it('has every image it can show in public/demo, so the preview never loads one from anywhere else', () => {
    for (const url of mockImageFiles(DEMO)) expect(existsSync(`${PUBLIC}${url}`), url).toBe(true);
  });

  it('shows each item one local image whose shape is the item’s own, so nothing is pillarboxed', () => {
    const files = new Set(mockImageFiles(DEMO));
    for (const [id, post] of POSTS) {
      for (const item of post.media) {
        const { small, medium, large } = item.thumbnail;
        expect([small, medium], `${id}, item ${item.index}`).toEqual([large, large]);
        expect(files.has(large), `${id}: ${large}`).toBe(true);
        const [width, height] = jpegSize(readFileSync(`${PUBLIC}${large}`));
        expect(Math.abs(width / height / item.aspectRatio - 1), `${id}, item ${item.index}: ${large} is ${width}×${height}`).toBeLessThan(
          0.01,
        );
        if (item.type === 'photo') expect(item.url.startsWith(`${large}#`), id).toBe(true);
      }
    }
  });

  it('shows a post the same way in every scenario, and an author the same way everywhere', () => {
    const posts = new Map<string, Post>();
    const avatars = new Map<string, string | undefined>();
    const avatarOf = (where: string, handle: string, avatar: string | undefined) => {
      if (!avatars.has(handle)) avatars.set(handle, avatar);
      expect(avatar, `${where}: @${handle}`).toBe(avatars.get(handle));
    };
    for (const [id, post] of POSTS) {
      const first = posts.get(post.id) ?? post;
      posts.set(post.id, first);
      expect(post.author, id).toEqual(first.author);
      expect(post.text.startsWith(first.text), id).toBe(true);
      // 1011 keeps the first photo of 1004.
      expect(
        post.media.map((item) => item.thumbnail),
        id,
      ).toEqual(first.media.slice(0, post.media.length).map((item) => item.thumbnail));
      avatarOf(id, post.author.handle, post.author.avatarUrl);
      if (post.mediaSource) avatarOf(id, post.mediaSource.author.handle, post.mediaSource.author.avatarUrl);
    }
    for (const [id, author] of PREVIEWS) avatarOf(id, author.handle, author.avatarUrl);
    // The live broadcast (4201) is SpaceX's too.
    expect(PREVIEWS.find(([id]) => id === '4201')?.[1].avatarUrl).toBe(mockPost('1001', DEMO).author.avatarUrl);
  });

  it('never shows the demo avatar whose gradient starts at X’s brand blue (0.2)', () => {
    const shown = [
      ...POSTS.flatMap(([, post]) => [post.author.avatarUrl, post.mediaSource?.author.avatarUrl]),
      ...PREVIEWS.map(([, author]) => author.avatarUrl),
    ];
    expect(shown.filter(Boolean).length).toBeGreaterThan(30);
    expect(shown).not.toContain('/demo/avatar-1.png');
  });

  it('shows invented authors, with links and text that go with them', () => {
    expect(mockPost('1002')).toMatchObject({
      author: { name: 'Inês Duarte', handle: 'inesonfoot', profileUrl: 'https://x.com/inesonfoot' },
      url: 'https://x.com/inesonfoot/status/1866123456789012401',
      text: 'Lisbon at golden hour, then after dark. Two walks from the same weekend 🌇 #travel',
    });
    expect(mockPost('1006')).toMatchObject({
      author: { name: 'Libby Marsh', handle: 'libbymarsh' },
      text: 'this is me every week',
      mediaSource: { url: 'https://x.com/jonahreyes/status/1866123456789012403', author: { name: 'Jonah Reyes', handle: 'jonahreyes' } },
    });
    expect(mockPost('1007')).toMatchObject({
      author: { name: 'Kai Moreno', handle: 'kaiflies' },
      text: expect.stringContaining('drone clips'),
    });
    for (const [id, post] of POSTS) {
      expect(post.segments.map((segment) => segment.text).join(''), id).toBe(post.text);
      expect(post.url, id).toBe(`https://x.com/${post.author.handle}/status/${post.id}`);
      expect(post.author.profileUrl, id).toBe(`https://x.com/${post.author.handle}`);
    }
    // On native, X's avatar URLs follow the new handle too.
    expect(mockPost('1007').author.avatarUrl).toMatch(/\/kaiflies_200x200\.jpg$/);
  });

  it('marks every media URL with the size of its file: a video’s estimate, a typical GIF or photo', () => {
    for (const [id, post] of POSTS) {
      for (const item of post.media) {
        const pixels = (item.width ?? 0) * (item.height ?? 0);
        if (item.type === 'video') {
          for (const variant of item.variants) expect(mockFileBytes(variant.url), `${id}, ${variant.label}`).toBe(variant.estimatedBytes);
        } else if (item.type === 'gif') {
          expect(mockFileBytes(item.variant.url), id).toBe(pixels * 4);
        } else {
          expect(mockFileBytes(item.url), id).toBe(Math.round(pixels * 0.2));
        }
      }
    }
    const video = mockPost('1001', DEMO).media[0];
    expect(video?.type === 'video' && video.variants.map((variant) => mockFileBytes(variant.url))).toEqual([
      148_161_312, 31_095_584, 11_889_488, 3_658_304,
    ]);
    const gif = mockPost('1003', DEMO).media[0];
    expect(gif?.type === 'gif' && mockFileBytes(gif.variant.url)).toBe(537_840);
    // Native mock builds download X's real files: no sizes, and no demo images.
    expect(JSON.stringify(mockPost('1005'))).not.toContain(MOCK_BYTES_MARK);
    expect(JSON.stringify(mockPost('1005'))).not.toContain('/demo/');
  });

  it('reads a size mark, and never carries one over to another file', () => {
    const url = 'https://video.twimg.com/a.mp4?tag=14';
    expect(mockFileBytes(url)).toBeUndefined();
    expect(mockFileBytes(`${url}${MOCK_SLOW_MARK}${MOCK_BYTES_MARK}1200#xvideo-mock-stall`)).toBe(1200);
    expect(mockFileBytes(`${url}${MOCK_BYTES_MARK}12x`)).toBeUndefined();
    expect(mockFileBytes(`${url}${MOCK_BYTES_MARK}0`)).toBeUndefined();
    const fresh = `https://video.twimg.com/b.mp4${MOCK_BYTES_MARK}600`;
    expect(withMockMarksOf(`${url}${MOCK_SLOW_MARK}${MOCK_BYTES_MARK}1200`, fresh)).toBe(`${fresh}${MOCK_SLOW_MARK}`);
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
