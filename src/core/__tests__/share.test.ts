import { beforeEach, describe, expect, it, vi } from 'vitest';

let payloads: Array<{ value?: string; shareType?: string; mimeType?: string }> = [];
const shareAsync = vi.fn();
const share = vi.fn();
let platform = 'ios';

const clearSharedPayloads = vi.fn(() => {
  payloads = [];
});

vi.mock('expo-sharing', () => ({
  getSharedPayloads: () => payloads,
  clearSharedPayloads: () => clearSharedPayloads(),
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

const { isIncomingShareUrl, routeForSystemPath, sharedTextFrom, shareFile, shareLink, takeSharedText } = await import('../share');

beforeEach(() => {
  payloads = [];
  platform = 'ios';
  shareAsync.mockReset();
  share.mockReset();
  clearSharedPayloads.mockClear();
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

  it('recognizes the share URL without a scheme or with extra slashes', () => {
    expect(isIncomingShareUrl('/expo-sharing?text=hi')).toBe(true);
    expect(isIncomingShareUrl('expo-sharing')).toBe(true);
    expect(isIncomingShareUrl('xvideo:///expo-sharing')).toBe(true);
    expect(isIncomingShareUrl('/expo-sharing-other')).toBe(false);
    expect(isIncomingShareUrl('/library/expo-sharing')).toBe(false);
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

describe('routing shares', () => {
  const at = 1765600000000;

  it('passes other URLs through to the router', () => {
    expect(routeForSystemPath('/library', at)).toBe('/library');
    expect(routeForSystemPath('xvideo://settings', at)).toBe('xvideo://settings');
    expect(clearSharedPayloads).not.toHaveBeenCalled();
  });

  it('opens the Save screen with just the link from the shared text', () => {
    const text = 'Wow look at this https://x.com/SpaceX/status/1866123456789012352?s=46 incredible';
    const href = routeForSystemPath(`xvideo://expo-sharing?text=${encodeURIComponent(text)}`, at);
    expect(href).toBe(`/?shared=${encodeURIComponent('https://x.com/SpaceX/status/1866123456789012352?s=46')}&at=${at}`);
  });

  it('keeps a /video/N suffix so the right clip is picked', () => {
    payloads = [{ value: 'https://x.com/a/status/1866123456789012352/video/2', shareType: 'url' }];
    const href = routeForSystemPath('xvideo://expo-sharing', at);
    const shared = new URLSearchParams(href.split('?')[1]).get('shared');
    expect(shared).toBe('https://x.com/a/status/1866123456789012352/video/2');
  });

  it('passes short links on for the Save screen to resolve', () => {
    payloads = [{ value: 'https://t.co/AbCdEf123', shareType: 'url' }];
    const href = routeForSystemPath('xvideo://expo-sharing', at);
    expect(new URLSearchParams(href.split('?')[1]).get('shared')).toBe('https://t.co/AbCdEf123');
  });

  it('passes other text on (shortened) so the Save screen can explain the problem', () => {
    payloads = [{ value: `https://www.youtube.com/watch?v=abc ${'x'.repeat(2000)}`, shareType: 'text' }];
    const href = routeForSystemPath('xvideo://expo-sharing', at);
    const shared = new URLSearchParams(href.split('?')[1]).get('shared') ?? '';
    expect(shared.startsWith('https://www.youtube.com/watch?v=abc')).toBe(true);
    expect(shared.length).toBe(500);
  });

  it('makes each share a new navigation', () => {
    payloads = [{ value: 'https://x.com/a/status/1866123456789012352', shareType: 'url' }];
    const first = routeForSystemPath('xvideo://expo-sharing', at);
    payloads = [{ value: 'https://x.com/a/status/1866123456789012352', shareType: 'url' }];
    expect(routeForSystemPath('xvideo://expo-sharing', at + 1)).not.toBe(first);
  });

  it('opens home when nothing usable was shared', () => {
    expect(routeForSystemPath('xvideo://expo-sharing', at)).toBe('/');
    payloads = [{ value: '   ', shareType: 'text' }];
    expect(routeForSystemPath('xvideo://expo-sharing', at)).toBe('/');
  });

  it('clears the stored payloads once read, even if clearing fails', () => {
    payloads = [{ value: 'https://x.com/a/status/1866123456789012352', shareType: 'url' }];
    expect(takeSharedText('xvideo://expo-sharing')).toBe('https://x.com/a/status/1866123456789012352');
    expect(clearSharedPayloads).toHaveBeenCalledTimes(1);
    expect(payloads).toEqual([]);
    clearSharedPayloads.mockImplementationOnce(() => {
      throw new Error('unavailable');
    });
    payloads = [{ value: 'hello', shareType: 'text' }];
    expect(takeSharedText('xvideo://expo-sharing')).toBe('hello');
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
