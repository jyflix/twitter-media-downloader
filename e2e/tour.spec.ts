/**
 * The tour, "How it works" (docs/DESIGN.md 7.10), on the web preview: when it shows and when it doesn't, the ways
 * through it and out of it, and what a keyboard, a screen reader and Reduce Motion get. Unlike the other specs, these
 * start with an empty storage, like the app's first start. Android's Back exists only on a phone:
 * scripts/check-android.mjs presses it.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';

import { announcements, demoLink, dockOf, expectAnnounced, recordAnnouncements, sharedRoute, shareWhileOpen, sideOf } from './support/save';

test.beforeEach(async ({ page }) => {
  await recordAnnouncements(page);
  await page.clock.install();
});

const button = (page: Page, name: string): Locator => page.getByRole('button', { name, exact: true });
const title = (page: Page): Locator => page.getByRole('heading', { name: 'How it works' });
/** The way back to the tour, at the top right of the Save screen. */
const howItWorks = (page: Page): Locator => button(page, 'How it works');

/** The texts of a step. A screen reader gets them in one piece. */
const stepOf = (page: Page, step: number): Locator => page.getByLabel(new RegExp(`^Step ${step} of 3\\. `));

/** Step `step` is up, and the others are hidden from screen readers. */
async function expectStep(page: Page, step: number): Promise<void> {
  for (const each of [1, 2, 3]) {
    if (each === step) await expect(stepOf(page, each)).not.toHaveAttribute('aria-hidden', 'true');
    else await expect(stepOf(page, each)).toHaveAttribute('aria-hidden', 'true');
  }
}

/** The home screen is up, and the tour has faded out. */
async function expectHome(page: Page): Promise<void> {
  await expect(dockOf(page).getByRole('button', { name: 'Paste link' })).toBeVisible();
  await expect(stepOf(page, 1)).toHaveCount(0);
}

/** After this a new step has slid in, and the button takes the next tap. */
const slidePast = (page: Page) => page.clock.runFor(600);

/** Taps Next, or Get started on the last step. */
async function goOn(page: Page, name = 'Next'): Promise<void> {
  await slidePast(page);
  await button(page, name).click();
}

/** Drags the picture that is up: `across` px to the right, and `down` px down. */
async function drag(page: Page, across: number, down: number): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const [x, y] = [width / 2 - across / 2, height / 3];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + across, y + down, { steps: 8 });
  await page.mouse.up();
}

/** Drags the steps by `distance` px. */
async function swipe(page: Page, distance: number): Promise<void> {
  await slidePast(page);
  await drag(page, distance, 0);
}

