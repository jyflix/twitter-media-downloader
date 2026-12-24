import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let payloads: { value?: string; shareType?: string; mimeType?: string }[] = [];
const shareAsync = vi.fn();
const share = vi.fn();
let platform = 'ios';

const clearSharedPayloads = vi.fn(() => {
  payloads = [];
});

vi.mock('expo-file-system/legacy', () => ({ getContentUriAsync: async (uri: string) => `content://provider/${uri.split('/').pop()}` }));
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

const fileExists = vi.fn(() => true);
vi.mock('../files', () => ({ fileExists }));
const writeClipboard = vi.fn(async () => true);
vi.mock('../clipboard', () => ({ writeClipboard: (...args: unknown[]) => writeClipboard(...(args as [])) }));
const nativeShare = vi.fn(async () => undefined);

const native = await import('../share');
const web = await import('../share.web');
const { forgetShared, isIncomingShareUrl, routeForSystemPath, sharedTextFrom, shareFile, shareFileWithText, shareLink, shareText } = native;

describe('sharing a file with its post’s text', () => {
  beforeEach(() => {
    share.mockClear();
    shareAsync.mockClear();
    writeClipboard.mockClear();
    nativeShare.mockClear();
    (globalThis as { expo?: unknown }).expo = undefined;
  });

  it('shares the file and the text together on iOS', async () => {
    platform = 'ios';
    await expect(shareFileWithText('file:///docs/nasa_1.mp4', 'video', 'Liftoff!')).resolves.toBe('together');
    expect(share).toHaveBeenCalledWith({ url: 'file:///docs/nasa_1.mp4', message: 'Liftoff!' });
  });

  it("doesn't share the text alone on iOS when the file is gone", async () => {
    platform = 'ios';
    fileExists.mockReturnValueOnce(false);
    await expect(shareFileWithText('file:///docs/nasa_1.mp4', 'video', 'Liftoff!')).rejects.toThrow('gone');
    expect(share).not.toHaveBeenCalled();
  });

  it('hands Android’s module a content URI, the type and the text', async () => {
    platform = 'android';
    (globalThis as { expo?: unknown }).expo = { modules: { ShareWithText: { shareFile: nativeShare } } };
    await expect(shareFileWithText('file:///docs/nasa_1.mp4', 'video', 'Liftoff!')).resolves.toBe('together');
    expect(nativeShare).toHaveBeenCalledWith('content://provider/nasa_1.mp4', 'video/mp4', 'Liftoff!', 'Share video');
    expect(shareAsync).not.toHaveBeenCalled();
  });

  it('copies the text and shares the file alone where the module is missing', async () => {
    platform = 'android';
    await expect(shareFileWithText('file:///docs/nasa_1.jpg', 'photo', 'Liftoff!')).resolves.toBe('textCopied');
    expect(writeClipboard).toHaveBeenCalledWith('Liftoff!');
    expect(shareAsync).toHaveBeenCalledWith('file:///docs/nasa_1.jpg', { mimeType: 'image/jpeg', dialogTitle: 'Share photo' });
  });

  it('shares text alone', async () => {
    await shareText('Liftoff!');
    expect(share).toHaveBeenCalledWith({ message: 'Liftoff!' });
  });
});

