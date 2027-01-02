/**
 * Helpers for the Save end-to-end specs. The web preview always runs the mock engine (docs/DESIGN.md 11.14), so
 * `https://x.com/demo/status/<id>` resolves to the scenarios of src/engine/mock.ts (8.12, 16.2).
 *
 * - Controls are found by role and accessible name, as 12.1 defines them.
 * - On web, `announce()` writes to the `<LiveAnnouncer />` live region (12.2). `recordAnnouncements()` keeps every
 *   text a live region shows, in order, so a spec can check what a screen reader would have heard even after the
 *   region clears (7000 ms) or moves on to the next message (700 ms apart).
 * - Waits are cut short with `page.clock`: `pastePost()`, `passTime()` and `passTimeUntil()` need
 *   `page.clock.install()` before the first `page.goto()`. Time then also goes on by itself.
 */
import { expect, type Locator, type Page, type TestInfo, test as untouched } from '@playwright/test';

/**
 * The app of someone who has seen the tour (7.10): what the storage holds then (src/features/tour/store.ts). Every spec
 * but tour.spec.ts starts there.
 */
export const test = untouched.extend({
  page: async ({ page }, run) => {
    await page.addInitScript(() => localStorage.setItem('xvideo.tour', 'seen'));
    await run(page);
  },
});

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
const REPEAT_MARK = /\u200b/g;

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

/** Everything the live regions have said so far, oldest first. A no-break space sounds like any other. */
export async function announcements(page: Page): Promise<string[]> {
  const log = await page.evaluate(() => (window as Window & { __announcements?: string[] }).__announcements ?? []);
  return log.map((text) => text.replace(REPEAT_MARK, '').replaceAll('\u00a0', ' '));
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

/** Pastes the link of demo post `id` and skips the time the mock takes to find it: 0.9 s, 4 s for m5003 (8.12). */
export async function pastePost(page: Page, id: number): Promise<void> {
  await pasteLink(page, demoLink(id));
  await page.clock.fastForward(id === 5003 ? 4000 : 1000);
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

/**
 * A row of the downloads list (7.1), by what it says: "Video from SpaceX, 32 percent", then "Video from SpaceX, Saved,
 * 148 megabytes". Several rows come newest first, as the list shows them.
 */
export function rowOf(page: Page, label: string | RegExp): Locator {
  return page.getByLabel(label);
}

/** A row's button (Cancel, Retry, Share): it sits beside the row's text, in the same card. */
export function rowButtonOf(row: Locator, name: string | RegExp): Locator {
  return row.locator('..').getByRole('button', { name });
}

/** The route of a shared link or text (11.9). */
export function sharedRoute(text: string): string {
  return `/?shared=${encodeURIComponent(text)}&at=1&via=share`;
}

/** A link shared from another app while this one runs, as the share sheet hands it over: a new route, no new page. */
export async function shareWhileOpen(page: Page, link: string): Promise<void> {
  await page.evaluate((route) => {
    window.history.pushState(null, '', route);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, sharedRoute(link));
}

/**
 * How far `passTime()` jumps at once. A jump fires each timer that is due once, and a download sets its next one only
 * then, so this is the pace of the mock's slow downloads (src/core/downloader.web.ts): 26 s of download take about 3 s.
 * (`clock.runFor()` fires every timer and animation frame on the way, which takes about 20 s.)
 */
const STEP_MS = 220;

/** Lets `ms` pass for the page in a fraction of the time, with everything it shows and says on the way. */
export async function passTime(page: Page, ms: number): Promise<void> {
  for (let passed = 0; passed < ms; passed += STEP_MS) await page.clock.fastForward(STEP_MS);
}

/** Lets time pass like `passTime()` until `target` shows, a minute at most. */
export async function passTimeUntil(page: Page, target: Locator): Promise<void> {
  for (let passed = 0; passed < 60_000 && !(await target.isVisible()); passed += STEP_MS) await page.clock.fastForward(STEP_MS);
  await expect(target).toBeVisible();
}