/** Taps twice where `target` is. The second tap, `apart` ms later, hits whatever is there by then: `next`, if it has to load. */
async function doubleTap(page: Page, target: Locator, apart: number, next?: Locator): Promise<void> {
  const { x, y, width, height } = (await target.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  if (next) await expect(next).toBeAttached();
  await page.clock.runFor(apart);
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  await page.clock.resume();
}

/** A double tap on the button never does more than one tap. On the last step the Dock's button lies in the same place. */
async function expectDoubleTapsToCountOnce(page: Page): Promise<void> {
  await page.goto('/');
  await expectStep(page, 1);
  await doubleTap(page, button(page, 'Next'), 280);
  await expectStep(page, 2);
  await goOn(page);
  await expectStep(page, 3);
  await slidePast(page);
  await doubleTap(page, button(page, 'Get started'), 280);
  await expectHome(page);
  await page.clock.runFor(2000);
  await expect(page.getByText(/clipboard/)).toHaveCount(0);
}

/** How strongly something shows, with every fade around it: 0 is not at all. */
const shown = (page: Page, text: string): Promise<number> =>
  page.getByText(text, { exact: true }).evaluate((element) => {
    let opacity = 1;
    for (let at: Element | null = element; at; at = at.parentElement) opacity *= Number(getComputedStyle(at).opacity);
    return opacity;
  });

test.describe('when it shows', () => {
  test('at the first start, in place of the home screen, which never flashes up before it', async ({ page }) => {
    await page.addInitScript(() => {
      const seen: string[] = [];
      Object.assign(window, { __first: seen });
      new MutationObserver(() => {
        const what = document.querySelector('[role="toolbar"]')
          ? 'home'
          : document.querySelector('[role="heading"], h1')
            ? 'tour'
            : undefined;
        if (what && seen.at(-1) !== what) seen.push(what);
      }).observe(document, { subtree: true, childList: true });
    });
    await page.goto('/');
    await expect(title(page)).toBeVisible();
    await expectStep(page, 1);
    expect(await page.evaluate(() => (window as Window & { __first?: string[] }).__first)).toEqual(['tour']);
    // Nothing behind it can be reached: it isn't there.
    await expect(dockOf(page)).toHaveCount(0);
  });

  test('never again once it was finished', async ({ page }) => {
    await page.goto('/');
    await goOn(page);
    await expectStep(page, 2);
    await goOn(page);
    await expectStep(page, 3);
    await expect(button(page, 'Skip')).toHaveCount(0);
    await goOn(page, 'Get started');
    await expectHome(page);
    await page.reload();
    await expectHome(page);
  });

  test('never again once it was skipped', async ({ page }) => {
    await page.goto('/');
    await button(page, 'Skip').click();
    await expectHome(page);
    await page.reload();
    await expectHome(page);
  });

  test('not when a link opens the app, nor later', async ({ page }) => {
    await page.goto(sharedRoute(demoLink(1001)));
    await expect(dockOf(page).getByRole('button', { name: /^Save video, / })).toBeVisible();
    await expect(title(page)).toHaveCount(0);
    await page.goto('/');
    await expectHome(page);
  });

  test('a link that comes in while it is open ends it at once, for good', async ({ page }) => {
    await page.goto('/');
    await goOn(page);
    await shareWhileOpen(page, demoLink(1003));
    await expect(dockOf(page).getByRole('button', { name: 'Save GIF', exact: true })).toBeVisible();
    await expect(title(page)).toHaveCount(0);
    await page.goto('/');
    await expectHome(page);
  });

  test("not when it can't be drawn: then the home screen shows", async ({ page }) => {
    await page.route(/\/tour-\w+\.js$/, (route) => route.abort());
    await page.goto('/');
    await expectHome(page);
    await page.unrouteAll();
    await page.reload();
    await expectHome(page);
  });

  test('again from the top right of the home screen, at its first step, offline too', async ({ page, context }) => {
    await page.goto('/');
    await goOn(page);
    await button(page, 'Skip').click();
    await expectHome(page);
    await howItWorks(page).click();
    await expect(title(page)).toBeVisible();
    await expectStep(page, 1);
    await expect(dockOf(page)).toHaveCount(0);
    await slidePast(page);
    await button(page, 'Skip').click();
    await expectHome(page);

    // The pill "Offline" takes the room of its words. The glyph keeps the name.
    await expect(page.getByText('How it works', { exact: true })).toBeVisible();
    await context.setOffline(true);
    await expect(page.getByText(/^You can still paste a link\./)).toBeVisible();
    await expect(page.getByText('How it works', { exact: true })).toHaveCount(0);
    await howItWorks(page).click();
    await expectStep(page, 1);
  });

  test('while a post loads, which then shows when the tour closes', async ({ page }) => {
    await page.goto(sharedRoute(demoLink(5003)));
    await expect(page.getByLabel('Loading post')).toBeVisible();
    await howItWorks(page).click();
    await expectStep(page, 1);
    // It takes 4 s to load.
    await page.clock.runFor(5000);
    await expectStep(page, 1);
    await button(page, 'Skip').click();
    await expect(dockOf(page).getByRole('button', { name: /^Save video, / })).toBeVisible();
    await expect(button(page, 'More options for this post')).toBeVisible();
  });

  test('a double tap opens it, and a double tap on Skip, in the same place, only closes it', async ({ page }) => {
    await page.goto('/');
    await button(page, 'Skip').click();
    await expectHome(page);
    await slidePast(page);
    await doubleTap(page, howItWorks(page), 280, button(page, 'Skip'));
    await page.clock.runFor(2000);
    await expectStep(page, 1);

    await doubleTap(page, button(page, 'Skip'), 280);
    await expectHome(page);
    await page.clock.runFor(2000);
    await expect(title(page)).toHaveCount(0);
  });
});

test.describe('from step to step', () => {
  test('its button has the place and the size of the one it leaves to', async ({ page }) => {
    await page.goto('/');
    const next = await button(page, 'Next').boundingBox();
    await button(page, 'Skip').click();
    await expectHome(page);
    expect(next).toEqual(await dockOf(page).getByRole('button', { name: 'Paste link' }).boundingBox());
  });

  test('a swipe goes on and back, one step at a time, and not past the ends', async ({ page }) => {
    await page.goto('/');
    await expectStep(page, 1);
    await swipe(page, 200);
    await expectStep(page, 1);
    await swipe(page, -200);
    await expectStep(page, 2);
    await swipe(page, -200);
    await expectStep(page, 3);
    await expect(button(page, 'Get started')).toBeVisible();
    await swipe(page, -200);
    await expectStep(page, 3);
    await swipe(page, 200);
    await expectStep(page, 2);
    await expect(button(page, 'Skip')).toBeVisible();
  });

  test('a swipe that the system takes away leaves the step, however fast it was', async ({ page }) => {
    await page.goto('/');
    await goOn(page);
    await slidePast(page);
    // What a swipe from the edge is on Android, where it becomes Back.
    const touch = await page.context().newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchCancel', x?: number) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: 300 }] });
    await send('touchStart', 4);
    for (let x = 34; x < 170; x += 30) {
      await page.waitForTimeout(16);
      await send('touchMove', x);
    }
    await send('touchCancel');
    await slidePast(page);
    await expectStep(page, 2);
    await expect.poll(async () => (await stepOf(page, 2).locator('..').boundingBox())?.x).toBe(0);
  });

  test('a double tap goes one step on, not two, and from the last one only to the home screen', async ({ page }) => {
    await expectDoubleTapsToCountOnce(page);
  });

  test('where the texts have to scroll, every step starts at its title', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 290 });
    await page.goto('/');
    await expectStep(page, 1);
    const top = async (step: number) => (await stepOf(page, step).boundingBox())?.y;
    const start = await top(1);
    await page.getByText(/^Not there\? [^.]+\.$/).scrollIntoViewIfNeeded();
    expect(await top(1)).toBeLessThan(start ?? 0);
    await goOn(page);
    await expect.poll(() => top(2)).toBe(start);
  });

  test('each picture plays to its end, and again when its step comes back or it gets a tap', async ({ page }, testInfo) => {
    const ios = sideOf(testInfo) === 'ios';
    // What comes in a picture, and what goes.
    const [downloader, placeholder, saved] = ['X Downloader', 'Paste an X link', ios ? 'Saved to Photos' : 'Saved to Gallery'];
    /** Something in the picture that is up shows, or not, and that changes until the picture is over. */
    const expectToChange = async (text: string, from: 0 | 1) => {
      await expect.poll(() => shown(page, text)).toBe(from);
      await page.clock.runFor(4000);
      await expect.poll(() => shown(page, text)).toBe(1 - from);
    };

    await page.goto('/');
    await expectStep(page, 1);
    await expectToChange(downloader, 0);
    await goOn(page);
    await expectToChange(placeholder, 1);
    // A drag up isn't a tap.
    await drag(page, 0, -60);
    await page.clock.runFor(200);
    expect(await shown(page, placeholder)).toBe(0);
    // The button in the picture looks like the Dock's, so people tap it.
    await page.getByText(ios ? 'Paste' : 'Paste link', { exact: true }).click({ force: true });
    await expectToChange(placeholder, 1);
    await goOn(page);
    await expectToChange(saved, 0);
    await swipe(page, 200);
    await expectStep(page, 2);
    await expectToChange(placeholder, 1);
  });

  test('a keyboard gets through it, and reaches only what is there', async ({ page }) => {
    await page.goto('/');
    await expect(title(page)).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(button(page, 'Skip')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(button(page, 'Next')).toBeFocused();
    await page.keyboard.press('Enter');
    await expectStep(page, 2);
    await slidePast(page);
    await page.keyboard.press('Enter');
    await expectStep(page, 3);
    await expect(button(page, 'Get started')).toBeFocused();
    await slidePast(page);
    await page.keyboard.press('Enter');
    await expectHome(page);
  });
});

