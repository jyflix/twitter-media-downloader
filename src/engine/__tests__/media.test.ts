import { describe, expect, it } from 'vitest';
import spacex from '../__fixtures__/video-landscape-spacex.json';
import {
  AVATAR_HOSTS,
  avatarUrl,
  buildVariants,
  estimateBytes,
  imageFormat,
  isOnHosts,
  MEDIA_HOSTS,
  mediaIdOf,
  parseMediaDetail,
  type RawMediaDetail,
  sizedImageUrl,
  variantDimensions,
} from '../media';

const spacexVariants = spacex.mediaDetails[0]?.video_info.variants ?? [];

describe('variantDimensions', () => {
  it('reads both URL layouts', () => {
    expect(variantDimensions('https://video.twimg.com/ext_tw_video/1/pu/vid/avc1/1280x720/a.mp4?tag=12')).toEqual({
      width: 1280,
      height: 720,
    });
    expect(variantDimensions('https://video.twimg.com/ext_tw_video/1/pu/vid/720x1280/a.mp4')).toEqual({ width: 720, height: 1280 });
    expect(variantDimensions('https://video.twimg.com/tweet_video/abc.mp4')).toBeUndefined();
  });
});

describe('buildVariants', () => {
  it('keeps MP4s only, best first, with p-labels and size estimates', () => {
    const variants = buildVariants(spacexVariants, 114_322);
    expect(variants.map((v) => v.label)).toEqual(['1080p', '720p', '360p', '270p']);
    expect(variants.every((v) => v.url.includes('.mp4'))).toBe(true);
    expect(variants[0]).toMatchObject({ width: 1920, height: 1080, shortSide: 1080, bitrate: 10_368_000 });
    expect(variants[0]?.estimatedBytes).toBe(Math.round((10_368_000 * 114.322) / 8));
  });

  it('labels vertical video by its short side', () => {
    const variants = buildVariants(
      [
        { bitrate: 2_176_000, content_type: 'video/mp4', url: 'https://video.twimg.com/x/vid/720x1280/a.mp4' },
        { bitrate: 632_000, content_type: 'video/mp4', url: 'https://video.twimg.com/x/vid/320x568/b.mp4' },
      ],
      1000,
    );
    expect(variants.map((v) => v.label)).toEqual(['720p', '320p']);
  });

  it('dedupes equal resolutions, keeping the higher bitrate', () => {
    const variants = buildVariants([
      { bitrate: 2_176_000, content_type: 'video/mp4', url: 'https://video.twimg.com/x/vid/1280x720/low.mp4' },
      { bitrate: 5_000_000, content_type: 'video/mp4', url: 'https://video.twimg.com/x/vid/1280x720/high.mp4' },
    ]);
    expect(variants).toHaveLength(1);
    expect(variants[0]?.url).toContain('high.mp4');
    expect(variants[0]?.estimatedBytes).toBeUndefined();
  });

  it('falls back to rank labels when sizes are unknown', () => {
    const urls = ['a', 'b', 'c'].map((name, i) => ({
      bitrate: (i + 1) * 1000,
      content_type: 'video/mp4',
      url: `https://video.twimg.com/${name}.mp4`,
    }));
    expect(buildVariants(urls).map((v) => v.label)).toEqual(['High', 'Medium', 'Low']);
    expect(buildVariants(urls.slice(0, 1)).map((v) => v.label)).toEqual(['Original']);
  });

  it('ignores HLS, non-https and malformed entries', () => {
    expect(
      buildVariants([
        { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/a.m3u8' },
        { bitrate: 1, content_type: 'video/mp4', url: 'http://video.twimg.com/x/vid/640x360/a.mp4' },
        { bitrate: 1, content_type: 'video/mp4' },
      ]),
    ).toEqual([]);
  });
});

describe('estimateBytes', () => {
  it('needs both bitrate and duration', () => {
    expect(estimateBytes(8000, 1000)).toBe(1000);
    expect(estimateBytes(0, 1000)).toBeUndefined();
    expect(estimateBytes(8000, undefined)).toBeUndefined();
  });
});

describe('image URLs', () => {
  it('sizes pbs.twimg.com images', () => {
    expect(sizedImageUrl('https://pbs.twimg.com/media/GabcXYZ.jpg', 'orig')).toBe(
      'https://pbs.twimg.com/media/GabcXYZ?format=jpg&name=orig',
    );
    expect(sizedImageUrl('https://pbs.twimg.com/media/GabcXYZ?format=png&name=small', 'large')).toBe(
      'https://pbs.twimg.com/media/GabcXYZ?format=png&name=large',
    );
    expect(sizedImageUrl('https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/a.jpg', 'small')).toBe(
      'https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/a?format=jpg&name=small',
    );
    expect(sizedImageUrl('https://example.com/a.jpg', 'small')).toBe('https://example.com/a.jpg');
  });

  it('detects image formats', () => {
    expect(imageFormat('https://pbs.twimg.com/media/a.png')).toBe('png');
    expect(imageFormat('https://pbs.twimg.com/media/a?format=webp&name=small')).toBe('webp');
    expect(imageFormat('https://pbs.twimg.com/media/a')).toBe('jpg');
  });

  it('upsizes avatars', () => {
    expect(avatarUrl('https://pbs.twimg.com/profile_images/1/abc_normal.jpg', '200x200')).toBe(
      'https://pbs.twimg.com/profile_images/1/abc_200x200.jpg',
    );
    expect(avatarUrl('https://pbs.twimg.com/profile_images/1/abc_normal', '400x400')).toBe(
      'https://pbs.twimg.com/profile_images/1/abc_400x400',
    );
    expect(avatarUrl(undefined, '200x200')).toBeUndefined();
    expect(avatarUrl('javascript:alert(1)', '200x200')).toBeUndefined();
  });

  it('drops avatars that are not on pbs.twimg.com, so the UI shows its placeholder', () => {
    // What X sends for users without a picture.
    expect(avatarUrl('https://abs.twimg.com/sticky/default_profile_images/default_profile_normal.png', '200x200')).toBeUndefined();
    expect(avatarUrl('http://pbs.twimg.com/profile_images/1/abc_normal.jpg', '400x400')).toBeUndefined();
    expect(avatarUrl('https://video.twimg.com/profile_images/1/abc_normal.jpg', '200x200')).toBeUndefined();
  });
});

describe('isOnHosts', () => {
  it.each([
    ['https://pbs.twimg.com/media/a.jpg', true],
    ['https://video.twimg.com/ext_tw_video/1/pu/vid/1280x720/a.mp4?tag=12', true],
    ['HTTPS://PBS.TWIMG.COM/media/a.jpg', true],
    ['http://pbs.twimg.com/media/a.jpg', false],
    ['//pbs.twimg.com/media/a.jpg', false],
    ['https://pbs.twimg.com', false],
    ['https://abs.twimg.com/sticky/default_profile_images/default_profile_normal.png', false],
    ['https://ton.twimg.com/a.jpg', false],
    ['https://pbs.twimg.com.evil.example/media/a.jpg', false],
    ['https://pbs.twimg.com@evil.example/media/a.jpg', false],
    ['https://evil.example@pbs.twimg.com/media/a.jpg', false],
    ['https://pbs.twimg.com:8443/media/a.jpg', false],
    ['https://pbs.twimg.com\\@evil.example/a.jpg', false],
    ['https://evil.example/https://pbs.twimg.com/a.jpg', false],
    [' https://pbs.twimg.com/media/a.jpg', false],
    ['', false],
  ])('%s → %s', (url, expected) => {
    expect(isOnHosts(url, MEDIA_HOSTS)).toBe(expected);
  });

  it('takes only strings and only the hosts asked for', () => {
    expect(isOnHosts(undefined, MEDIA_HOSTS)).toBe(false);
    expect(isOnHosts(42, MEDIA_HOSTS)).toBe(false);
    expect(isOnHosts('https://video.twimg.com/a.jpg', AVATAR_HOSTS)).toBe(false);
  });
});

describe('parseMediaDetail: hosts', () => {
  const video = (overrides: Partial<RawMediaDetail> = {}): RawMediaDetail => ({
    type: 'video',
    media_url_https: 'https://pbs.twimg.com/ext_tw_video_thumb/77/pu/img/p.jpg',
    video_info: {
      duration_millis: 1000,
      variants: [
        { bitrate: 2_176_000, content_type: 'video/mp4', url: 'https://video.twimg.com/ext_tw_video/77/pu/vid/1280x720/a.mp4' },
        { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/ext_tw_video/77/pu/pl/a.m3u8' },
      ],
    },
    ...overrides,
  });

  it('keeps a video whose thumbnail is elsewhere, without the thumbnail', () => {
    const result = parseMediaDetail(video({ media_url_https: 'https://ton.twimg.com/1/thumb.jpg' }), '1', 1);
    if (!('media' in result) || result.media.type !== 'video') throw new Error('expected a video');
    expect(result.media.thumbnail).toEqual({ small: '', medium: '', large: '' });
    expect(result.media.variants.map((variant) => variant.label)).toEqual(['720p']);
  });

  it('skips a video with no MP4 on X’s media servers, saying where it was', () => {
    const elsewhere = video({
      video_info: { variants: [{ bitrate: 1, content_type: 'video/mp4', url: 'https://media.evil.example/vid/1280x720/a.mp4' }] },
    });
    expect(parseMediaDetail(elsewhere, '1', 1)).toEqual({ skipped: 'foreign_host', origin: 'https://media.evil.example' });
  });

  it('drops MP4 and HLS variants that are elsewhere and keeps the rest', () => {
    const mixed = video({
      video_info: {
        variants: [
          { bitrate: 9_000_000, content_type: 'video/mp4', url: 'https://cdn.evil.example/vid/1920x1080/a.mp4' },
          { bitrate: 2_176_000, content_type: 'video/mp4', url: 'https://video.twimg.com/ext_tw_video/77/pu/vid/1280x720/a.mp4' },
          { content_type: 'application/x-mpegURL', url: 'https://cdn.evil.example/pl/a.m3u8' },
        ],
      },
    });
    const result = parseMediaDetail(mixed, '1', 1);
    if (!('media' in result) || result.media.type !== 'video') throw new Error('expected a video');
    expect(result.media.variants.map((variant) => variant.url)).toEqual(['https://video.twimg.com/ext_tw_video/77/pu/vid/1280x720/a.mp4']);
    expect(result.media.hlsUrl).toBeUndefined();
  });

  it('skips a photo or a GIF that is elsewhere', () => {
    expect(parseMediaDetail({ type: 'photo', media_url_https: 'https://abs.twimg.com/a.jpg' }, '1', 1)).toEqual({
      skipped: 'foreign_host',
      origin: 'https://abs.twimg.com',
    });
    const gif = {
      type: 'animated_gif',
      video_info: { variants: [{ bitrate: 0, content_type: 'video/mp4', url: 'http://video.twimg.com/tweet_video/a.mp4' }] },
    };
    expect(parseMediaDetail(gif, '1', 1)).toEqual({ skipped: 'foreign_host', origin: 'http://video.twimg.com' });
  });

  it('still tells stream-only video apart, wherever the stream is', () => {
    const stream = video({
      video_info: { variants: [{ content_type: 'application/x-mpegURL', url: 'https://prod-video.example/a.m3u8' }] },
    });
    expect(parseMediaDetail(stream, '1', 1)).toEqual({ skipped: 'stream_only' });
    expect(parseMediaDetail({ type: 'photo' }, '1', 1)).toEqual({ skipped: 'no_url' });
  });

  it('ignores variant entries that are not objects', () => {
    const junk = video({ video_info: { variants: [null, 42, 'a.mp4', ...(video().video_info?.variants ?? [])] as never } });
    const result = parseMediaDetail(junk, '1', 1);
    expect('media' in result && result.media.type === 'video' && result.media.variants.length).toBe(1);
    expect(parseMediaDetail(video({ video_info: { variants: { url: 'x' } as never } }), '1', 1)).toEqual({ skipped: 'no_url' });
  });
});

describe('media ids', () => {
  it('derives ids from CDN paths', () => {
    expect(mediaIdOf({ media_url_https: 'https://pbs.twimg.com/ext_tw_video_thumb/1732820284301058052/pu/img/a.jpg' }, 'f')).toBe(
      '1732820284301058052',
    );
    expect(mediaIdOf({ media_url_https: 'https://pbs.twimg.com/amplify_video_thumb/1578400766095654915/img/a.jpg' }, 'f')).toBe(
      '1578400766095654915',
    );
    expect(mediaIdOf({ media_url_https: 'https://pbs.twimg.com/tweet_video_thumb/GdemoGif.jpg' }, 'f')).toBe('GdemoGif');
    expect(mediaIdOf({ media_url_https: 'https://pbs.twimg.com/media/GdemoPhoto1xYz.jpg' }, 'f')).toBe('GdemoPhoto1xYz');
    expect(mediaIdOf({ id_str: '99' }, 'f')).toBe('99');
    expect(mediaIdOf({}, 'fallback')).toBe('fallback');
  });
});

describe('parseMediaDetail', () => {
  it('marks stream-only videos', () => {
    const result = parseMediaDetail(
      { type: 'video', video_info: { variants: [{ content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/a.m3u8' }] } },
      '1',
      1,
    );
    expect(result).toEqual({ skipped: 'stream_only' });
  });

  it('skips unknown types', () => {
    expect(parseMediaDetail({ type: 'model3d' }, '1', 1)).toEqual({ skipped: 'unknown_type' });
  });
});
