/**
 * The Save flow on the web preview, with the mock engine (docs/DESIGN.md 7.1, 8.12, 11.14, 12.1, 12.2, 12.5, 16.2).
 *
 * Every test runs in the four projects: phone-light and phone-dark show the iOS side (with the web's Paste link
 * fallback, 11.4), android and android-dark the Android side. Controls are found by role and accessible name (12.1);
 * what a screen reader would hear is read back from the live region (12.2). `page.clock` stands in for long waits.
 *
 * A test marked `test.fail()` fails because of an app defect named next to it. Remove the mark once it's fixed.
 */
import { expect, type Locator, type Page, test } from '@playwright/test';

import {
  announcements,
  chargeOf,
  demoLink,
  dockOf,
  expectAnnounced,
  inputOf,
  pasteLink,
  photosApp,
  recordAnnouncements,
  savedNoticeOf,
  sideOf,
} from './support/save';

/** The mock video (m1001) is 1:54 long; its estimate at 1080p is "about 148 megabytes". */
const VIDEO_1001 = 'Video, 1 minute 54 seconds';
const SAVE_VIDEO = /^Save video, about [\d.]+ megabytes$/;

test.beforeEach(async ({ page }) => {
  await recordAnnouncements(page);
});

/** The first number before a "%" in the Charge: its left label. */
async function chargePercent(page: Page): Promise<number> {
  const text = await chargeOf(page, 'Downloading video').innerText();
  return Number(/(\d+)%/.exec(text)?.[1] ?? Number.NaN);
}

/** The background colors drawn by a Dock row: the element, its children and its ancestors inside the Dock. */
async function fillsAround(row: Locator): Promise<string[]> {
  return row.evaluate((element) => {
    const nodes = [element, ...Array.from(element.children)];
    for (let node = element.parentElement; node && node.getAttribute('role') !== 'toolbar'; node = node.parentElement) nodes.push(node);
    return nodes.map((node) => getComputedStyle(node).backgroundColor).filter((color) => color !== 'rgba(0, 0, 0, 0)');
  });
}

type Box = { x: number; y: number; width: number; height: number };

/** Whether the first box lies within the second's height, to the pixel. */
function inside(inner: Box | null, outer: Box | null): boolean {
  if (!inner || !outer) return false;
  return inner.y >= outer.y - 1 && inner.y + inner.height <= outer.y + outer.height + 1;
}

test.describe('first run', () => {
  test('shows the onboarding page and Paste link (SV-01, SV-04)', async ({ page }, testInfo) => {
    const side = sideOf(testInfo);
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'X Video', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'How to save from X' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Save X videos in two taps' })).toBeVisible();
    await expect(page.getByText('In X, tap Share on a post', { exact: true })).toBeVisible();
    const step2 =
      side === 'ios' ? 'Choose X Video, or copy the link and tap Paste here' : 'Choose X Video, or copy the link and tap Paste link here';
    await expect(page.getByText(step2, { exact: true })).toBeVisible();
    await expect(page.getByText(`It lands in ${photosApp(side)}`, { exact: true })).toBeVisible();
    await expect(page.getByText('No accounts. No tracking.')).toBeVisible();
    await expect(page.getByText('Everything stays on your phone.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'How sharing works' })).toBeVisible();

    // Rows 2 and 4 (6.1): no Paste control on web, so both sides show Paste link (11.4, 11.14).
    await expect(inputOf(page)).toHaveAttribute('placeholder', 'Paste an X link');
    await expect(inputOf(page)).toHaveValue('');
    await expect(dockOf(page).getByRole('button', { name: 'Paste link' })).toBeEnabled();
  });

  test("the Paste link fallback's caption says Paste link (11.4)", async ({ page }, testInfo) => {
    // Defect (11.4, "iOS fallback"): the iOS side's row 2 fallback shows Paste link with the iOS caption "Copy a
    // post's link in X, then tap Paste"; it should use the Android wording, which names the button it shows.
    test.fail(sideOf(testInfo) === 'ios', 'Defect: the iOS fallback row 2 keeps the iOS caption (11.4)');
    await page.goto('/');
    await expect(dockOf(page).getByText("Copy a post's link in X, then tap Paste link", { exact: true })).toBeVisible();
  });

  test('How sharing works opens the How to save from X sheet (SH-02)', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'How sharing works' }).click();
    // The sheet's content comes with its own build step (15.4 step 12); its frame and title are here already.
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: 'How to save from X' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Save X videos in two taps' })).toBeVisible();
  });
});

