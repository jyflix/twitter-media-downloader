/**
 * The History (docs/DESIGN.md 7.1) on the web preview: what was saved is still there after a restart (a reload, on the
 * web), and it opens its post again, leaves for good when the user wants that, and stays out of the way of new downloads.
 * The swipe, and Share from the gallery, exist only on a phone. scripts/check-android.mjs tries that Share.
 */
import { expect, type Locator, type Page } from '@playwright/test';

import {
  announcements,
  dockOf,
  expectAnnounced,
  inputOf,
  passTime,
  passTimeUntil,
  pastePost,
  recordAnnouncements,
  rowButtonOf,
  rowOf,
  test,
} from './support/save';

const DAY = 86_400_000;
const SAVED_GIF = /^GIF from Dev Mood, Saved, /;

const heading = (page: Page, name: string): Locator => page.getByRole('heading', { name, exact: true });
/** The brand mark of the empty home screen: the glow around it is the only thing there with a name. */
const brandMark = (page: Page): Locator => page.locator('[id^=hero-glow]');
const button = (page: Page, name: string | RegExp): Locator => page.getByRole('button', { name, exact: true });
/** A row of the History is a button; on the downloads list it isn't. */
const entries = (page: Page): Locator => page.getByRole('button', { name: /^(Video|GIF|Photo)\b.* from / });

interface Entry {
  readonly id: string;
  readonly name: string;
  readonly daysAgo: number;
  readonly fields?: Record<string, unknown>;
}

/** Puts entries into the storage before the app first starts, as earlier saves would have. */
async function remember(page: Page, list: readonly Entry[]): Promise<void> {
  await page.addInitScript(
    ([items, day]) => {
      if (sessionStorage.getItem('remembered')) return;
      sessionStorage.setItem('remembered', 'yes');
      const noon = new Date().setHours(12, 0, 0, 0);
      const stored = items.map(({ id, name, daysAgo, fields }, n) => ({
        id: `${id}:1`,
        savedAt: noon - daysAgo * day - n,
        url: `https://x.com/demo/status/${id}`,
        name,
        handle: name.toLowerCase(),
        type: 'photo',
        index: 1,
        total: 1,
        ...fields,
      }));
      localStorage.setItem('xvideo.history', JSON.stringify(stored));
    },
    [list, DAY] as const,
  );
}

const storedIds = (page: Page): Promise<string[]> =>
  page.evaluate(() => (JSON.parse(localStorage.getItem('xvideo.history') ?? '[]') as { id: string }[]).map(({ id }) => id));

/** How far the list is scrolled. */
const scrolled = (page: Page): Promise<number> =>
  heading(page, 'History').evaluate((element) => {
    let view: HTMLElement | null = element as HTMLElement;
    while (view && !/auto|scroll/.test(getComputedStyle(view).overflowY)) view = view.parentElement;
    return Math.round(view?.scrollTop ?? -1);
  });

/** A look at the tour. Its code loads only now, and just after it has come up, Skip takes no tap (7.10). */
async function lookAtTour(page: Page): Promise<void> {
  await button(page, 'How it works').click();
  await expect(button(page, 'Skip')).toBeVisible();
  await page.clock.runFor(600);
  await button(page, 'Skip').click();
  await page.clock.runFor(600);
}

/** Pastes the link of m1003 and saves its GIF to the end. */
async function saveGif(page: Page): Promise<void> {
  await pastePost(page, 1003);
  await button(page, 'Save GIF').click();
  await passTimeUntil(page, rowOf(page, SAVED_GIF));
}

test.beforeEach(async ({ page }) => {
  await recordAnnouncements(page);
  await page.clock.install();
});

test('what was saved is listed under its day after a restart, and never as a new download', async ({ page }) => {
  await page.goto('/');
  await saveGif(page);
  await expect(heading(page, 'Downloads')).toBeVisible();
  await expect(heading(page, 'History')).toHaveCount(0);

  await page.reload();
  await expect(heading(page, 'History')).toBeVisible();
  await expect(heading(page, 'Today')).toBeVisible();
  await expect(entries(page)).toHaveCount(1);
  await expect(entries(page)).toHaveAccessibleName(/^GIF from Dev Mood, [\d.]+ (?:kilo|mega)bytes$/);
  await expect(page.getByText(/^GIF · /)).toBeVisible();
  await expect(heading(page, 'Downloads')).toHaveCount(0);
  await expect(page.getByText('Your history stays on this device')).toBeVisible();
  // Nobody asked for anything, so nothing is said.
  expect(await announcements(page)).toEqual([]);
});