describe('the web preview', () => {
  const browserShare = vi.fn(async () => undefined);
  const writeText = vi.fn(async () => undefined);

  beforeEach(() => {
    browserShare.mockClear();
    writeText.mockClear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('has every function the phone has, so no button calls one that is missing', () => {
    expect(Object.keys(web).sort()).toEqual(Object.keys(native).sort());
  });

  it("shares a post's text and a link with the browser's share sheet", async () => {
    vi.stubGlobal('navigator', { share: browserShare, clipboard: { writeText } });
    await web.shareText('Liftoff!');
    expect(browserShare).toHaveBeenLastCalledWith({ text: 'Liftoff!' });
    await web.shareLink('https://x.com/a/status/1');
    expect(browserShare).toHaveBeenLastCalledWith({ url: 'https://x.com/a/status/1' });
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies them where the browser has no share sheet', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await web.shareText('Liftoff!');
    expect(writeText).toHaveBeenLastCalledWith('Liftoff!');
    await web.shareLink('https://x.com/a/status/1');
    expect(writeText).toHaveBeenLastCalledWith('https://x.com/a/status/1');
  });

  it('copies the text shared with a file, which only exists on a phone', async () => {
    vi.stubGlobal('navigator', { share: browserShare, clipboard: { writeText } });
    await expect(web.shareFileWithText('mock://downloads/a-1/clip.mp4', 'video', 'Liftoff!')).resolves.toBe('textCopied');
    expect(writeText).toHaveBeenCalledWith('Liftoff!');
    expect(browserShare).not.toHaveBeenCalled();
  });
});

/** Characters RFC 3986 allows in a query, which URLComponents leaves unescaped in query items. */
const QUERY_ALLOWED = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~!$&'()*+,;=:@/?";

/** Percent-encodes a query item value the way the iOS share extension's URLComponents does. */
function encodeLikeUrlComponents(value: string, alsoEscaped: string): string {
  let encoded = '';
  for (const char of value) {
    if (QUERY_ALLOWED.includes(char) && !alsoEscaped.includes(char)) encoded += char;
    else for (const byte of new TextEncoder().encode(char)) encoded += `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return encoded;
}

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
    expect(isIncomingShareUrl('/transfers/expo-sharing')).toBe(false);
  });

  it('prefers the text carried in the URL (sideloaded iOS builds)', () => {
    payloads = [{ value: 'https://x.com/other/status/1', shareType: 'url' }];
    const link = 'https://x.com/SpaceX/status/1866123456789012352?s=46&t=abc';
    expect(sharedTextFrom(`xvideo://expo-sharing?text=${encodeURIComponent(link)}`)).toBe(link);
  });

  it('decodes plus signs and survives malformed escapes', () => {
    expect(sharedTextFrom('xvideo://expo-sharing?text=look+at+this')).toBe('look at this');
    expect(sharedTextFrom('xvideo://expo-sharing?text=100%')).toBe('100%');
    // Only the malformed escapes stay as they are; the rest is still decoded.
    expect(sharedTextFrom('xvideo://expo-sharing?text=100%25%20off%zz+today%')).toBe('100% off%zz today%');
    expect(sharedTextFrom('xvideo://expo-sharing?text=%E2%82+%F0%9F%9A%80')).toBe('%E2%82 🚀');
  });

  it("keeps a shared link's own query, which iOS leaves unescaped", () => {
    expect(sharedTextFrom('xvideo://expo-sharing?text=https://x.com/a/status/1?s=46')).toBe('https://x.com/a/status/1?s=46');
    expect(sharedTextFrom('xvideo://expo-sharing?text=https://x.com/a/status/1?s=46&t=abc')).toBe('https://x.com/a/status/1?s=46&t=abc');
    expect(sharedTextFrom('xvideo://expo-sharing?text=Is%20this%20real?%20https://x.com/a/status/1')).toBe(
      'Is this real? https://x.com/a/status/1',
    );
    expect(sharedTextFrom('xvideo://expo-sharing?text=a=b&c=d')).toBe('a=b&c=d');
  });

  it('reads back exactly what the iOS share extension put in the link', () => {
    const texts = [
      'https://x.com/SpaceX/status/1866123456789012352?s=46',
      'https://x.com/SpaceX/status/1866123456789012352?s=46&t=AbC-dEf_123',
      'Is this real? https://x.com/SpaceX/status/1866123456789012352',
      'Who else saw this? https://x.com/a/status/1866123456789012352?s=46&t=x',
      'a=b? 100% #wow https://x.com/a/status/1866123456789012352/video/1',
      'Ünïcödé — 🚀 https://x.com/a/status/1866123456789012352',
    ];
    for (const escaped of ['', '&=', '&=+']) {
      for (const text of texts) {
        expect(sharedTextFrom(`xvideo://expo-sharing?text=${encodeLikeUrlComponents(text, escaped)}`)).toBe(text);
      }
    }
  });

  it('finds the text item after other items, but only under its exact name', () => {
    expect(sharedTextFrom('xvideo://expo-sharing?from=ext&text=hello&world')).toBe('hello&world');
    payloads = [{ value: 'from the app group', shareType: 'text' }];
    expect(sharedTextFrom('xvideo://expo-sharing?context=abc&subtext=def')).toBe('from the app group');
    expect(sharedTextFrom('xvideo://expo-sharing?text')).toBe('from the app group');
  });

  it('ignores a fragment and falls back to the payloads when the text is empty', () => {
    expect(sharedTextFrom('xvideo://expo-sharing?text=hello#ignored')).toBe('hello');
    payloads = [{ value: 'https://x.com/a/status/123', shareType: 'url' }];
    expect(sharedTextFrom('xvideo://expo-sharing?text=')).toBe('https://x.com/a/status/123');
    expect(sharedTextFrom('xvideo://expo-sharing?text=#frag')).toBe('https://x.com/a/status/123');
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
    expect(routeForSystemPath('/transfers', at)).toBe('/transfers');
    expect(routeForSystemPath('xvideo://quality', at)).toBe('xvideo://quality');
    expect(clearSharedPayloads).not.toHaveBeenCalled();
  });

  it('routes text the share extension encoded with URLComponents', () => {
    const link = 'https://x.com/SpaceX/status/1866123456789012352';
    // Every encoding iOS may use: `&` and `=` left as they are, escaped, or `+` escaped too.
    for (const escaped of ['', '&=', '&=+']) {
      const url = `xvideo://expo-sharing?text=${encodeLikeUrlComponents(`Is this real? ${link}?s=46&t=AbC-dEf`, escaped)}`;
      payloads = [{ value: 'stale', shareType: 'text' }];
      const shared = new URLSearchParams(routeForSystemPath(url, at).split('?')[1]).get('shared') ?? '';
      expect(shared.startsWith(link)).toBe(true);
    }
  });

  it('opens the Save screen with just the link from the shared text', () => {
    const text = 'Wow look at this https://x.com/SpaceX/status/1866123456789012352?s=46 incredible';
    const href = routeForSystemPath(`xvideo://expo-sharing?text=${encodeURIComponent(text)}`, at);
    expect(href).toBe(`/?shared=${encodeURIComponent('https://x.com/SpaceX/status/1866123456789012352?s=46')}&at=${at}&via=share`);
  });

  it('marks every share with via=share (DESIGN.md 11.9)', () => {
    for (const value of ['https://x.com/a/status/1866123456789012352', 'https://t.co/AbCdEf123', 'hello world']) {
      payloads = [{ value, shareType: 'text' }];
      const query = new URLSearchParams(routeForSystemPath('xvideo://expo-sharing', at).split('?')[1]);
      expect(query.get('via')).toBe('share');
      expect(query.get('shared')).toBe(value);
    }
  });

  it('passes deep links to the Save screen through unchanged, without via', () => {
    for (const link of [
      'xvideo:///?shared=hello%20world&at=1',
      'xvideo:///?shared=https%3A%2F%2Fyoutu.be%2Fabc&at=1',
      `xvideo:///?shared=${encodeURIComponent('https://x.com/a/status/1866123456789012352')}&at=1`,
      '/?shared=https%3A%2F%2Fx.com%2Fa%2Fstatus%2F1866123456789012352',
    ]) {
      expect(routeForSystemPath(link, at)).toBe(link);
    }
    platform = 'android';
    expect(routeForSystemPath('xvideo:///?shared=hello%20world&at=1', at)).toBe('xvideo:///?shared=hello%20world&at=1');
    expect(clearSharedPayloads).not.toHaveBeenCalled();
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

  it('opens a share again until the Save screen has it, and never after that', () => {
    platform = 'android';
    const link = 'https://x.com/SpaceX/status/1866123456789012352';
    payloads = [{ value: link, shareType: 'text', mimeType: 'text/plain' }];
    const href = `/?shared=${encodeURIComponent(link)}&at=${at}&via=share`;
    // It arrives while Android makes the screens anew: this route reaches no one, and the app starts with an old URL.
    expect(routeForSystemPath('xvideo://expo-sharing', at)).toBe(href);
    expect(routeForSystemPath('xvideo:///', at)).toBe(href);
    expect(routeForSystemPath('xvideo://expo-sharing', at)).toBe(href);
    // The Save screen has it.
    forgetShared();
    expect(routeForSystemPath('xvideo:///', at)).toBe('xvideo:///');
    expect(routeForSystemPath('xvideo://expo-sharing', at)).toBe('/');
  });

  it('opens a share Android handed over while the app was still starting', () => {
    // A restored task starts with its plain launch URL; the share that arrived meanwhile waits in expo-sharing.
    platform = 'android';
    const link = 'https://x.com/SpaceX/status/1866123456789012352?s=46';
    payloads = [{ value: `Look ${link}`, shareType: 'text', mimeType: 'text/plain' }];
    expect(routeForSystemPath('xvideo:///', at)).toBe(`/?shared=${encodeURIComponent(link)}&at=${at}&via=share`);
  });

  it('only looks for a waiting share on Android, and only takes text', () => {
    platform = 'android';
    expect(routeForSystemPath('xvideo:///', at)).toBe('xvideo:///');
    // A non-share URL's own `text` isn't a share.
    const withText = '/?text=https://x.com/a/status/1866123456789012352';
    expect(routeForSystemPath(withText, at)).toBe(withText);
    payloads = [
      { value: '   ', shareType: 'text' },
      { value: 'file:///tmp/image.jpg', shareType: 'image' },
    ];
    expect(routeForSystemPath('/transfers', at)).toBe('/transfers');
    platform = 'ios';
    payloads = [{ value: 'https://x.com/a/status/1866123456789012352', shareType: 'url' }];
    expect(routeForSystemPath('xvideo:///', at)).toBe('xvideo:///');
    expect(clearSharedPayloads).not.toHaveBeenCalled();
  });

  it('forgetting a share never fails', () => {
    clearSharedPayloads.mockImplementationOnce(() => {
      throw new Error('unavailable');
    });
    expect(forgetShared).not.toThrow();
    expect(clearSharedPayloads).toHaveBeenCalledTimes(1);
  });
});

describe('outgoing shares', () => {
  it('lets iOS infer the file type from the extension', async () => {
    await shareFile('file:///cache/transfers/clip.mp4', 'video');
    expect(shareAsync).toHaveBeenCalledWith('file:///cache/transfers/clip.mp4', {});
  });

  it('passes the MIME type and the share-sheet title on Android', async () => {
    platform = 'android';
    await shareFile('file:///cache/transfers/photo.png', 'photo');
    expect(shareAsync).toHaveBeenCalledWith('file:///cache/transfers/photo.png', { mimeType: 'image/png', dialogTitle: 'Share photo' });
    await shareFile('file:///cache/transfers/clip', 'gif');
    expect(shareAsync).toHaveBeenLastCalledWith('file:///cache/transfers/clip', { mimeType: 'video/mp4', dialogTitle: 'Share GIF' });
    await shareFile('file:///cache/transfers/clip.mp4', 'video');
    expect(shareAsync).toHaveBeenLastCalledWith('file:///cache/transfers/clip.mp4', { mimeType: 'video/mp4', dialogTitle: 'Share video' });
  });

  it('shares links as URLs on iOS and as text on Android', async () => {
    await shareLink('https://x.com/a/status/1');
    expect(share).toHaveBeenLastCalledWith({ url: 'https://x.com/a/status/1' });
    platform = 'android';
    await shareLink('https://x.com/a/status/1');
    expect(share).toHaveBeenLastCalledWith({ message: 'https://x.com/a/status/1' });
  });
});