test.describe('saving', () => {
  test('a pasted link resolves, saves and offers Save another (m1001)', async ({ page }, testInfo) => {
    const side = sideOf(testInfo);
    const dock = dockOf(page);
    await page.goto('/');
    await pasteLink(page, demoLink(1001));

    // Resolving (row 6, 9.3): the busy primary, the × that cancels, the skeleton.
    await expect(dock.getByRole('button', { name: 'Finding post…' })).toBeDisabled();
    await expect(dock.getByRole('button', { name: 'Cancel' })).toBeVisible();
    await expect(page.getByLabel('Loading post')).toBeVisible();

    // Ready (row 7): the PostCard with its hero, the size in the label, the QualityChip.
    const save = dock.getByRole('button', { name: SAVE_VIDEO });
    await expect(save).toBeVisible();
    await expect(dock.getByText(`Best quality · Saves to ${photosApp(side)}`, { exact: true })).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Quality: 1080p' })).toBeVisible();
    await expect(page.getByRole('img', { name: VIDEO_1001, exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'More options for this post' })).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Clear link' })).toBeVisible();
    await expectAnnounced(page, 'Looks like an X post');
    await expectAnnounced(page, /^Post ready\. SpaceX\. Save video, about [\d.]+ megabytes\.$/);

    // The Charge (rows 14–16), with Cancel beside it and the input ready for the next link.
    await save.click();
    await expect(chargeOf(page, 'Downloading video')).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Cancel download' })).toBeVisible();
    await expect(inputOf(page)).toHaveAttribute('placeholder', 'Paste the next link');

    // Done (row 18, 6.17): the success notice, Save another, Play and Share; the hero's "Saved" badge; the paste tip.
    await expect(savedNoticeOf(page, side)).toBeVisible();
    await expect(dock.getByText(side === 'ios' ? 'In Photos › Recents' : 'In Gallery › X Video', { exact: true })).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Play' })).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Share' })).toBeVisible();
    await expect(page.getByRole('img', { name: `${VIDEO_1001}, saved` })).toBeVisible();
    await expect(page.getByText("Next time, share straight from X. It's one tap.")).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show me' })).toBeVisible();
    await expect(page.getByText('Saved privately. No account, no tracking.')).toHaveCount(0);
    await expectAnnounced(page, 'Downloading video');
    await expectAnnounced(page, `Saved to ${photosApp(side)}`);

    // Save another: idle with recents (SV-05); the first save ended the first-run page.
    await dock.getByRole('button', { name: 'Save another' }).click();
    await expect(page.getByRole('heading', { name: 'Recent' })).toBeVisible();
    await expect(page.getByRole('button', { name: new RegExp(`^${VIDEO_1001}, by SpaceX, `) })).toBeVisible();
    await expect(page.getByRole('button', { name: 'See all in Library' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Save X videos in two taps' })).toHaveCount(0);
    await expect(inputOf(page)).toHaveValue('');
    await expect(inputOf(page)).toHaveAttribute('placeholder', 'Paste an X link');
  });

  test('progress milestones are spoken a few calm lines apart (12.5, m5003)', async ({ page }, testInfo) => {
    // runFor() fires every timer and frame of the 30 s download: about 19 s of real time with two workers.
    test.slow();
    const side = sideOf(testInfo);
    await page.clock.install();
    await page.goto('/');
    await pasteLink(page, demoLink(5003));
    await page.clock.fastForward(4000); // m5003 resolves after 4 s (9.3).
    await dockOf(page).getByRole('button', { name: SAVE_VIDEO }).click();
    await expect(chargeOf(page, 'Downloading video')).toBeVisible();

    // The slow mock file takes about 26 s: the start line, then one milestone per 5 s at most (rule 1), then done.
    await page.clock.runFor(30_000);
    await expect(savedNoticeOf(page, side)).toBeVisible();
    await expectAnnounced(page, `Saved to ${photosApp(side)}`);
    const said = await announcements(page);
    expect(said.slice(said.indexOf('Downloading video'))).toEqual([
      'Downloading video',
      '25 percent',
      '50 percent',
      '75 percent',
      `Saved to ${photosApp(side)}`,
    ]);
  });

  test('a GIF saves as a looping video, with no quality choice (rows 9 and 18, m1003)', async ({ page }, testInfo) => {
    const side = sideOf(testInfo);
    const dock = dockOf(page);
    await page.goto('/');
    await pasteLink(page, demoLink(1003));

    const save = dock.getByRole('button', { name: 'Save GIF', exact: true });
    await expect(save).toBeVisible();
    await expect(dock.getByText(`Saves to ${photosApp(side)} as a looping video`, { exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'GIF', exact: true })).toBeVisible();
    await expect(dock.getByRole('button', { name: /^Quality/ })).toHaveCount(0);
    await expectAnnounced(page, 'Post ready. Dev Mood. Save GIF.');

    await save.click();
    await expect(savedNoticeOf(page, side)).toBeVisible();
    await expect(page.getByRole('img', { name: 'GIF, saved' })).toBeVisible();
    await expectAnnounced(page, 'Downloading GIF');
    await expectAnnounced(page, `Saved to ${photosApp(side)}`);
  });

  test('photos: both tiles start selected, one is deselected, one saves (rows 10–11, m1004)', async ({ page }, testInfo) => {
    const side = sideOf(testInfo);
    const dock = dockOf(page);
    await page.goto('/');
    await pasteLink(page, demoLink(1004));

    await expect(dock.getByRole('button', { name: 'Save 2 photos', exact: true })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /^Photo [12] of 2$/ })).toHaveCount(2);
    await expect(dock.getByRole('button', { name: /^Quality/ })).toHaveCount(0);

    await page.getByRole('checkbox', { name: 'Photo 2 of 2' }).click();
    const save = dock.getByRole('button', { name: 'Save photo', exact: true });
    await expect(save).toBeVisible();
    await expect(dock.getByText(`Full size · Saves to ${photosApp(side)}`, { exact: true })).toBeVisible();

    await save.click();
    await expect(savedNoticeOf(page, side)).toBeVisible();
    await expectAnnounced(page, 'Downloading photo');
    await expectAnnounced(page, `Saved to ${photosApp(side)}`);
  });

  test('deselecting every tile disables the primary (row 12, m1004)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pasteLink(page, demoLink(1004));
    await page.getByRole('checkbox', { name: 'Photo 1 of 2' }).click();
    await page.getByRole('checkbox', { name: 'Photo 2 of 2' }).click();
    await expect(dock.getByRole('button', { name: 'Select items to save' })).toBeDisabled();
    await expect(dock.getByText('Tap items to choose what to save', { exact: true })).toBeVisible();
  });

  test('tiles, quality rows and the skeleton expose their state (12.1)', async ({ page }) => {
    // Defect (12.1): React Native Web 0.21 ignores `accessibilityState`, so on web the MediaTile checkboxes have no
    // aria-checked, the quality sheet's radio rows none either, and the skeleton no aria-busy. The `aria-checked`
    // and `aria-busy` props reach the web and the native platforms alike.
    test.fail(true, 'Defect: accessibilityState is dropped on web (tiles, quality rows, skeleton)');
    await page.goto('/');
    await pasteLink(page, demoLink(1004));
    await expect(page.getByRole('checkbox', { name: 'Photo 1 of 2' })).toBeChecked();
    await pasteLink(page, demoLink(1001));
    await dockOf(page).getByRole('button', { name: 'Quality: 1080p' }).click();
    await expect(page.getByRole('dialog').getByRole('radio', { name: /^1080p, best, / })).toBeChecked();
  });

  test('a saved post comes back with Save again and the dedupe notice (row 8, SV-19)', async ({ page }, testInfo) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pasteLink(page, demoLink(1001));
    await dock.getByRole('button', { name: SAVE_VIDEO }).click();
    await expect(savedNoticeOf(page, sideOf(testInfo))).toBeVisible();
    await dock.getByRole('button', { name: 'Save another' }).click();

    await pasteLink(page, demoLink(1001));
    await expect(dock.getByRole('button', { name: 'Already in your Library · Play' })).toBeVisible();
    await expect(dock.getByRole('button', { name: /^Save again, / })).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Quality: 1080p' })).toBeVisible();
  });

  test('the success notice sits on its green container (6.3, m1001)', async ({ page }, testInfo) => {
    // NoticeRow hands its container color to Pressable through `style`, but Pressable's press animation owns
    // backgroundColor (src/ui/pressable.tsx), so every tappable notice (success, dedupe) is drawn without one.
    test.fail(true, 'Defect: a tappable NoticeRow loses its container color');
    await page.goto('/');
    await pasteLink(page, demoLink(1001));
    await dockOf(page).getByRole('button', { name: SAVE_VIDEO }).click();
    const notice = savedNoticeOf(page, sideOf(testInfo));
    await expect(notice).toBeVisible();
    // status.successContainer (3.1): #E6F6E9 light, #13301C dark.
    const container = testInfo.project.use.colorScheme === 'dark' ? 'rgb(19, 48, 28)' : 'rgb(230, 246, 233)';
    await expect.poll(() => fillsAround(notice)).toContain(container);
  });
});

