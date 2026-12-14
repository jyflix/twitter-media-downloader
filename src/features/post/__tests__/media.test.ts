import { describe, expect, it } from 'vitest';

import { AVATAR_HOSTS, MEDIA_HOSTS } from '@/engine/media';
import { mockPost } from '@/engine/mock';
import type { Media } from '@/engine/types';

import { avatarImage, canToggle, heroImages, imageUri, isSelectable, selectablePositions, thumbImage, tileImages } from '../media';

const SMALL = 'https://pbs.twimg.com/media/a?format=jpg&name=small';
const MEDIUM = 'https://pbs.twimg.com/media/a?format=jpg&name=medium';
const LARGE = 'https://pbs.twimg.com/media/a?format=jpg&name=large';
const LOCAL = ['/demo/media-1.jpg', '/demo/avatar-2.png'];

function withThumbnail(thumbnail: Partial<Media['thumbnail']>): Media {
  const media = mockPost('1011').media[0];
  return { ...media, thumbnail: { small: '', medium: '', large: '', ...thumbnail } };
}

describe('selection (6.12)', () => {
  it('selects only what X still serves', () => {
    const post = mockPost('1012');
    expect(post.media.map(isSelectable)).toEqual([true, false]);
    expect(selectablePositions(post)).toEqual([0]);
    expect(selectablePositions(mockPost('1007'))).toEqual([0, 1, 2, 3]);
  });

  it('toggles items only in a selecting card of two or more', () => {
    const four = mockPost('1007');
    expect(canToggle(four, 2, true)).toBe(true);
    expect(canToggle(four, 2, false)).toBe(false);
    expect(canToggle(four, 4, true)).toBe(false);
    expect(canToggle(mockPost('1012'), 1, true)).toBe(false);
    expect(canToggle(mockPost('1001'), 0, true)).toBe(false);
  });
});

describe('image sources (6.9, 9.8)', () => {
  it("loads only https images on X's media servers, or the preview's own", () => {
    expect(imageUri(SMALL, MEDIA_HOSTS)).toBe(SMALL);
    expect(imageUri('https://video.twimg.com/a.jpg', MEDIA_HOSTS)).toBe('https://video.twimg.com/a.jpg');
    expect(imageUri('https://video.twimg.com/a.jpg', AVATAR_HOSTS)).toBeUndefined();
    expect(imageUri('http://pbs.twimg.com/a.jpg', MEDIA_HOSTS)).toBeUndefined();
    expect(imageUri('https://pbs.twimg.com.evil.example/a.jpg', MEDIA_HOSTS)).toBeUndefined();
    expect(imageUri('https://abs.twimg.com/a.png', MEDIA_HOSTS)).toBeUndefined();
    expect(imageUri('', MEDIA_HOSTS)).toBeUndefined();
    expect(imageUri(undefined, MEDIA_HOSTS)).toBeUndefined();
    expect(imageUri('/demo/media-1.jpg', MEDIA_HOSTS)).toBeUndefined();
    expect(imageUri('/demo/media-1.jpg', MEDIA_HOSTS, LOCAL)).toBe('/demo/media-1.jpg');
    expect(imageUri('/demo/media-9.jpg', MEDIA_HOSTS, LOCAL)).toBeUndefined();
  });

  it('gives the hero the large image (then medium) over the small one', () => {
    expect(heroImages(withThumbnail({ small: SMALL, medium: MEDIUM, large: LARGE }))).toEqual({ source: LARGE, placeholder: SMALL });
    expect(heroImages(withThumbnail({ small: SMALL, medium: MEDIUM }))).toEqual({ source: MEDIUM, placeholder: SMALL });
    expect(heroImages(withThumbnail({ large: LARGE }))).toEqual({ source: LARGE, placeholder: undefined });
  });

  it('shows the small image itself when it is all there is, and nothing when there is none', () => {
    expect(heroImages(withThumbnail({ small: SMALL }))).toEqual({ source: SMALL });
    expect(heroImages(withThumbnail({}))).toEqual({ source: undefined });
    expect(heroImages(withThumbnail({ small: 'https://elsewhere.example/a.jpg', large: 'ftp://pbs.twimg.com/a' }))).toEqual({
      source: undefined,
    });
  });

  it('never passes the same image as source and placeholder', () => {
    const local = withThumbnail({ small: LOCAL[0], medium: LOCAL[0], large: LOCAL[0] });
    expect(heroImages(local, LOCAL)).toEqual({ source: LOCAL[0], placeholder: undefined });
  });

  it('gives tiles the medium image and list rows the smallest', () => {
    expect(tileImages(withThumbnail({ small: SMALL, medium: MEDIUM, large: LARGE }))).toEqual({ source: MEDIUM, placeholder: SMALL });
    expect(tileImages(withThumbnail({ small: SMALL, large: LARGE }))).toEqual({ source: LARGE, placeholder: SMALL });
    expect(thumbImage(withThumbnail({ small: SMALL, medium: MEDIUM }))).toBe(SMALL);
    expect(thumbImage(withThumbnail({ medium: MEDIUM, large: LARGE }))).toBe(MEDIUM);
    expect(thumbImage(withThumbnail({}))).toBeUndefined();
  });

  it('loads avatars from pbs.twimg.com only', () => {
    expect(avatarImage({ avatarUrl: 'https://pbs.twimg.com/profile_images/1/a_200x200.jpg' })).toBe(
      'https://pbs.twimg.com/profile_images/1/a_200x200.jpg',
    );
    expect(avatarImage({ avatarUrl: 'https://video.twimg.com/a.jpg' })).toBeUndefined();
    expect(avatarImage({ avatarUrl: 'https://abs.twimg.com/sticky/default_profile_images/default_profile.png' })).toBeUndefined();
    expect(avatarImage({ avatarUrl: undefined })).toBeUndefined();
    expect(avatarImage({ avatarUrl: '/demo/avatar-2.png' }, LOCAL)).toBe('/demo/avatar-2.png');
  });
});