test('the History is complete in the first frame that shows it, and the brand mark never stands in for it', async ({ page }) => {
  await remember(page, [{ id: '1', name: 'One', daysAgo: 0 }]);
  await page.addInitScript(() => {
    // A phone's storage answers after the first render. On the web AsyncStorage hands on whatever this gives.
    const now = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key) {
      const value = now.call(this, key);
      if (key !== 'xvideo.history') return value;
      return new Promise((resolve) => {
        const drawn = new MutationObserver(() => {
          if (!document.querySelector('[role=toolbar]')) return;
          drawn.disconnect();
          setTimeout(() => resolve(value), 50);
        });
        drawn.observe(document, { subtree: true, childList: true });
      }) as unknown as string;
    };
    const frames: string[] = [];
    const look = () => {
      const title = Array.from(document.querySelectorAll('h2')).find(({ textContent }) => textContent === 'History');
      let opacity = 1;
      for (let node: Element | null = title ?? null; node; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
      const shown = title ? `History ${opacity}` : document.querySelector('[id^=hero-glow]') ? 'brand mark' : 'nothing';
      if (frames.at(-1) !== shown) frames.push(shown);
      requestAnimationFrame(look);
    };
    look();
    Object.assign(window, { __frames: frames });
  });
  await page.goto('/');
  await expect(heading(page, 'History')).toBeVisible();
  await page.clock.runFor(500);
  expect(await page.evaluate(() => (window as Window & { __frames?: string[] }).__frames)).toEqual(['nothing', 'History 1']);
});

test('a tap opens the post again, and the list is back when its link is cleared', async ({ page }) => {
  await remember(page, [{ id: '1002', name: 'Ines', daysAgo: 1, fields: { type: 'video', index: 2, total: 2 } }]);
  await page.goto('/');
  await button(page, 'Video 2 of 2 from Ines, Saved').click();
  await expect(page.getByLabel('Loading post')).toBeVisible();
  await page.clock.fastForward(1000);
  // Of the post's two videos the one from the History is selected.
  await expect(page.getByRole('checkbox')).toHaveCount(2);
  await expect(page.getByRole('checkbox').nth(0)).not.toBeChecked();
  await expect(page.getByRole('checkbox').nth(1)).toBeChecked();
  await expect(heading(page, 'History')).toHaveCount(0);

  await dockOf(page).getByRole('button', { name: 'Clear link' }).click();
  await expect(heading(page, 'Yesterday')).toBeVisible();
  await expect(inputOf(page)).toHaveValue('');
});

test('a new download goes on top, and one saved again is listed once', async ({ page }) => {
  await remember(page, [{ id: '1010', name: 'Older', daysAgo: 3 }]);
  await page.goto('/');
  await saveGif(page);
  await page.reload();
  await expect(entries(page)).toHaveCount(2);

  await saveGif(page);
  const [downloads, history] = await Promise.all([heading(page, 'Downloads').boundingBox(), heading(page, 'History').boundingBox()]);
  expect(downloads?.y ?? 0).toBeLessThan(history?.y ?? 0);
  // Its old entry has made way for the new row, and with it the day.
  await expect(entries(page)).toHaveCount(1);
  await expect(entries(page)).toHaveAccessibleName('Photo from Older, Saved');
  await expect(heading(page, 'Today')).toHaveCount(0);

  await page.reload();
  await expect(entries(page)).toHaveCount(2);
  await expect(heading(page, 'Today')).toHaveCount(1);
});

test('an entry stays while it is saved again, and Clear history takes it, too', async ({ page }) => {
  await page.goto('/');
  await saveGif(page);
  await page.reload();
  await pastePost(page, 1003);
  await button(page, 'Save GIF').click();
  await expect(heading(page, 'Downloads')).toBeVisible();
  await expect(entries(page)).toHaveCount(1);

  await button(page, 'Clear history').click();
  await expect(heading(page, 'History')).toHaveCount(0);
  await rowButtonOf(rowOf(page, /^GIF from Dev Mood, /), 'Cancel download').click();
  await expect(heading(page, 'Downloads')).toHaveCount(0);
  await page.reload();
  await expect(brandMark(page)).toBeAttached();
  await expect(heading(page, 'History')).toHaveCount(0);
});

test('the list goes on where it was after a look at a post and at the tour, and starts at its top after Save', async ({ page }) => {
  await remember(
    page,
    Array.from({ length: 45 }, (_, n) => ({ id: `${9000 + n}`, name: `Author ${n + 1}`, daysAgo: Math.floor(n / 10) })),
  );
  await page.goto('/');
  await button(page, 'Show more').click();
  await button(page, 'Photo from Author 35, Saved').scrollIntoViewIfNeeded();
  const before = await scrolled(page);
  expect(before).toBeGreaterThan(1000);
  // The place is noted as the list moves, a moment later at most.
  await page.clock.runFor(300);

  await button(page, 'Photo from Author 35, Saved').click();
  await expect(heading(page, 'History')).toHaveCount(0);
  await dockOf(page).getByRole('button', { name: 'Clear link' }).click();
  await page.clock.runFor(300);
  await expect(entries(page)).toHaveCount(40);
  expect(await scrolled(page)).toBe(before);
  await expect(button(page, 'Photo from Author 35, Saved')).toBeInViewport();

  await lookAtTour(page);
  await expect(entries(page)).toHaveCount(40);
  expect(await scrolled(page)).toBe(before);

  await saveGif(page);
  expect(await scrolled(page)).toBe(0);
  await expect(heading(page, 'Downloads')).toBeInViewport();

  // With a save on the list, the tour still gives it back as it was.
  await page.getByText('Your history stays on this device').scrollIntoViewIfNeeded();
  await page.clock.runFor(300);
  const end = await scrolled(page);
  expect(end).toBeGreaterThan(before);
  await lookAtTour(page);
  expect(await scrolled(page)).toBe(end);
});