test.describe('quality sheet', () => {
  test('picking a row only selects, then the sheet closes (6.14, QS-01)', async ({ page }, testInfo) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pasteLink(page, demoLink(1001));
    await dock.getByRole('button', { name: 'Quality: 1080p' }).click();

    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: 'Quality' })).toBeVisible();
    await expect(sheet.getByText('Video · 1:54', { exact: true })).toBeVisible();
    await expect(sheet.getByRole('radio')).toHaveCount(4);
    await expect(sheet.getByRole('radio', { name: /^1080p, best, about [\d.]+ megabytes$/ })).toBeVisible();
    await expect(sheet.getByRole('radio', { name: /, data saver, / })).toHaveCount(1);
    await expect(sheet.getByText('Sizes are estimates.', { exact: true })).toBeVisible();

    await sheet.getByRole('radio', { name: /^720p, about / }).click();
    await expect(sheet).toBeHidden();
    await expect(dock.getByRole('button', { name: 'Quality: 720p' })).toBeVisible();
    await expect(dock.getByText(`720p · Saves to ${photosApp(sideOf(testInfo))}`, { exact: true })).toBeVisible();
    await expect(dock.getByRole('button', { name: SAVE_VIDEO })).toBeVisible();
    // Nothing started (6.14).
    await expect(chargeOf(page, 'Downloading video')).toHaveCount(0);
  });

  test('a batch sets every video at once, or one apart (6.14, QS-03)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pasteLink(page, demoLink(1007));
    await expect(dock.getByRole('button', { name: /^Save 4 videos, / })).toBeVisible();
    await dock.getByRole('button', { name: 'Quality: Best' }).click();

    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: 'Quality' })).toBeVisible();
    await expect(sheet.getByText('4 videos selected', { exact: true })).toBeVisible();
    await expect(sheet.getByRole('heading', { name: /^Video [1-4], / })).toHaveCount(4);

    await sheet.getByRole('button', { name: 'Data saver' }).click();
    await expect(dock.getByRole('button', { name: 'Quality: Saver' })).toBeVisible();
    await sheet
      .getByRole('radio', { name: /^720p, best, / })
      .first()
      .click();
    await expect(sheet.getByText('1 video set separately', { exact: true })).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Quality: Mixed' })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });
});

