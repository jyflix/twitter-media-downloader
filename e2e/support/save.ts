/**
 * Helpers for the Save end-to-end specs. The web preview always runs the mock engine (docs/DESIGN.md 11.14), so
 * `https://x.com/demo/status/<id>` resolves to the scenarios of src/engine/mock.ts (8.12, 16.2).
 *
 * - Controls are found by role and accessible name, as 12.1 defines them.
 * - On web, `announce()` writes to the `<LiveAnnouncer />` live region (12.2). `recordAnnouncements()` keeps every
 *   text a live region shows, in order, so a spec can check what a screen reader would have heard even after the
 *   region clears (7000 ms) or moves on to the next message (700 ms apart).
 */
import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';

/** Which platform's copy and Dock rows the page shows (`platformSide()`, 11.14). */
export type Side = 'ios' | 'android';

/** The phone-* projects run an iPhone user agent, so the web preview shows the iOS side; the android* projects don't. */
export function sideOf(testInfo: TestInfo): Side {
  return testInfo.project.name.startsWith('phone') ? 'ios' : 'android';
}

/** "Photos" is the iOS app; Android says "Gallery" (10.3). */
export function photosApp(side: Side): 'Photos' | 'Gallery' {
  return side === 'ios' ? 'Photos' : 'Gallery';
}

/** A post link the mock engine answers with scenario `id` (8.12, 16.2). */
export function demoLink(id: number): string {
  return `https://x.com/demo/status/${id}`;
}

/** Spoken text drops the U+200B the live queue appends to repeat a message (12.2). */
const REPEAT_MARK = /​/g;

/** Records the text of every live region from the first paint on. Call it before the first `page.goto()`. */
export async function recordAnnouncements(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const log: string[] = [];
    Object.assign(window, { __announcements: log });
    const watched = new WeakSet<Element>();
    const watch = () => {
      for (const region of document.querySelectorAll('[aria-live]')) {
        if (watched.has(region)) continue;
        watched.add(region);
        new MutationObserver(() => {
          const text = region.textContent ?? '';
          if (text.length > 0) log.push(text);
        }).observe(region, { subtree: true, childList: true, characterData: true });
      }
    };
    new MutationObserver(watch).observe(document, { subtree: true, childList: true });
  });
}

/** Everything the live regions have said so far, oldest first. */
export async function announcements(page: Page): Promise<string[]> {
  const log = await page.evaluate(() => (window as Window & { __announcements?: string[] }).__announcements ?? []);
  return log.map((text) => text.replace(REPEAT_MARK, ''));
}

/** Waits until a live region has said `message` (12.2). */
export async function expectAnnounced(page: Page, message: string | RegExp): Promise<void> {
  const said = (text: string) => (typeof message === 'string' ? text === message : message.test(text));
  await expect.poll(async () => (await announcements(page)).some(said), { message: `announced ${String(message)}` }).toBe(true);
}

/** The SaveDock (6.1): a toolbar labeled "Save controls" (12.1). */
export function dockOf(page: Page): Locator {
  return page.getByRole('toolbar', { name: 'Save controls' });
}

/** The SmartInput (6.2). */
export function inputOf(page: Page): Locator {
  return dockOf(page).getByRole('textbox', { name: 'X post link' });
}

/**
 * Pastes `text` into the SmartInput: one change that adds 8 or more characters counts as a paste, and a pasted post
 * resolves by itself (6.2). The field is emptied first, so replacing one link with another still reads as a paste.
 */
export async function pasteLink(page: Page, text: string): Promise<void> {
  const input = inputOf(page);
  await input.fill('');
  await input.fill(text);
}

/**
 * The Charge (6.15): a progressbar labeled "Downloading video" (12.1). React Native Web draws the primary slot as a
 * `<button>` and keeps that role through the Charge, so the slot never remounts (src/features/save/components/
 * save-dock.tsx); either role passes.
 */
export function chargeOf(page: Page, label: string | RegExp): Locator {
  const dock = dockOf(page);
  return dock.getByRole('progressbar', { name: label }).or(dock.getByRole('button', { name: label }));
}

/** The done notice (6.3 `success`): "Saved to Photos · 24 MB". The mock downloader picks the size, so only its form is known. */
export function savedNoticeOf(page: Page, side: Side): Locator {
  return dockOf(page).getByRole('button', { name: new RegExp(`^Saved to ${photosApp(side)} · [\\d.]+ (KB|MB|GB)$`) });
}