test('Clear downloads leaves the History alone, and what was cleared does not come back in it', async ({ page }) => {
  await remember(page, [{ id: '1010', name: 'Older', daysAgo: 3 }]);
  await page.goto('/');
  await saveGif(page);
  await button(page, 'Clear downloads').click();
  await expect(rowOf(page, SAVED_GIF)).toHaveCount(0);
  await expect(entries(page)).toHaveCount(1);

  // Closed at once, with Undo still on offer: it's forgotten all the same.
  await page.reload();
  await expect(entries(page)).toHaveCount(1);
  await expect(entries(page)).toHaveAccessibleName('Photo from Older, Saved');
});

test('Clear history empties it at once, and Undo brings every entry back to its place', async ({ page }) => {
  await remember(page, [
    { id: '1', name: 'One', daysAgo: 0 },
    { id: '2', name: 'Two', daysAgo: 1 },
    { id: '3', name: 'Three', daysAgo: 400 },
  ]);
  await page.goto('/');
  await button(page, 'Clear history').click();
  await expect(heading(page, 'History')).toHaveCount(0);
  await expectAnnounced(page, 'History cleared. Undo available.');
  await expect(brandMark(page)).toBeAttached();
  expect(await storedIds(page)).toEqual([]);

  await button(page, 'Undo clear').click();
  await expect(entries(page)).toHaveCount(3);
  await expect(entries(page).nth(0)).toHaveAccessibleName('Photo from One, Saved');
  await expect(entries(page).nth(2)).toHaveAccessibleName('Photo from Three, Saved');
  expect(await storedIds(page)).toEqual(['1:1', '2:1', '3:1']);

  await button(page, 'Clear history').click();
  await page.reload();
  await expect(brandMark(page)).toBeAttached();
  await expect(heading(page, 'History')).toHaveCount(0);
});

test('a long press takes one entry out, with Undo, and does not open it', async ({ page }) => {
  await remember(page, [
    { id: '1', name: 'One', daysAgo: 0 },
    { id: '2', name: 'Two', daysAgo: 0 },
  ]);
  await page.goto('/');
  await button(page, 'Photo from One, Saved').click({ delay: 600 });
  await expect(entries(page)).toHaveCount(1);
  await expect(page.getByLabel('Loading post')).toHaveCount(0);
  expect(await storedIds(page)).toEqual(['2:1']);
  await button(page, 'Undo remove').click();
  await expect(entries(page).nth(0)).toHaveAccessibleName('Photo from One, Saved');
});

test('a long History shows 20 entries, and 20 more at a time', async ({ page }) => {
  await remember(
    page,
    Array.from({ length: 45 }, (_, n) => ({ id: `${n + 1}`, name: `Author ${n + 1}`, daysAgo: Math.floor(n / 10) })),
  );
  await page.goto('/');
  await expect(entries(page)).toHaveCount(20);
  await button(page, 'Show more').click();
  await expect(entries(page)).toHaveCount(40);
  await button(page, 'Show more').click();
  await expect(entries(page)).toHaveCount(45);
  await expect(button(page, 'Show more')).toHaveCount(0);
});

test('the tour over it leads to the privacy policy on its last step, and then back to it', async ({ page }) => {
  await page.addInitScript(() => {
    window.open = ((url: string) => {
      Object.assign(window, { __opened: url });
      return null;
    }) as typeof window.open;
  });
  await remember(page, [{ id: '1', name: 'One', daysAgo: 0 }]);
  await page.goto('/');
  await button(page, 'How it works').click();
  await page.clock.runFor(600);
  await expect(page.getByRole('link', { name: 'Privacy policy' })).toHaveCount(0);
  for (let step = 0; step < 2; step += 1) {
    await button(page, 'Next').click();
    await page.clock.runFor(600);
  }
  await expect(button(page, 'Skip')).toHaveCount(0);
  await page.getByRole('link', { name: 'Privacy policy' }).click();
  await expect
    .poll(() => page.evaluate(() => (window as Window & { __opened?: string }).__opened))
    .toBe('https://github.com/jyflix/twitter-media-downloader/blob/main/PRIVACY.md');

  // The tour is still there to be finished.
  await button(page, 'Get started').click();
  await expect(heading(page, 'History')).toBeVisible();
});

test('the days are headings below its title, and each entry is one button', async ({ page }) => {
  await remember(page, [
    { id: '1', name: 'One', daysAgo: 0, fields: { type: 'video', durationMs: 31_000, bytes: 23_000_000 } },
    { id: '2', name: 'Two', daysAgo: 1 },
  ]);
  await page.goto('/');
  await passTime(page, 500);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['History']);
  await expect(page.getByRole('heading', { level: 3 })).toHaveText(['Today', 'Yesterday']);
  await expect(entries(page).nth(0)).toHaveAccessibleName('Video from One, 31 seconds, 23 megabytes');
  await expect(entries(page).nth(0)).toHaveText(/Video · 0:31 · 23\sMB/);
});