test.describe('for a screen reader', () => {
  test('the title, Skip, the step in one piece and the button are all there is', async ({ page }, testInfo) => {
    const text =
      sideOf(testInfo) === 'ios'
        ? 'Tap Share, then Share via, and choose X Downloader. Not there? Tap More at the end of the row.'
        : 'Tap Share under the post, then choose X Downloader. Not there? Tap Share via or More to see every app.';
    await page.goto('/');
    // `equal`: with anything more on the page, or anything less, it fails.
    await expect(page.locator('body')).toMatchAriaSnapshot(`
      - /children: equal
      - heading "How it works" [level=1]
      - button "Skip"
      - text: Step 1 of 3. Share a video from X. ${text}
      - button "Next"
    `);
  });

  test('a new step is announced once', async ({ page }, testInfo) => {
    const paste = sideOf(testInfo) === 'ios' ? 'Paste' : 'Paste link';
    await page.goto('/');
    await goOn(page);
    await expectAnnounced(page, `Step 2 of 3. Or copy its link. Tap Share, then Copy link. In X Downloader, tap ${paste}.`);
    await swipe(page, -200);
    await expectAnnounced(page, /^Step 3 of 3\. Then tap Save\. /);
    await goOn(page, 'Get started');
    await expectHome(page);
    expect((await announcements(page)).filter((said) => said.startsWith('Step '))).toHaveLength(2);
  });
});

test.describe('with Reduce Motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the pictures show their end at once, and the steps fade instead of sliding', async ({ page }) => {
    await page.goto('/');
    await expect(title(page)).toBeVisible();
    // Every picture is at its end from the start, the ones still to come as well.
    await expect(page.getByText('Paste an X link', { exact: true }).locator('..')).toHaveCSS('opacity', '0');
    expect(await shown(page, 'X Downloader')).toBe(1);

    const first = stepOf(page, 1).locator('..');
    const second = stepOf(page, 2).locator('..');
    const place = await first.boundingBox();
    expect((await second.boundingBox())?.x).toBe(place?.x);
    await page.clock.pauseAt(new Date(Date.now() + 1000));
    await button(page, 'Next').click();
    await page.clock.runFor(75);
    const opacity = async (step: Locator) => Number(await step.evaluate((element) => getComputedStyle(element).opacity));
    expect(await opacity(first)).toBeLessThan(1);
    expect(await opacity(second)).toBeGreaterThan(0);
    expect((await first.boundingBox())?.x).toBe(place?.x);
    await page.clock.runFor(200);
    expect([await opacity(first), await opacity(second)]).toEqual([0, 1]);
  });

  test('a double tap counts once here, too, where everything is over sooner', async ({ page }) => {
    await expectDoubleTapsToCountOnce(page);
  });
});