test.describe('resolve errors', () => {
  test('protected posts: card A with Open in X, then Try another link (8.4, m4100)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pasteLink(page, demoLink(4100));

    const card = page.getByRole('heading', { name: /^These posts are protected\./ });
    await expect(card).toBeVisible();
    await expect(card).toContainText("The author limits who can see their posts, so X Video can't get this one.");
    await expect(page.getByRole('button', { name: 'Open in X' })).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Try another link' })).toBeVisible();
    await expectAnnounced(page, "These posts are protected. The author limits who can see their posts, so X Video can't get this one.");

    await dock.getByRole('button', { name: 'Try another link' }).click();
    await expect(card).toBeHidden();
    await expect(inputOf(page)).toHaveValue('');
    await expect(page.getByRole('heading', { name: 'Save X videos in two taps' })).toBeVisible();
  });

  test('a missing post offers only Try another link (8.2, m4040)', async ({ page }) => {
    await page.goto('/');
    await pasteLink(page, demoLink(4040));
    const card = page.getByRole('heading', { name: /^This post doesn't exist anymore\./ });
    await expect(card).toContainText('It may have been deleted, or the link may be incomplete.');
    await expect(dockOf(page).getByRole('button', { name: 'Try another link' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open in X' })).toHaveCount(0);
    await expectAnnounced(page, "This post doesn't exist anymore. It may have been deleted, or the link may be incomplete.");
  });

  test('a new link replaces an error (8.1, "Errors never trap")', async ({ page }, testInfo) => {
    await page.goto('/');
    await pasteLink(page, demoLink(4040));
    await expect(page.getByRole('heading', { name: /^This post doesn't exist anymore\./ })).toBeVisible();
    await pasteLink(page, demoLink(1001));
    await expect(dockOf(page).getByRole('button', { name: SAVE_VIDEO })).toBeVisible();
    await expect(page.getByRole('heading', { name: /^This post doesn't exist anymore\./ })).toHaveCount(0);
    await expect(dockOf(page).getByText(`Best quality · Saves to ${photosApp(sideOf(testInfo))}`, { exact: true })).toBeVisible();
  });

  test('a long rate limit counts down, then offers Retry (8.2, m4291)', async ({ page }) => {
    const dock = dockOf(page);
    await page.clock.install();
    await page.goto('/');
    await pasteLink(page, demoLink(4291));

    const card = page.getByRole('heading', { name: /^X needs a short break\./ });
    await expect(card).toContainText('X is limiting how often posts can load. Try again in a few minutes.');
    const retryNow = dock.getByRole('button', { name: 'Retry now', exact: true });
    await expect(retryNow).toHaveText(/^Retry now · (3:00|2:5\d)$/);
    await expect(dock.getByText('Try again in 3 min', { exact: true })).toBeVisible();
    await expectAnnounced(page, 'X needs a short break. X is limiting how often posts can load. Try again in a few minutes.');

    await page.clock.fastForward(61_000);
    await expect(dock.getByText('Try again in 2 min', { exact: true })).toBeVisible();
    await expect(retryNow).toHaveText(/^Retry now · 1:5\d$/);

    // Past the 3 minutes: Retry, the caption gone, and no automatic retry over 90 s (8.2).
    await page.clock.fastForward(120_000);
    await expect(dock.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
    await expect(dock.getByText(/^Try again in /)).toHaveCount(0);
    await expect(card).toBeVisible();
  });

  test('a short rate limit counts down and tries again by itself, 3 times at most (8.2, 8.11, m4290)', async ({ page }) => {
    // The screen-level crash screen shows instead: error-view.ts passes the plural a11y.dock.retryIn to t(), which throws.
    test.fail(true, 'Defect: a rate limit of 90 s or less crashes the Save screen (a11y.dock.retryIn needs tp())');
    const dock = dockOf(page);
    await page.clock.install();
    await page.goto('/');
    await pasteLink(page, demoLink(4290));

    const card = page.getByRole('heading', { name: /^X needs a short break\./ });
    await expect(card).toContainText('X is limiting how often posts can load. X Video will try again by itself.');
    await expect(dock.getByRole('button', { name: 'Retry now', exact: true })).toHaveText(/^Retry now · 0:(30|2\d)$/);
    await expect(dock.getByText(/^Retrying in (30|2\d) s$/)).toBeVisible();
    await expectAnnounced(page, 'X needs a short break. X is limiting how often posts can load. X Video will try again by itself.');

    // m4290 always answers with the limit: after 3 automatic retries in a row the card waits for a tap (8.2, 8.11).
    await expect(async () => {
      await page.clock.fastForward(16_000);
      await expect(card).toContainText('Try again in a few minutes.', { timeout: 500 });
    }).toPass({ timeout: 20_000 });
    // The primary's hint counts down silently (8.2).
    expect((await announcements(page)).some((said) => said.startsWith('Tries again by itself'))).toBe(false);
  });

  test('offline: the banner, the offline card, then a retry on reconnect (6.22, 8.2)', async ({ page, context }) => {
    const dock = dockOf(page);
    const banner = page.getByText("You're offline · Saves continue when you're back", { exact: true });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Save X videos in two taps' })).toBeVisible();

    await context.setOffline(true);
    await expect(banner).toBeVisible();
    await expectAnnounced(page, "You're offline. Saves continue when you're back.");

    await pasteLink(page, demoLink(1001));
    const card = page.getByRole('heading', { name: /^You're offline\./ });
    await expect(card).toContainText("X Video will find this post as soon as you're back online.");
    await expect(dock.getByText('Waiting for connection…', { exact: true })).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
    // One offline message per screen (6.22, 8.1).
    await expect(banner).toBeHidden();

    // The card retries by itself 500 ms after the connection returns (8.2).
    await context.setOffline(false);
    await expect(dock.getByRole('button', { name: SAVE_VIDEO })).toBeVisible();
    await expect(card).toHaveCount(0);
    await expectAnnounced(page, 'Back online.');
  });

  test('back online holds for a moment, then leaves (6.22, OF-02)', async ({ page, context }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Save X videos in two taps' })).toBeVisible();
    await context.setOffline(true);
    await expect(page.getByText("You're offline · Saves continue when you're back", { exact: true })).toBeVisible();
    await context.setOffline(false);
    const back = page.getByText('Back online', { exact: true });
    await expect(back).toBeVisible();
    await expectAnnounced(page, 'Back online.');
    await expect(back).toBeHidden({ timeout: 4000 });
  });

  test('a broken short link (8.2, t.co/broken)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pasteLink(page, 'https://t.co/broken');
    await expect(dock.getByRole('button', { name: 'Opening link…' })).toBeDisabled();
    const card = page.getByRole('heading', { name: /^This link doesn't work\./ });
    await expect(card).toContainText("The short link doesn't open anything on X. Try copying the post's link again.");
    await expect(dock.getByRole('button', { name: 'Try another link' })).toBeVisible();
    await expectAnnounced(page, "This link doesn't work. The short link doesn't open anything on X. Try copying the post's link again.");
  });

  test("a withheld post quotes X's words once, in curly quotes (8.3.6, m4105)", async ({ page }) => {
    // fromXText() returns the quote already in curly quotes and ErrorCard wraps it again: ““…””.
    test.fail(true, 'Defect: the From X quote is wrapped in curly quotes twice');
    await page.goto('/');
    await pasteLink(page, demoLink(4105));
    await expect(page.getByRole('heading', { name: /^Not available in your country\./ })).toBeVisible();
    await expect(page.getByText('FROM X', { exact: true })).toBeVisible();
    await expect(
      page.getByText('“This Post from @nasa has been withheld in Germany in response to a legal demand.”', { exact: true }),
    ).toBeVisible();
  });

  test('a slow resolve shows both hints, and speaks only the second (9.3, m5012)', async ({ page }) => {
    const dock = dockOf(page);
    await page.clock.install();
    await page.goto('/');
    await pasteLink(page, demoLink(5012));
    await expect(dock.getByRole('button', { name: 'Finding post…' })).toBeDisabled();

    await page.clock.fastForward(4100);
    await expect(dock.getByText('Still looking…', { exact: true })).toBeVisible();
    await page.clock.fastForward(3000);
    await expect(dock.getByText('Slow connection. Still trying…', { exact: true })).toBeVisible();
    await expect(page.getByText('This is taking longer than usual. Your connection might be slow.', { exact: true })).toBeVisible();
    await expectAnnounced(page, 'Slow connection. Still trying…');
    expect(await announcements(page)).not.toContain('Still looking…');

    await page.clock.fastForward(2000);
    await expect(dock.getByRole('button', { name: SAVE_VIDEO })).toBeVisible();
  });
});

test.describe('transfer errors', () => {
  test('after a failed save the link stays inside the field (6.2 Link Lift, row 24, m5005)', async ({ page }) => {
    // The Link Lift keeps the inline inset and size Reanimated's web entering animation measured, 35 px below the
    // field's top, so it hangs half outside the field in rows 24–25 and stays there after Dismiss.
    test.fail(true, 'Defect: the Link Lift is drawn below the field after a failed save');
    const dock = dockOf(page);
    await page.goto('/');
    await pasteLink(page, demoLink(5005));
    await dock.getByRole('button', { name: SAVE_VIDEO }).click();
    await expect(dock.getByRole('button', { name: 'Dismiss' })).toBeVisible({ timeout: 20_000 });
    await expect(dock.getByText('Not enough space', { exact: true })).toBeVisible();

    const field = inputOf(page);
    const title = dock.getByText('Post by @SpaceX', { exact: true });
    const link = dock.getByText('x.com/demo/status/5005', { exact: true });
    await expect.poll(async () => inside(await title.boundingBox(), await field.boundingBox())).toBe(true);
    await expect.poll(async () => inside(await link.boundingBox(), await field.boundingBox())).toBe(true);
  });
});

test.describe('cancel and Undo', () => {
  test('Cancel during a slow save offers Undo, which resumes where it paused (9.6, m5003)', async ({ page }) => {
    const dock = dockOf(page);
    await page.clock.install();
    await page.goto('/');
    await pasteLink(page, demoLink(5003));
    await page.clock.fastForward(4000);
    await dock.getByRole('button', { name: SAVE_VIDEO }).click();
    await expect(chargeOf(page, 'Downloading video')).toBeVisible();
    await page.clock.runFor(3000);
    const paused = await chargePercent(page);
    expect(paused).toBeGreaterThan(0);

    await dock.getByRole('button', { name: 'Cancel download' }).click();
    const undo = page.getByRole('button', { name: 'Undo cancel' });
    await expect(page.getByText('Download canceled', { exact: true })).toBeVisible();
    await expect(undo).toBeVisible();
    // The ready layout returns under the toast (9.6).
    await expect(dock.getByRole('button', { name: SAVE_VIDEO })).toBeVisible();
    await expectAnnounced(page, 'Download canceled. Undo available.');

    await undo.click();
    await expect(chargeOf(page, 'Downloading video')).toBeVisible();
    await expect(page.getByText('Restored', { exact: true })).toBeVisible();
    expect(await chargePercent(page)).toBeGreaterThanOrEqual(paused);
    await expectAnnounced(page, 'Download resumed');
  });

  test('an Undo left to expire commits the cancel (9.6, m5003)', async ({ page }) => {
    const dock = dockOf(page);
    await page.clock.install();
    await page.goto('/');
    await pasteLink(page, demoLink(5003));
    await page.clock.fastForward(4000);
    await dock.getByRole('button', { name: SAVE_VIDEO }).click();
    await expect(chargeOf(page, 'Downloading video')).toBeVisible();
    await page.clock.runFor(2000);
    await dock.getByRole('button', { name: 'Cancel download' }).click();
    await expect(page.getByRole('button', { name: 'Undo cancel' })).toBeVisible();

    // 5000 ms for one item (6.21).
    await page.clock.fastForward(5500);
    await expect(page.getByRole('button', { name: 'Undo cancel' })).toHaveCount(0);
    await expect(dock.getByRole('button', { name: SAVE_VIDEO })).toBeVisible();
    await expect(chargeOf(page, 'Downloading video')).toHaveCount(0);
    expect(await announcements(page)).not.toContain('Download resumed');
  });

  test('canceling a batch offers Undo for every unfinished item (8.10, m1013)', async ({ page }) => {
    // Defect (8.10, 9.6): Cancel downloads on a batch returns the Dock to ready but shows no Undo bar ("Canceled 4
    // items") and says nothing; a single video (m5003) gets its bar.
    test.fail(true, 'Defect: no Undo bar after canceling a batch');
    const dock = dockOf(page);
    await page.goto('/');
    await pasteLink(page, demoLink(1013));
    await dock.getByRole('button', { name: /^Save 4 videos, / }).click();
    await expect(chargeOf(page, 'Saving 4 items')).toBeVisible();
    await dock.getByRole('button', { name: 'Cancel downloads' }).click();
    await expect(dock.getByRole('button', { name: /^Save 4 videos, / })).toBeVisible();
    await expect(page.getByText('Canceled 4 items', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Undo cancel' })).toBeVisible();
  });
});

test.describe('share entry', () => {
  test('a share opens on the resolving post and its first save shows the privacy line (2.6, 6.17)', async ({ page }, testInfo) => {
    const side = sideOf(testInfo);
    const dock = dockOf(page);
    await page.goto(`/?shared=${encodeURIComponent(demoLink(1001))}&at=1&via=share`);

    // No idle frame (2.6): the first thing on screen is the resolve, never the first-run page.
    await expect(dock.getByRole('button', { name: 'Finding post…' })).toBeDisabled();
    await expect(page.getByRole('heading', { name: 'Save X videos in two taps' })).toHaveCount(0);

    const save = dock.getByRole('button', { name: SAVE_VIDEO });
    await expect(save).toBeVisible();
    await save.click();
    await expect(savedNoticeOf(page, side)).toBeVisible();
    await expect(page.getByText('Saved privately. No account, no tracking.', { exact: true })).toBeVisible();
    await expect(page.getByText("Next time, share straight from X. It's one tap.")).toHaveCount(0);
    // Android offers Back to X after a share with nothing else running (row 21); iOS has no such button (11.9).
    await expect(dock.getByRole('button', { name: side === 'android' ? 'Back to X' : 'Save another' })).toBeVisible();
  });

  test('shared text without a link shows No X link found (8.5, SV-78)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/?shared=hello%20world&at=1');
    const card = page.getByRole('heading', { name: /^No X link found\./ });
    await expect(card).toContainText("The shared text doesn't include a link to a post on X.");
    // The in-card secondary: the header's Help button carries the same name, without visible text.
    await expect(page.getByRole('button', { name: 'How to save from X' }).filter({ hasText: 'How to save from X' })).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Paste link' })).toBeVisible();
    await expect(inputOf(page)).toHaveValue('');
    await expectAnnounced(page, "No X link found. The shared text doesn't include a link to a post on X.");
  });
});
