/**
 * Telegram: t.me links, and the public post previews saved from t.me (src/engine/__fixtures__/telegram.ts) read
 * into Posts, through the embed client too.
 */
import { describe, expect, it } from 'vitest';

import { TELEGRAM_FIXTURES } from '../__fixtures__/telegram';
import { mediaFileName } from '../filenames';
import { parseInput } from '../links';
import { mockPost } from '../mock';
import { createEmbedClient, type FetchInit } from '../syndication';
import {
  isTelegramId,
  isTelegramMediaUrl,
  normalizeTelegramEmbed,
  parseTelegramCount,
  telegramEmbedUrl,
  telegramIdParts,
} from '../telegram';
import type { Media } from '../types';

const urlOf = (media: Media) => (media.type === 'photo' ? media.url : media.type === 'video' ? media.variants[0]?.url : media.variant.url);

describe('t.me links', () => {
  it.each([
    ['https://t.me/durov/43', 'tg:durov/43'],
    ['t.me/durov/43', 'tg:durov/43'],
    ['https://t.me/s/durov/43', 'tg:durov/43'],
    ['https://telegram.me/durov/43?single', 'tg:durov/43'],
    ['https://telegram.dog/durov/43', 'tg:durov/43'],
    ['www.t.me/durov/43', 'tg:durov/43'],
    ['Look at this: https://t.me/telegram/300 🔥', 'tg:telegram/300'],
    ['https://t.me/telegram/0300', 'tg:telegram/300'],
    // A group with topics: /{group}/{topic}/{post}.
    ['https://t.me/somegroup/12/345', 'tg:somegroup/345'],
  ])('reads %s as a post', (text, id) => {
    expect(parseInput(text)).toMatchObject({ kind: 'post', id, source: 'telegram', url: `https://t.me/${id.slice(3)}` });
  });

  it('names the channel as the handle', () => {
    expect(parseInput('https://t.me/durov/43')).toMatchObject({ handle: 'durov', matched: 'https://t.me/durov/43' });
  });

  it.each([
    ['https://t.me/c/1234567/89', 'private'],
    ['https://t.me/+AbCdEf123', 'private'],
    ['https://t.me/joinchat/AbCdEf', 'private'],
    ['https://t.me/durov', 'channel'],
    ['https://t.me/s/durov', 'channel'],
    ['https://t.me/addstickers/Animals', 'other'],
    ['https://t.me/', 'other'],
  ])('tells %s apart from a post: %s', (text, what) => {
    expect(parseInput(text)).toEqual({ kind: 'telegram_other', what, url: text });
  });

  it('prefers a post found later in the text to a t.me page before it', () => {
    expect(parseInput('https://t.me/durov and https://t.me/durov/43')).toMatchObject({ kind: 'post', id: 'tg:durov/43' });
  });

  it('keeps X links first when they come first', () => {
    expect(parseInput('https://x.com/a/status/123 https://t.me/durov/43')).toMatchObject({ kind: 'post', id: '123', source: 'x' });
  });

  it('splits and rebuilds ids', () => {
    expect(isTelegramId('tg:durov/43')).toBe(true);
    expect(isTelegramId('1234567890')).toBe(false);
    expect(telegramIdParts('tg:durov/43')).toEqual({ channel: 'durov', message: '43' });
    expect(telegramIdParts('tg:durov/43/1')).toBeUndefined();
    expect(telegramIdParts('tg:../43')).toBeUndefined();
    expect(telegramEmbedUrl('tg:durov/43')).toBe('https://t.me/durov/43?embed=1&mode=tme');
    expect(() => telegramEmbedUrl('123')).toThrow();
  });
});

describe('Telegram media hosts', () => {
  it('accepts https on cdnN.telesco.pe and cdnN.cdn-telegram.org only', () => {
    expect(isTelegramMediaUrl('https://cdn4.telesco.pe/file/a.jpg')).toBe(true);
    expect(isTelegramMediaUrl('https://cdn1.cdn-telegram.org/file/a.mp4')).toBe(true);
    expect(isTelegramMediaUrl('http://cdn4.telesco.pe/file/a.jpg')).toBe(false);
    expect(isTelegramMediaUrl('https://cdn4.telesco.pe.example.com/file/a.jpg')).toBe(false);
    expect(isTelegramMediaUrl('https://evil.example/cdn4.telesco.pe/a.jpg')).toBe(false);
    expect(isTelegramMediaUrl('https://telegram.org/img/emoji/40/F09F918D.png')).toBe(false);
  });
});

