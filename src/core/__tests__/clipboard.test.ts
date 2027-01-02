import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
  setStringAsync: async (text: string) => {
    clipboard.text = text;
    return true;
  },
}));

const { CHECK_DELAY_MS, checkClipboard, checkDelay, createCheckScheduler, linkFromText, nextPasteboard, rememberLink, writeClipboard } =
  await import('../clipboard');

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

  it('remembers both of two links that come right after each other', async () => {
    const urls = ['https://x.com/a/status/6666666666666666666', 'https://x.com/a/status/7777777777777777777'];
    for (const url of urls) {
      const input = linkFromText(url);
      if (!input) throw new Error('expected a link');
      rememberLink(input);
    }
    for (const url of urls) {
      clipboard.text = url;
      await expect(checkClipboard()).resolves.toBeUndefined();
    }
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

describe('checkClipboard on web', () => {
  it('never checks: the web build has no automatic check (11.4)', async () => {
    platform = 'web';
    clipboard.text = 'https://x.com/a/status/5555555555555555555';
    clipboard.hasUrl = true;
    await expect(checkClipboard()).resolves.toBeUndefined();
  });
});

describe('the iOS change key', () => {
  it('stays the same across checks while nothing changes', async () => {
    platform = 'ios';
    clipboard.hasUrl = true;
    const first = await checkClipboard();
    const again = await checkClipboard();
    expect(first).toMatchObject({ kind: 'paste' });
    // The same object: Save takes a new one as a newly copied link.
    expect(again).toBe(first);
  });

  it('changes when a link appears where the last check found none', async () => {
    platform = 'ios';
    clipboard.hasUrl = true;
    const before = await checkClipboard();
    clipboard.hasUrl = false;
    await expect(checkClipboard()).resolves.toBeUndefined();
    clipboard.hasUrl = true;
    const after = await checkClipboard();
    expect(after).toMatchObject({ kind: 'paste' });
    expect(after).not.toBe(before);
  });

  it("doesn't offer what the app copied itself", async () => {
    platform = 'ios';
    clipboard.hasUrl = false;
    await checkClipboard();
    await writeClipboard('https://x.com/a/status/6666666666666666666');
    clipboard.hasUrl = true;
    await expect(checkClipboard()).resolves.toBeUndefined();
  });
});

describe('nextPasteboard', () => {
  const board = { key: 3, hadUrl: true };

  it('keeps the key while the same link stays', () => {
    expect(nextPasteboard(board, { type: 'checked', hasUrl: true })).toEqual({ key: 3, hadUrl: true });
  });

  it('takes a link after a change event as newly copied', () => {
    const changed = nextPasteboard(board, { type: 'changed' });
    expect(changed.key).toBe(3);
    expect(nextPasteboard(changed, { type: 'checked', hasUrl: true })).toEqual({ key: 4, hadUrl: true });
  });

  it('takes a link where the last check found none as newly copied', () => {
    const empty = nextPasteboard(board, { type: 'checked', hasUrl: false });
    expect(nextPasteboard(empty, { type: 'checked', hasUrl: true }).key).toBe(4);
  });

  it("doesn't take its own write as a new copy", () => {
    const own = nextPasteboard({ key: 3, hadUrl: false }, { type: 'ownWrite' });
    expect(nextPasteboard(own, { type: 'checked', hasUrl: true }).key).toBe(3);
  });
});

describe('checkDelay (11.4)', () => {
  const gate = { saveInFront: true, windowFocused: true, active: true };

  it('checks Android on window focus and when Save comes back to the front, never on active', () => {
    expect(checkDelay('android', 'layout', gate)).toBe(CHECK_DELAY_MS);
    expect(checkDelay('android', 'windowFocus', gate)).toBe(CHECK_DELAY_MS);
    expect(checkDelay('android', 'saveFocus', gate)).toBe(CHECK_DELAY_MS);
    expect(checkDelay('android', 'active', gate)).toBeUndefined();
    expect(checkDelay('android', 'changed', gate)).toBeUndefined();
  });

  it('never checks Android while a sheet is in front of Save', () => {
    const away = { ...gate, saveInFront: false };
    for (const trigger of ['layout', 'windowFocus', 'saveFocus'] as const) expect(checkDelay('android', trigger, away)).toBeUndefined();
  });

  it("waits for the window's focus when Save comes back to the front", () => {
    expect(checkDelay('android', 'saveFocus', { ...gate, windowFocused: false })).toBeUndefined();
  });

  it('checks iOS on layout, on active and on change events while active, wherever the user is', () => {
    const away = { saveInFront: false, windowFocused: false, active: true };
    expect(checkDelay('ios', 'layout', away)).toBe(CHECK_DELAY_MS);
    expect(checkDelay('ios', 'active', away)).toBe(CHECK_DELAY_MS);
    expect(checkDelay('ios', 'changed', away)).toBe(0);
    expect(checkDelay('ios', 'changed', { ...away, active: false })).toBeUndefined();
    expect(checkDelay('ios', 'windowFocus', away)).toBeUndefined();
  });

  it('never checks on web', () => {
    for (const trigger of ['layout', 'active', 'windowFocus', 'saveFocus', 'changed'] as const) {
      expect(checkDelay('web', trigger, gate)).toBeUndefined();
    }
  });
});

describe('createCheckScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function deferred() {
    let resolve: () => void = () => undefined;
    const promise = new Promise<void>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }

  it('lets a newer trigger replace a pending one', async () => {
    const check = vi.fn(async () => undefined);
    const scheduler = createCheckScheduler(check, true);
    scheduler.request(300);
    await vi.advanceTimersByTimeAsync(200);
    scheduler.request(300);
    await vi.advanceTimersByTimeAsync(200);
    expect(check).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('absorbs triggers while an Android read is in flight', async () => {
    const read = deferred();
    const check = vi.fn(() => read.promise);
    const scheduler = createCheckScheduler(check, true);
    scheduler.request(0);
    await vi.advanceTimersByTimeAsync(0);
    scheduler.request(0);
    read.resolve();
    await vi.advanceTimersByTimeAsync(500);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('runs once more after an iOS check that a change overlapped', async () => {
    const first = deferred();
    const check = vi
      .fn()
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValue(undefined);
    const scheduler = createCheckScheduler(check, false);
    scheduler.request(0);
    await vi.advanceTimersByTimeAsync(0);
    scheduler.request(0);
    scheduler.request(0);
    first.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('runs nothing after cancel', async () => {
    const check = vi.fn(async () => undefined);
    const scheduler = createCheckScheduler(check, true);
    scheduler.request(300);
    scheduler.cancel();
    scheduler.request(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(check).not.toHaveBeenCalled();
  });
});
