import { beforeEach, describe, expect, it, vi } from 'vitest';

let payloads: Array<{ value?: string; shareType?: string; mimeType?: string }> = [];
const shareAsync = vi.fn();
const share = vi.fn();
let platform = 'ios';

vi.mock('expo-sharing', () => ({
  getSharedPayloads: () => payloads,
  shareAsync: (...args: unknown[]) => shareAsync(...args),
}));
vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return platform;
    },
  },
  Share: { share: (...args: unknown[]) => share(...args) },
}));

const { isIncomingShareUrl, sharedTextFrom, shareFile, shareLink } = await import('../share');

beforeEach(() => {
  payloads = [];
  platform = 'ios';
  shareAsync.mockReset();
  share.mockReset();
});

describe('incoming shares', () => {
  it('recognizes the share URL', () => {
    expect(isIncomingShareUrl('xvideo://expo-sharing')).toBe(true);
    expect(isIncomingShareUrl('xvideo://expo-sharing?text=hi')).toBe(true);
    expect(isIncomingShareUrl('xvideo://expo-sharing/')).toBe(true);
    expect(isIncomingShareUrl('xvideo://expo-sharing-other')).toBe(false);
    expect(isIncomingShareUrl('xvideo://post/123')).toBe(false);
    expect(isIncomingShareUrl('/post/123')).toBe(false);
  });

  it('prefers the text carried in the URL (sideloaded iOS builds)', () => {
    payloads = [{ value: 'https://x.com/other/status/1', shareType: 'url' }];
    const link = 'https://x.com/SpaceX/status/1866123456789012352?s=46&t=abc';
    expect(sharedTextFrom(`xvideo://expo-sharing?text=${encodeURIComponent(link)}`)).toBe(link);
  });

  it('decodes plus signs and survives malformed escapes', () => {
    expect(sharedTextFrom('xvideo://expo-sharing?text=look+at+this')).toBe('look at this');
    expect(sharedTextFrom('xvideo://expo-sharing?text=100%')).toBe('100%');
  });

  it('falls back to the shared payloads', () => {
    payloads = [
      { value: 'Check this out', shareType: 'text' },
      { value: 'https://x.com/a/status/123', shareType: 'url' },
      { value: 'file:///tmp/image.jpg', shareType: 'image' },
    ];
    expect(sharedTextFrom('xvideo://expo-sharing')).toBe('Check this out https://x.com/a/status/123');
  });

  it('returns an empty string when nothing was shared', () => {
    expect(sharedTextFrom('xvideo://expo-sharing')).toBe('');
  });
});

describe('outgoing shares', () => {
  it('lets iOS infer the file type from the extension', async () => {
    await shareFile('file:///library/clip.mp4', 'video');
    expect(shareAsync).toHaveBeenCalledWith('file:///library/clip.mp4', {});
  });

  it('passes the MIME type on Android', async () => {
    platform = 'android';
    await shareFile('file:///library/photo.png', 'photo');
    expect(shareAsync).toHaveBeenCalledWith('file:///library/photo.png', { mimeType: 'image/png' });
    await shareFile('file:///library/clip', 'gif');
    expect(shareAsync).toHaveBeenLastCalledWith('file:///library/clip', { mimeType: 'video/mp4' });
  });

  it('shares links as URLs on iOS and as text on Android', async () => {
    await shareLink('https://x.com/a/status/1');
    expect(share).toHaveBeenLastCalledWith({ url: 'https://x.com/a/status/1' });
    platform = 'android';
    await shareLink('https://x.com/a/status/1');
    expect(share).toHaveBeenLastCalledWith({ message: 'https://x.com/a/status/1' });
  });
});
