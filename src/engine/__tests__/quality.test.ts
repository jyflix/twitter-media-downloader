import { describe, expect, it } from 'vitest';
import photos from '../__fixtures__/photos-2.json';
import spacex from '../__fixtures__/video-landscape-spacex.json';
import vertical from '../__fixtures__/video-multi2-vertical.json';
import { mediaFileName, sanitizeFileName } from '../filenames';
import { buildVariants } from '../media';
import { normalizePost } from '../normalize';
import { findVariant, pickVariant } from '../quality';
import type { VideoMedia } from '../types';

const videoOf = (raw: unknown, index = 0) => {
  const media = normalizePost(raw, '1').media[index];
  if (media?.type !== 'video') throw new Error('expected video');
  return media;
};

describe('pickVariant', () => {
  it('picks the best variant by default', () => {
    expect(pickVariant(videoOf(spacex), 'best').label).toBe('1080p');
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

describe('findVariant', () => {
  it('finds a variant by URL, else by label', () => {
    const video = videoOf(spacex);
    expect(findVariant(video, { url: video.variants[1]?.url })?.label).toBe('720p');
    expect(findVariant(video, { label: '360p' })?.label).toBe('360p');
  });
});

describe('file names', () => {
  it('names files by author, post and position', () => {
    const single = normalizePost(spacex, '1');
    expect(mediaFileName(single, single.media[0] as VideoMedia)).toBe('SpaceX_1732824684683784516.mp4');
    const multi = normalizePost(vertical, '1');
    expect(mediaFileName(multi, multi.media[1] as VideoMedia)).toBe('inesonfoot_1866123456789012401_2.mp4');
    const pics = normalizePost(photos, '1');
    expect(mediaFileName(pics, pics.media[0] as VideoMedia)).toBe('maralens_1866123456789012346_1.jpg');
  });

  it('sanitizes unsafe names', () => {
    expect(sanitizeFileName('../../etc/passwd')).toBe('etc_passwd');
    expect(sanitizeFileName('Café Ünïcode / name')).toBe('Cafe_Unicode_name');
    expect(sanitizeFileName('???')).toBe('x-video');
  });
});