describe('Telegram post previews', () => {
  it('reads a video post: channel, verified badge, avatar, text, views, date and the video', () => {
    const post = normalizeTelegramEmbed(TELEGRAM_FIXTURES.video, 'tg:telegram/300');
    expect(post).toMatchObject({
      id: 'tg:telegram/300',
      url: 'https://t.me/telegram/300',
      platform: 'telegram',
      author: { name: 'Telegram News', handle: 'telegram', avatarShape: 'circle', verified: 'blue', profileUrl: 'https://t.me/telegram' },
      createdAt: '2024-04-29T12:29:41.000Z',
      stats: { views: 2_820_000 },
      sensitive: false,
    });
    expect(isTelegramMediaUrl(post.author.avatarUrl)).toBe(true);
    expect(post.text.startsWith('Birthdays. You can add your date of birth to your profile')).toBe(true);
    expect(post.text).toContain('\n\nApril Update\n1 • 2');
    expect(post.text.endsWith('• More')).toBe(true);
    expect(post.media).toHaveLength(1);
    const video = post.media[0];
    expect(video).toMatchObject({
      type: 'video',
      index: 1,
      width: 1920,
      height: 1920,
      aspectRatio: 1,
      durationMs: 10_000,
      available: true,
    });
    expect(urlOf(video as Media)).toMatch(/^https:\/\/cdn1\.telesco\.pe\/file\/f4a2c11d62\.mp4\?token=/);
    expect(isTelegramMediaUrl((video as Media).thumbnail.large)).toBe(true);
  });

  it('spells its text and segments the same way, with links kept', () => {
    const post = normalizeTelegramEmbed(TELEGRAM_FIXTURES.video, 'tg:telegram/300');
    expect(post.segments.map((segment) => segment.text).join('')).toBe(post.text);
    expect(post.segments).toContainEqual({ kind: 'link', text: '1', url: 'https://t.me/telegram/295' });
  });

  it('takes a video once when the preview also holds a blurred copy of it', () => {
    const post = normalizeTelegramEmbed(TELEGRAM_FIXTURES.videoWithBlurredCopy, 'tg:telegram/251');
    expect(post.media).toHaveLength(1);
    expect(post.media[0]).toMatchObject({ type: 'video', width: 1080, height: 1440, durationMs: 19_000 });
  });

  it('reads a photo post', () => {
    const post = normalizeTelegramEmbed(TELEGRAM_FIXTURES.photo, 'tg:telegram/253');
    expect(post.media).toHaveLength(1);
    expect(post.media[0]).toMatchObject({ type: 'photo', format: 'jpg', width: 800, height: 800, aspectRatio: 1 });
    expect(isTelegramMediaUrl(urlOf(post.media[0] as Media))).toBe(true);
  });

  it('reads an album, item by item, with each item’s own shape', () => {
    const post = normalizeTelegramEmbed(TELEGRAM_FIXTURES.album, 'tg:mash/80208');
    expect(post.media.map((media) => media.type)).toEqual(['video', 'photo']);
    expect(post.media.map((media) => media.key)).toEqual(['tg:mash/80208:1', 'tg:mash/80208:2']);
    // An album lays its items out in boxes of its own: only the shape is the file's.
    expect(post.media[0]).toMatchObject({ aspectRatio: 1, width: undefined, durationMs: 11_000 });
    expect(post.author).toMatchObject({ name: 'Mash', handle: 'mash' });
    expect(post.stats.views).toBe(238_000);
  });

  it('keeps a post of text only, leaving out its link preview: its text can be copied', () => {
    const post = normalizeTelegramEmbed(TELEGRAM_FIXTURES.textWithLinkPreview, 'tg:telegram/250');
    expect(post.media).toEqual([]);
    expect(post.text.startsWith('For all the changes in the October update')).toBe(true);
    expect(post.text).toContain('https://telegram.org/blog/reply-revolution');
    expect(post.text).not.toContain('Replies 2.0, Adjustable Link Previews');
  });

  it('keeps a post with a document as text: a document has no file in the preview', () => {
    const post = normalizeTelegramEmbed(TELEGRAM_FIXTURES.document, 'tg:meduzalive/151996');
    expect(post.media).toEqual([]);
    expect(post.author.name).toBe('Медуза — LIVE');
    expect(post.text.startsWith('Почему Латвия не продлила ВНЖ')).toBe(true);
    expect(post.stats.views).toBe(91_700);
  });

  it('reads long text whole, with its paragraphs', () => {
    const post = normalizeTelegramEmbed(TELEGRAM_FIXTURES.longText, 'tg:durov/142');
    expect(post.text.length).toBeGreaterThan(2000);
    expect(post.text.split('\n\n').length).toBeGreaterThan(5);
    expect(post.text).not.toMatch(/<|&nbsp;|&#/);
  });

  it('reads mentions as their text', () => {
    const post = normalizeTelegramEmbed(TELEGRAM_FIXTURES.verifiedPhoto, 'tg:durov/43');
    expect(post.text).toBe('This October we are working on new features for @telegram from a castle in Umbria, Italy.');
    expect(post.createdAt).toBe('2016-10-09T18:53:49.000Z');
  });

  it('says a missing post or channel is not found', () => {
    expect(() => normalizeTelegramEmbed(TELEGRAM_FIXTURES.postNotFound, 'tg:telegram/272')).toThrow(
      expect.objectContaining({ code: 'not_found', detail: 'Telegram: Post not found' }),
    );
    expect(() => normalizeTelegramEmbed(TELEGRAM_FIXTURES.channelNotFound, 'tg:thischanneldoesnotexist9912/5')).toThrow(
      expect.objectContaining({ code: 'not_found' }),
    );
  });

  it('says Telegram changed when the page holds no message', () => {
    expect(() => normalizeTelegramEmbed('<html><body>Oops</body></html>', 'tg:durov/43')).toThrow(
      expect.objectContaining({ code: 'x_changed' }),
    );
  });

  it('says a video too large for the preview, with nothing else, is unavailable', () => {
    const html = TELEGRAM_FIXTURES.videoWithBlurredCopy
      .replace(/<video\b[^>]*><\/video>/g, '')
      .replace(/<div class="tgme_widget_message_text[\s\S]*?<\/div>/, '');
    expect(() => normalizeTelegramEmbed(html, 'tg:telegram/251')).toThrow(
      expect.objectContaining({ code: 'unavailable', unavailableReason: 'media_removed' }),
    );
  });

  it('says a post Telegram only shows in its app is unavailable, and keeps text whose media stayed there', () => {
    const appOnly = TELEGRAM_FIXTURES.album
      .replace(
        /<div class="tgme_widget_message_grouped_wrap[\s\S]*?<div class="tgme_widget_message_text/,
        '<div class="tgme_widget_message_text',
      )
      .replace(/<div class="tgme_widget_message_text[\s\S]*?<\/div><\/div>/, '</div>');
    expect(() => normalizeTelegramEmbed(appOnly, 'tg:mash/80208')).toThrow(
      expect.objectContaining({ code: 'unavailable', unavailableReason: 'protected' }),
    );
    const tooLarge = TELEGRAM_FIXTURES.video.replace(/<video\b[^>]*><\/video>/g, '');
    const post = normalizeTelegramEmbed(tooLarge, 'tg:telegram/300');
    expect(post.media).toEqual([]);
    expect(post.mediaInApp).toBe(1);
    expect(post.text.startsWith('Birthdays.')).toBe(true);
  });

  it('drops media off Telegram’s servers', () => {
    const html = TELEGRAM_FIXTURES.photo.replace(/https:\/\/cdn1\.telesco\.pe\/file\/pWjM/g, 'https://evil.example/file/pWjM');
    const post = normalizeTelegramEmbed(html, 'tg:telegram/253');
    expect(post.media).toEqual([]);
  });

  it('reads counts as Telegram writes them', () => {
    expect(parseTelegramCount('888K')).toBe(888_000);
    expect(parseTelegramCount('2.82M')).toBe(2_820_000);
    expect(parseTelegramCount('91.7K')).toBe(91_700);
    expect(parseTelegramCount('1204')).toBe(1204);
    expect(parseTelegramCount('')).toBeUndefined();
  });

  it('names files for the channel and post', () => {
    const post = normalizeTelegramEmbed(TELEGRAM_FIXTURES.album, 'tg:mash/80208');
    expect(post.media.map((media) => mediaFileName(post, media))).toEqual(['mash_80208_1.mp4', 'mash_80208_2.jpg']);
  });
});

describe('the embed client with Telegram ids', () => {
  const html =
    (body: string, status = 200) =>
    async (url: string, init?: FetchInit) => {
      requests.push({ url, init });
      return { ok: status < 400, status, url, headers: { get: () => null }, text: async () => body };
    };
  const requests: { url: string; init?: FetchInit }[] = [];

  it('asks t.me for the preview, without cookies, and reads it', async () => {
    requests.length = 0;
    const post = await createEmbedClient({ fetch: html(TELEGRAM_FIXTURES.video) }).getPost('tg:telegram/300');
    expect(post.media[0]?.type).toBe('video');
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toBe('https://t.me/telegram/300?embed=1&mode=tme');
    expect(requests[0]?.init).toMatchObject({ credentials: 'omit' });
  });

  it('maps statuses as for X', async () => {
    await expect(createEmbedClient({ fetch: html('', 404) }).getPost('tg:telegram/300')).rejects.toMatchObject({ code: 'not_found' });
    await expect(createEmbedClient({ fetch: html('', 429) }).getPost('tg:telegram/300')).rejects.toMatchObject({ code: 'rate_limited' });
    await expect(createEmbedClient({ fetch: html('', 502) }).getPost('tg:telegram/300')).rejects.toMatchObject({ code: 'network' });
  });
});

describe('the mock client’s Telegram demos', () => {
  it('serves the video, photo and text posts, and a missing post', () => {
    expect(mockPost('tg:telegram/300').media[0]?.type).toBe('video');
    expect(mockPost('tg:anything/253').media[0]?.type).toBe('photo');
    expect(mockPost('tg:telegram/250').media).toEqual([]);
    expect(mockPost('tg:somechannel/12345').platform).toBe('telegram');
    expect(() => mockPost('tg:telegram/404')).toThrow(expect.objectContaining({ code: 'not_found' }));
  });
});
