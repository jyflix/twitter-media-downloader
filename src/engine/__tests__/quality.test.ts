import { describe, expect, it } from 'vitest';
import gif from '../__fixtures__/gif.json';
import photos from '../__fixtures__/photos-2.json';
import spacex from '../__fixtures__/video-landscape-spacex.json';
import vertical from '../__fixtures__/video-multi2-vertical-ctv.json';
import { mediaFileName, sanitizeFileName } from '../filenames';
import { buildVariants } from '../media';
import { normalizePost } from '../normalize';
import { bestLabel, defaultSelection, findVariant, isHd, pickVariant } from '../quality';
import type { VideoMedia } from '../types';

const videoOf = (raw: unknown, index = 0) => {
  const media = normalizePost(raw, '1').media[index];
  if (media?.type !== 'video') throw new Error('expected video');
  return media;
};

describe('pickVariant', () => {
  it('picks the best variant by default and for "ask"', () => {
    expect(pickVariant(videoOf(spacex), 'best').label).toBe('1080p');
    expect(pickVariant(videoOf(spacex), 'ask').label).toBe('1080p');
  });

  it('picks ≤480p for data saver', () => {
    expect(pickVariant(videoOf(spacex), 'data_saver').label).toBe('360p');
    expect(pickVariant(videoOf(vertical), 'data_saver').label).toBe('480p');
  });

  it('falls back sensibly when sizes are unknown or all large', () => {
    const unknown: VideoMedia = {
      ...videoOf(spacex),
      variants: buildVariants(
        ['a', 'b', 'c'].map((n, i) => ({ bitrate: (3 - i) * 1000, content_type: 'video/mp4', url: `https://video.twimg.com/${n}.mp4` })),
      ),
    };
    expect(pickVariant(unknown, 'data_saver').label).toBe('Medium');
    const allHd: VideoMedia = { ...videoOf(spacex), variants: videoOf(spacex).variants.slice(0, 2) };
    expect(pickVariant(allHd, 'data_saver').label).toBe('720p');
  });
});

describe('selection helpers', () => {
  it('works across media types', () => {
    const gifMedia = normalizePost(gif, '1').media[0];
    const photo = normalizePost(photos, '1').media[0];
    if (!gifMedia || !photo) throw new Error('fixtures');
    expect(defaultSelection(gifMedia, 'best')?.label).toBe('GIF');
    expect(defaultSelection(photo, 'best')).toBeUndefined();
    expect(bestLabel(videoOf(spacex))).toBe('1080p');
    expect(bestLabel(gifMedia)).toBe('GIF');
    expect(bestLabel(photo)).toBe('Photo');
    const video = videoOf(spacex);
    expect(findVariant(video, { url: video.variants[1]?.url })?.label).toBe('720p');
    expect(findVariant(video, { label: '360p' })?.label).toBe('360p');
    expect(isHd(video.variants[1] as VideoMedia['variants'][number])).toBe(true);
    expect(isHd(video.variants[2] as VideoMedia['variants'][number])).toBe(false);
  });
});

describe('file names', () => {
  it('names files by author, post and position', () => {
    const single = normalizePost(spacex, '1');
    expect(mediaFileName(single, single.media[0] as VideoMedia)).toBe('SpaceX_1732824684683784516.mp4');
    const multi = normalizePost(vertical, '1');
    expect(mediaFileName(multi, multi.media[1] as VideoMedia)).toBe('JocelynVLaidlaw_1600649710662213632_2.mp4');
    const pics = normalizePost(photos, '1');
    expect(mediaFileName(pics, pics.media[0] as VideoMedia)).toBe('maralens_1866123456789012346_1.jpg');
  });

  it('sanitizes unsafe names', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('etc_passwd');
    expect(sanitizeFileName('Café Ünïcode / name')).toBe('Cafe_Unicode_name');
    expect(sanitizeFileName('???')).toBe('x-video');
  });
});
