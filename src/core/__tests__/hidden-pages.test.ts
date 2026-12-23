import { hasPlatformFeatureAsync } from 'expo-device';
import { Platform } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type OpenedPage, openPage, startDrawingPages, useHiddenPages } from '@/core/hidden-pages';

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('expo-device', () => ({ hasPlatformFeatureAsync: vi.fn(async () => true) }));

const PAGE = { url: 'https://platform.twitter.com/embed/Tweet.html?id=1', script: 'true;' };
const pages = () => useHiddenPages.getState().pages;

/** Asks for a page and waits until it's open. */
async function open(signal = new AbortController().signal): Promise<{ page: OpenedPage; answer: Promise<string> }> {
  const before = pages().length;
  const answer = openPage(PAGE, signal);
  await vi.waitFor(() => expect(pages()).toHaveLength(before + 1), { interval: 1 });
  return { page: pages()[before] as OpenedPage, answer };
}

let stopDrawing: () => void;
beforeEach(() => {
  Platform.OS = 'android';
  vi.mocked(hasPlatformFeatureAsync).mockResolvedValue(true);
  stopDrawing = startDrawingPages();
});
afterEach(() => {
  stopDrawing();
  expect(pages()).toEqual([]);
});

describe('openPage', () => {
  it('opens the page, and closes it once it has answered', async () => {
    const { page, answer } = await open();
    expect(page).toMatchObject(PAGE);
    page.answer('hello');
    expect(pages()).toEqual([]);
    await expect(answer).resolves.toBe('hello');
  });

  it('closes a page that fails, and says why', async () => {
    const { page, answer } = await open();
    page.fail('HTTP 503');
    expect(pages()).toEqual([]);
    await expect(answer).rejects.toThrow('HTTP 503');
  });

  it('closes the page when the lookup is cancelled, and opens none after that', async () => {
    const controller = new AbortController();
    const { answer } = await open(controller.signal);
    controller.abort();
    expect(pages()).toEqual([]);
    await expect(answer).rejects.toMatchObject({ name: 'AbortError' });
    await expect(openPage(PAGE, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(pages()).toEqual([]);
  });

  it('counts only the first thing a page says', async () => {
    const controller = new AbortController();
    const { page, answer } = await open(controller.signal);
    page.answer('first');
    page.answer('second');
    page.fail('too late');
    controller.abort();
    await expect(answer).resolves.toBe('first');
  });

  it('keeps several pages apart', async () => {
    const first = await open();
    const second = await open();
    expect(first.page.key).not.toBe(second.page.key);
    second.page.answer('second');
    expect(pages()).toEqual([first.page]);
    first.page.answer('first');
    await expect(Promise.all([first.answer, second.answer])).resolves.toEqual(['first', 'second']);
  });
});

describe('without anything to draw a page', () => {
  it('fails at once instead of waiting for nothing', async () => {
    stopDrawing();
    await expect(openPage(PAGE, new AbortController().signal)).rejects.toThrow('nothing draws the page');
  });

  it('fails the pages that were open when the drawing stops', async () => {
    const opened = [await open(), await open()];
    stopDrawing();
    expect(pages()).toEqual([]);
    for (const { answer } of opened) await expect(answer).rejects.toThrow('nothing draws the page anymore');
  });

  it('never makes a web view on an Android device without one, which would crash the app', async () => {
    vi.mocked(hasPlatformFeatureAsync).mockResolvedValueOnce(false);
    await expect(openPage(PAGE, new AbortController().signal)).rejects.toThrow('no web view');
    vi.mocked(hasPlatformFeatureAsync).mockRejectedValueOnce(new Error('gone'));
    await expect(openPage(PAGE, new AbortController().signal)).rejects.toThrow('no web view');
    expect(hasPlatformFeatureAsync).toHaveBeenCalledWith('android.software.webview');
  });

  it("doesn't ask on iOS, which always has one and always answers no", async () => {
    Platform.OS = 'ios';
    vi.mocked(hasPlatformFeatureAsync).mockResolvedValue(false);
    const { page, answer } = await open();
    page.answer('hello');
    await expect(answer).resolves.toBe('hello');
  });
});
