import { beforeEach, describe, expect, it, vi } from 'vitest';

const storage = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => storage.get(key) ?? null,
    setItem: async (key: string, value: string) => void storage.set(key, value),
  },
}));

let platform = 'android';
vi.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => undefined }), currentState: 'active' },
  Platform: {
    get OS() {
      return platform;
    },
  },
}));

const clipboard = { text: '', hasUrl: false, pasteButton: true };
vi.mock('expo-clipboard', () => ({
  get isPasteButtonAvailable() {
    return clipboard.pasteButton;
  },
  hasStringAsync: async () => clipboard.text.length > 0,
  getStringAsync: async () => clipboard.text,
  hasUrlAsync: async () => clipboard.hasUrl,
  addClipboardListener: () => ({ remove: () => undefined }),
  removeClipboardListener: () => undefined,
}));
vi.mock('../settings', () => ({ useSettings: () => true }));

const { checkClipboard, linkFromText, rememberLink } = await import('../clipboard');

beforeEach(() => {
  platform = 'android';
  clipboard.text = '';
  clipboard.hasUrl = false;
  clipboard.pasteButton = true;
});

describe('linkFromText', () => {
  it('finds post links and short links inside other text', () => {
    expect(linkFromText('lol look https://x.com/a/status/1234567890123456789?s=20')).toMatchObject({
      kind: 'post',
      id: '1234567890123456789',
    });
    expect(linkFromText('https://t.co/AbCdEf1234')).toMatchObject({ kind: 'short_link' });
  });

  it('ignores everything else', () => {
    expect(linkFromText('https://x.com/SpaceX')).toBeUndefined();
    expect(linkFromText('https://youtube.com/watch?v=abc')).toBeUndefined();
    expect(linkFromText('groceries: milk, eggs')).toBeUndefined();
    expect(linkFromText('')).toBeUndefined();
  });
});

describe('checkClipboard on Android', () => {
  it('offers a copied post link once', async () => {
    clipboard.text = 'https://x.com/a/status/1111111111111111111';
    await expect(checkClipboard()).resolves.toMatchObject({ kind: 'link', input: { kind: 'post', id: '1111111111111111111' } });
    await expect(checkClipboard()).resolves.toBeUndefined();
  });

  it('treats the same post from another URL as already offered', async () => {
    clipboard.text = 'https://twitter.com/a/status/2222222222222222222';
    await expect(checkClipboard()).resolves.toBeDefined();
    clipboard.text = 'https://fxtwitter.com/a/status/2222222222222222222/video/1';
    await expect(checkClipboard()).resolves.toBeUndefined();
  });

  it("doesn't offer links the user already submitted", async () => {
    const input = linkFromText('https://x.com/a/status/3333333333333333333');
    if (!input) throw new Error('expected a link');
    rememberLink(input);
    clipboard.text = 'https://x.com/a/status/3333333333333333333';
    await expect(checkClipboard()).resolves.toBeUndefined();
  });

  it('ignores clipboard text without a post link', async () => {
    clipboard.text = 'see you at 5';
    await expect(checkClipboard()).resolves.toBeUndefined();
  });
});

describe('checkClipboard on iOS', () => {
  it('never reads the clipboard; it only checks for a link', async () => {
    platform = 'ios';
    clipboard.text = 'https://x.com/a/status/4444444444444444444';
    clipboard.hasUrl = true;
    await expect(checkClipboard()).resolves.toMatchObject({ kind: 'paste' });
    clipboard.hasUrl = false;
    await expect(checkClipboard()).resolves.toBeUndefined();
  });

  it('offers nothing where the system paste control is unavailable', async () => {
    platform = 'ios';
    clipboard.hasUrl = true;
    clipboard.pasteButton = false;
    await expect(checkClipboard()).resolves.toBeUndefined();
  });
});
