import { describe, expect, it, vi } from 'vitest';
import embedLong from '@/engine/__fixtures__/sources/embed-long-post.json';
import embedVideo from '@/engine/__fixtures__/sources/embed-video.json';
import fxLong from '@/engine/__fixtures__/sources/fxtwitter-long-post.json';
import fxVideo from '@/engine/__fixtures__/sources/fxtwitter-video.json';
import vxVideo from '@/engine/__fixtures__/sources/vxtwitter-video.json';
import suspended from '@/engine/__fixtures__/tombstone-suspended.json';
import { createXClient } from '@/engine/client';
import type { SilentRetry } from '@/engine/http';
import type { OpenPage } from '@/engine/sources/embed-page';
import { failureOf, json, network, redirect, response } from './network';

const ID = '1732824684683784516';
const FX = `https://api.fxtwitter.com/2/status/${ID}`;
const VX = `https://api.vxtwitter.com/i/status/${ID}`;
const page = (value: unknown): OpenPage => vi.fn(async () => JSON.stringify({ status: 200, body: JSON.stringify(value) }));

describe('createXClient: posts', () => {
  it('asks FxTwitter first', async () => {
    const fetch = network({ [FX]: json(fxVideo) });
    const openPage = page(embedVideo);
    await expect(createXClient({ fetch, openPage }).getPost(ID)).resolves.toMatchObject({ id: ID, media: [{ type: 'video' }] });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([FX]);
    expect(openPage).not.toHaveBeenCalled();
  });

  it('then opens X’s own embed page', async () => {
    const fetch = network({ [FX]: response(503, '') });
    const openPage = page(embedVideo);
    await expect(createXClient({ fetch, openPage }).getPost(ID)).resolves.toMatchObject({ id: ID, media: [{ type: 'video' }] });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([FX]);
    expect(openPage).toHaveBeenCalledTimes(1);
  });

  it('then asks VxTwitter', async () => {
    const fetch = network({ [FX]: response(503, ''), [VX]: json(vxVideo) });
    const openPage: OpenPage = () => Promise.reject(new Error('no web view'));
    await expect(createXClient({ fetch, openPage }).getPost(ID)).resolves.toMatchObject({ id: ID, media: [{ type: 'video' }] });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([FX, VX]);
    // Where no web view can be opened, there are two sources.
    await expect(createXClient({ fetch }).getPost(ID)).resolves.toMatchObject({ id: ID });
  });

  it('gives the same post whoever answers', async () => {
    const down = response(503, '');
    const posts = await Promise.all([
      createXClient({ fetch: network({ [FX]: json(fxVideo) }) }).getPost(ID),
      createXClient({ fetch: network({ [FX]: down }), openPage: page(embedVideo) }).getPost(ID),
      createXClient({ fetch: network({ [FX]: down, [VX]: json(vxVideo) }) }).getPost(ID),
    ]);
    const essence = posts.map(({ id, url, text, createdAt, media }) => ({
      id,
      url,
      text,
      createdAt,
      media: media.map(({ key, mediaId, type, width, height }) => ({ key, mediaId, type, width, height })),
      best: media[0]?.type === 'video' && media[0].variants[0]?.url.split('?')[0],
    }));
    expect(essence[1]).toEqual(essence[0]);
    expect(essence[2]).toEqual(essence[0]);
  });

  it('shows a sensitive post only when X’s own page shows it, whoever else has it', async () => {
    const sensitive = { ...fxVideo, status: { ...fxVideo.status, possibly_sensitive: true } };
    const fetch = network({ [FX]: json(sensitive), [VX]: json({ ...vxVideo, possibly_sensitive: true }) });
    const hidden = createXClient({ fetch, openPage: page({ __typename: 'TweetTombstone', tombstone: {} }) });
    expect(await failureOf(hidden.getPost(ID))).toMatchObject({ code: 'unavailable' });
    const visible = createXClient({ fetch, openPage: page({ ...embedVideo, possibly_sensitive: true }) });
    await expect(visible.getPost(ID)).resolves.toMatchObject({ id: ID, sensitive: true, media: [{ type: 'video' }] });
    // Without a web view nobody can ask X, and nobody says it's hidden.
    await expect(createXClient({ fetch }).getPost(ID)).resolves.toMatchObject({ id: ID, sensitive: true });
  });

  it('keeps the whole text of a long sensitive post, although X’s page, which decides on it, cuts the text', async () => {
    const id = fxLong.status.id;
    const load = (sensitive: boolean) => {
      const answer = json({ ...fxLong, status: { ...fxLong.status, possibly_sensitive: sensitive } });
      const fetch = network({ [`https://api.fxtwitter.com/2/status/${id}`]: answer });
      return createXClient({ fetch, openPage: page({ ...embedLong, possibly_sensitive: sensitive }) }).getPost(id);
    };
    const [plain, sensitive] = [await load(false), await load(true)];
    const { text, segments } = plain;
    expect(sensitive).toMatchObject({ text, segments, sensitive: true, provisional: undefined });
    expect(sensitive.text).not.toMatch(/…$/);
    expect(sensitive.media.map(({ key }) => key)).toEqual(plain.media.map(({ key }) => key));
  });

  it('passes on X’s reason without asking anyone else', async () => {
    const fetch = network({ [FX]: json({ code: 404, status: null }, 404) });
    const client = createXClient({ fetch, openPage: page(suspended) });
    expect(await failureOf(client.getPost(ID))).toMatchObject({ code: 'unavailable', unavailableReason: 'suspended' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('asks the silent retry policy once, about the whole lookup', async () => {
    let round = 0;
    const flaky = () => (++round > 2 ? json(fxVideo) : response(503, ''));
    const fetch = network({ [FX]: async () => flaky(), [VX]: async () => flaky() });
    const silentRetry = vi.fn<SilentRetry>(async () => true);
    await expect(createXClient({ fetch }).getPost(ID, { silentRetry })).resolves.toMatchObject({ id: ID });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([FX, VX, FX]);
    expect(silentRetry.mock.calls).toEqual([[expect.objectContaining({ code: 'network', status: 503 }), expect.any(Number)]]);
  });

  it('cancels', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetch = network({ [FX]: json(fxVideo) });
    expect((await failureOf(createXClient({ fetch }).getPost(ID, { signal: controller.signal }))).code).toBe('cancelled');
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(['12a', '', '1/../2', '123456789012345678901'])('rejects the id %j without asking anyone', async (id) => {
    const fetch = network({});
    expect((await failureOf(createXClient({ fetch }).getPost(id))).code).toBe('invalid_link');
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('createXClient: short links', () => {
  it('follows them on X’s short-link hosts', async () => {
    const fetch = network({ 'https://t.co/abc': redirect(`https://x.com/SpaceX/status/${ID}`) });
    await expect(createXClient({ fetch }).resolveShortLink('https://t.co/abc')).resolves.toMatchObject({ kind: 'post', id: ID });
  });
});
