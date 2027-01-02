/**
 * The Save flow on the web preview, with the mock engine (docs/DESIGN.md 7.1, 8.12, 11.14, 12.1, 12.2, 12.5, 16.2).
 *
 * Every test runs in the four projects: phone-light and phone-dark show the iOS side (with the web's Paste link
 * fallback, 11.4), android and android-dark the Android side. Controls are found by role and accessible name (12.1);
 * what a screen reader would hear is read back from the live region (12.2). `page.clock` stands in for waits.
 *
 * A test marked `test.fail()` fails because of an app defect named next to it. Remove the mark once it's fixed.
 */
import { expect, type Locator, type Page } from '@playwright/test';

import {
  announcements,
  chargeOf,
  demoLink,
  dockOf,
  expectAnnounced,
  inputOf,
  passTime,
  passTimeUntil,
  pasteLink,
  pastePost,
  photosApp,
  recordAnnouncements,
  rowButtonOf,
  rowOf,
  type Side,
  sharedRoute,
  sideOf,
  test,
} from './support/save';

/** The mock video (m1001) is 1:54 long, and "148 megabytes" in 1080p. */
const VIDEO_1001 = 'Video, 1 minute 54 seconds';
const SAVE_VIDEO = /^Save video, [\d.]+ megabytes$/;

test.beforeEach(async ({ page }) => {
  await recordAnnouncements(page);
  await page.clock.install();
});

/** The first number before a "%" in the Charge: its left label. */
async function chargePercent(page: Page): Promise<number> {
  const text = await chargeOf(page, 'Downloading video').innerText();
  return Number(/(\d+)%/.exec(text)?.[1] ?? Number.NaN);
}

/** What a saved row shows: "Saved to Photos · 24 MB". The mock downloader picks the size, so only its form is known. */
function savedText(side: Side): RegExp {
  return new RegExp(`^Saved to ${photosApp(side)} · [\\d.]+ (KB|MB|GB)$`);
}

/** The background colors drawn by a Dock row: the element, its children and its ancestors inside the Dock. */
async function fillsAround(row: Locator): Promise<string[]> {
  return row.evaluate((element) => {
    const nodes = [element, ...Array.from(element.children)];
    for (let node = element.parentElement; node && node.getAttribute('role') !== 'toolbar'; node = node.parentElement) nodes.push(node);
    return nodes.map((node) => getComputedStyle(node).backgroundColor).filter((color) => color !== 'rgba(0, 0, 0, 0)');
  });
}

/** The header's connection status (6.22), by what it says. The web draws its label twice, once for screen readers. */
function statusPill(page: Page, label: 'Offline' | 'Back online'): Locator {
  return page.getByText(label, { exact: true }).first();
}

type Box = { x: number; y: number; width: number; height: number };

/** Whether the first box lies within the second's height, to the pixel. */
function inside(inner: Box | null, outer: Box | null): boolean {
  if (!inner || !outer) return false;
  return inner.y >= outer.y - 1 && inner.y + inner.height <= outer.y + outer.height + 1;
}

test.describe('the empty screen', () => {
  test('opens on an empty field and Paste link, with no list yet (7.1, SV-04, SV-06)', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'X Downloader', exact: true })).toBeVisible();
    await expect(inputOf(page)).toHaveAttribute('placeholder', 'Paste an X link');
    await expect(inputOf(page)).toHaveValue('');
    // Rows 2 and 4 (6.1): no Paste control on web, so both sides show Paste link (11.4, 11.14).
    await expect(dockOf(page).getByRole('button', { name: 'Paste link' })).toBeEnabled();
    await expect(page.getByRole('heading', { name: 'Downloads' })).toHaveCount(0);
  });

  test('the idle Dock shows no caption (10.2)', async ({ page }) => {
    await page.goto('/');
    // The button's label is all it says (drawn more than once, to measure it).
    await expect(dockOf(page)).toHaveText(/^(Paste link)+$/);
  });
});

test.describe('saving', () => {
  test('a pasted link resolves, saves and stays in the downloads list (m1001)', async ({ page }, testInfo) => {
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
    await expectAnnounced(page, /^Post ready\. SpaceX\. Save video, [\d.]+ megabytes\.$/);

    // The Charge (rows 14–16), with Cancel beside it and the input ready for the next link; the list takes the canvas.
    await save.click();
    await expect(chargeOf(page, 'Downloading video')).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Cancel download' })).toBeVisible();
    await expect(inputOf(page)).toHaveAttribute('placeholder', 'Paste the next link');
    await expect(page.getByRole('heading', { name: 'Downloads' })).toBeVisible();

    // Done (7.1): the row says where the video went and offers Share, and the Dock is ready for the next link.
    const row = rowOf(page, /^Video from SpaceX, Saved, [\d.]+ megabytes$/);
    await passTimeUntil(page, row);
    await expect(row.getByText(savedText(side))).toBeVisible();
    await expect(rowButtonOf(row, 'Share video')).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Paste link' })).toBeEnabled();
    await expect(inputOf(page)).toHaveValue('');
    await expectAnnounced(page, 'Downloading video');
    await expectAnnounced(page, `Saved to ${photosApp(side)}`);
  });

  test('progress milestones are spoken a few calm lines apart (12.5, m5003)', async ({ page }, testInfo) => {
    await page.goto('/');
    await pastePost(page, 5003);
    await dockOf(page).getByRole('button', { name: SAVE_VIDEO }).click();
    await expect(chargeOf(page, 'Downloading video')).toBeVisible();

    // The slow mock file takes about 26 s: the start line, then one milestone per 5 s at most (rule 1), then done.
    await passTimeUntil(page, rowOf(page, /^Video from SpaceX, Saved, /));
    const saved = `Saved to ${photosApp(sideOf(testInfo))}`;
    await expectAnnounced(page, saved);
    const said = await announcements(page);
    expect(said.slice(said.indexOf('Downloading video'))).toEqual(['Downloading video', '25 percent', '50 percent', '75 percent', saved]);
  });

  test('a GIF saves as a looping video, with no quality choice (row 9, m1003)', async ({ page }, testInfo) => {
    const side = sideOf(testInfo);
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 1003);

    const save = dock.getByRole('button', { name: 'Save GIF', exact: true });
    await expect(save).toBeVisible();
    await expect(dock.getByText(`Saves to ${photosApp(side)} as a looping video`, { exact: true })).toBeVisible();
    await expect(page.getByRole('img', { name: 'GIF', exact: true })).toBeVisible();
    await expect(dock.getByRole('button', { name: /^Quality/ })).toHaveCount(0);
    await expectAnnounced(page, 'Post ready. Dev Mood. Save GIF.');

    await save.click();
    const row = rowOf(page, /^GIF from Dev Mood, Saved, /);
    await passTimeUntil(page, row);
    await expect(row.getByText(savedText(side))).toBeVisible();
    await expect(rowButtonOf(row, 'Share GIF')).toBeVisible();
    await expectAnnounced(page, 'Downloading GIF');
    await expectAnnounced(page, `Saved to ${photosApp(side)}`);
  });

  test('one photo saves at full size, with no quality choice (row 10, m1011)', async ({ page }, testInfo) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 1011);
    await expect(dock.getByRole('button', { name: 'Save photo', exact: true })).toBeVisible();
    await expect(dock.getByText(`Full size · Saves to ${photosApp(sideOf(testInfo))}`, { exact: true })).toBeVisible();
    await expect(dock.getByRole('button', { name: /^Quality/ })).toHaveCount(0);
  });

  test('photos: both tiles start selected, one is deselected, the other saves (row 11, m1004)', async ({ page }, testInfo) => {
    const side = sideOf(testInfo);
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 1004);

    await expect(dock.getByRole('button', { name: 'Save 2 photos', exact: true })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /^Photo [12] of 2$/ })).toHaveCount(2);
    await expect(dock.getByRole('button', { name: /^Quality/ })).toHaveCount(0);

    await page.getByRole('checkbox', { name: 'Photo 2 of 2' }).click();
    const save = dock.getByRole('button', { name: 'Save photo', exact: true });
    await expect(save).toBeVisible();
    // A photo's size isn't known before it downloads, so the caption is the count alone.
    await expect(dock.getByText('1 of 2 selected', { exact: true })).toBeVisible();

    await save.click();
    const row = rowOf(page, /^Photo 1 of 2 from .+, Saved, /);
    await passTimeUntil(page, row);
    await expect(row.getByText(savedText(side))).toBeVisible();
    await expect(rowButtonOf(row, 'Share photo')).toBeVisible();
    await expect(rowOf(page, /^Photo 2 of 2 from /)).toHaveCount(0);
    await expectAnnounced(page, 'Downloading photo');
    await expectAnnounced(page, `Saved to ${photosApp(side)}`);
  });

  test('deselecting every tile disables the primary (row 12, m1004)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 1004);
    await page.getByRole('checkbox', { name: 'Photo 1 of 2' }).click();
    await page.getByRole('checkbox', { name: 'Photo 2 of 2' }).click();
    await expect(dock.getByRole('button', { name: 'Select items to save' })).toBeDisabled();
    await expect(dock.getByText('Tap items to choose what to save', { exact: true })).toBeVisible();
  });

  test('tiles and quality rows expose their checked state (12.1)', async ({ page }) => {
    // React Native Web 0.21 ignores `accessibilityState`; the `aria-checked` prop reaches the web and native alike.
    await page.goto('/');
    await pastePost(page, 1004);
    await expect(page.getByRole('checkbox', { name: 'Photo 1 of 2' })).toBeChecked();
    await pastePost(page, 1001);
    await dockOf(page).getByRole('button', { name: 'Quality: 1080p' }).click();
    await expect(page.getByRole('dialog').getByRole('radio', { name: /^1080p, best, / })).toBeChecked();
  });
});

test.describe('large text', () => {
  test('the field grows with the two lines of the link (6.2 Link Lift, 12.3, m5005)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 5005);
    const field = inputOf(page);
    await field.blur();
    const lines = [dock.getByText('Post by @SpaceX', { exact: true }), dock.getByText('x.com/demo/status/5005', { exact: true })];
    for (const line of lines) {
      // The preview has no text size of its own.
      await line.evaluate((element) => {
        element.style.fontSize = '26px';
        element.style.lineHeight = '36px';
      });
    }
    for (const line of lines) await expect.poll(async () => inside(await line.boundingBox(), await field.boundingBox())).toBe(true);
    // 8 above and below. It grows with an animation.
    await expect.poll(async () => (await field.boundingBox())?.height).toBe(2 * 36 + 16);
  });
});

test.describe('quality sheet', () => {
  test('picking a row only selects, then the sheet closes (6.14, QS-01)', async ({ page }, testInfo) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 1001);
    await dock.getByRole('button', { name: 'Quality: 1080p' }).click();

    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: 'Quality' })).toBeVisible();
    await expect(sheet.getByText('Video · 1:54', { exact: true })).toBeVisible();
    await expect(sheet.getByRole('radio')).toHaveCount(4);
    await expect(sheet.getByRole('radio', { name: /^1080p, best, [\d.]+ megabytes$/ })).toBeVisible();
    await expect(sheet.getByRole('radio', { name: /, data saver, / })).toHaveCount(1);

    await sheet.getByRole('radio', { name: /^720p, [\d.]+ megabytes$/ }).click();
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
    await pastePost(page, 1007);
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
    await pastePost(page, 4100);

    const card = page.getByRole('heading', { name: /^These posts are protected\./ });
    await expect(card).toBeVisible();
    await expect(card).toContainText("The author limits who can see their posts, so X Downloader can't get this one.");
    await expect(page.getByRole('button', { name: 'Open in X' })).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Try another link' })).toBeVisible();
    await expectAnnounced(
      page,
      "These posts are protected. The author limits who can see their posts, so X Downloader can't get this one.",
    );

    await dock.getByRole('button', { name: 'Try another link' }).click();
    await expect(card).toBeHidden();
    await expect(inputOf(page)).toHaveValue('');
    await expect(dock.getByRole('button', { name: 'Paste link' })).toBeEnabled();
  });

  test('a missing post offers only Try another link (8.2, m4040)', async ({ page }) => {
    await page.goto('/');
    await pastePost(page, 4040);
    const card = page.getByRole('heading', { name: /^This post doesn't exist anymore\./ });
    await expect(card).toContainText('It may have been deleted, or the link may be incomplete.');
    await expect(dockOf(page).getByRole('button', { name: 'Try another link' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open in X' })).toHaveCount(0);
    await expectAnnounced(page, "This post doesn't exist anymore. It may have been deleted, or the link may be incomplete.");
  });

  test('a post nobody finds while X itself could not be asked offers Retry first (8.2, m4041)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 4041);
    const card = page.getByRole('heading', { name: /^Couldn't find this post\./ });
    await expect(card).toBeVisible();
    await expectAnnounced(page, "Couldn't find this post. It may have been deleted, or X may be having trouble. Try again in a moment.");

    // Retry looks the post up again: the Dock says so, and the demo post still can't be found.
    await dock.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(dock.getByRole('button', { name: 'Finding post…' })).toBeVisible();
    await expect(card).toBeVisible();

    // The way on to another link is in the card.
    await page.getByRole('button', { name: 'Try another link' }).click();
    await expect(card).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Post link' })).toHaveValue('');
  });

  test('"X changed something" offers Retry, with the way to an update in the card (8.2, m5001)', async ({ page }) => {
    await page.goto('/');
    await pastePost(page, 5001);
    await expect(page.getByRole('heading', { name: /^X changed something on their side\./ })).toBeVisible();
    await expect(dockOf(page).getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Check for updates' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Known problems' })).toHaveCount(0);
  });

  test('a new link replaces an error (8.1, "Errors never trap")', async ({ page }, testInfo) => {
    await page.goto('/');
    await pastePost(page, 4040);
    await expect(page.getByRole('heading', { name: /^This post doesn't exist anymore\./ })).toBeVisible();
    await pastePost(page, 1001);
    await expect(dockOf(page).getByRole('button', { name: SAVE_VIDEO })).toBeVisible();
    await expect(page.getByRole('heading', { name: /^This post doesn't exist anymore\./ })).toHaveCount(0);
    await expect(dockOf(page).getByText(`Best quality · Saves to ${photosApp(sideOf(testInfo))}`, { exact: true })).toBeVisible();
  });

  test('a long rate limit counts down, then offers Retry (8.2, m4291)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 4291);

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
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 4290);

    const card = page.getByRole('heading', { name: /^X needs a short break\./ });
    const itself = 'X is limiting how often posts can load. X Downloader will try again by itself.';
    await expect(card).toContainText(itself);
    await expect(dock.getByRole('button', { name: 'Retry now', exact: true })).toHaveText(/^Retry now · 0:(30|2\d)$/);
    await expect(dock.getByText(/^Retrying in (30|2\d) s$/)).toBeVisible();
    await expectAnnounced(page, `X needs a short break. ${itself}`);

    // m4290 always answers with the limit: after 3 automatic retries in a row the card waits for a tap (8.2, 8.11).
    for (let retry = 1; retry <= 3; retry++) {
      await page.clock.fastForward(30_000);
      await expect(dock.getByRole('button', { name: 'Finding post…' })).toBeDisabled();
      await page.clock.fastForward(1000);
      // The card before it fades out first.
      await expect(card).toHaveCount(1);
      await expect(card).toContainText(retry < 3 ? itself : 'X is limiting how often posts can load. Try again in a few minutes.');
    }
    await page.clock.fastForward(31_000);
    await expect(dock.getByRole('button', { name: 'Retry', exact: true })).toBeEnabled();
    // The primary's hint counts down silently (8.2).
    expect((await announcements(page)).some((said) => said.startsWith('Tries again by itself'))).toBe(false);
  });

  test('offline: the screen says so, then the offline card, then a retry on reconnect (6.22, 7.8, 8.2)', async ({ page, context }) => {
    const dock = dockOf(page);
    const canPaste = page.getByText("You can still paste a link. X Downloader finds it when you're back online.", { exact: true });
    await page.goto('/');
    await expect(dock.getByRole('button', { name: 'Paste link' })).toBeEnabled();

    await context.setOffline(true);
    await expect(statusPill(page, 'Offline')).toBeVisible();
    await expect(canPaste).toBeVisible();
    await expectAnnounced(page, "You're offline. Saves continue when you're back.");

    await pasteLink(page, demoLink(1001));
    const card = page.getByRole('heading', { name: /^You're offline\./ });
    await expect(card).toContainText("X Downloader will find this post as soon as you're back online.");
    await expect(dock.getByText('Waiting for connection…', { exact: true })).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
    await expect(canPaste).toBeHidden();

    // The card retries by itself 500 ms after the connection returns (8.2).
    await context.setOffline(false);
    await expectAnnounced(page, 'Back online.');
    await expect(dock.getByRole('button', { name: SAVE_VIDEO })).toBeVisible();
    await expect(card).toHaveCount(0);
  });

  test('back online holds for a moment, then leaves (6.22, OF-02)', async ({ page, context }) => {
    await page.goto('/');
    await expect(dockOf(page).getByRole('button', { name: 'Paste link' })).toBeEnabled();
    await context.setOffline(true);
    await expect(statusPill(page, 'Offline')).toBeVisible();
    await context.setOffline(false);
    await expect(statusPill(page, 'Back online')).toBeVisible();
    await expect(statusPill(page, 'Offline')).toBeHidden();
    await expectAnnounced(page, 'Back online.');
    // Held 1500 ms.
    await page.clock.fastForward(1500);
    await expect(statusPill(page, 'Back online')).toBeHidden();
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
    // fromXText() returns the quote already in curly quotes, so ErrorCard shows it as is.
    await page.goto('/');
    await pastePost(page, 4105);
    await expect(page.getByRole('heading', { name: /^Not available in your country\./ })).toBeVisible();
    await expect(page.getByText('FROM X', { exact: true })).toBeVisible();
    await expect(
      page.getByText('“This Post from @nasa has been withheld in Germany in response to a legal demand.”', { exact: true }),
    ).toBeVisible();
  });

  test('a slow resolve shows both hints, and speaks only the second (9.3, m5012)', async ({ page }) => {
    const dock = dockOf(page);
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
  test("a failed save's notice sits on its red container (6.3, m5015)", async ({ page }, testInfo) => {
    await page.goto('/');
    await pastePost(page, 5015);
    await dockOf(page).getByRole('button', { name: SAVE_VIDEO }).click();
    const notice = dockOf(page).getByText("Couldn't start the download", { exact: true });
    await passTimeUntil(page, notice);
    // status.dangerContainer (3.1.2): #FDECEA light, #3A1715 dark.
    const container = testInfo.project.use.colorScheme === 'dark' ? 'rgb(58, 23, 21)' : 'rgb(253, 236, 234)';
    await expect.poll(() => fillsAround(notice)).toContain(container);
  });

  test('after a failed save the link stays inside the field (6.2 Link Lift, row 24, m5005)', async ({ page }) => {
    // On web, Reanimated's entering animations with initial values pin the element where it was measured, so the
    // Link Lift fades in there instead of rising (it used to hang half outside the field in rows 24–25).
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 5005);
    await dock.getByRole('button', { name: SAVE_VIDEO }).click();
    await passTimeUntil(page, dock.getByRole('button', { name: 'Dismiss' }));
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
    await page.goto('/');
    await pastePost(page, 5003);
    await dock.getByRole('button', { name: SAVE_VIDEO }).click();
    await expect(chargeOf(page, 'Downloading video')).toBeVisible();
    await passTime(page, 3000);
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
    // The toast, by its label: for a moment the live region says the same.
    await expect(page.getByLabel('Restored', { exact: true })).toBeVisible();
    expect(await chargePercent(page)).toBeGreaterThanOrEqual(paused);
    await expectAnnounced(page, 'Download resumed');
  });

  test('an Undo left to expire commits the cancel (9.6, m5003)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 5003);
    await dock.getByRole('button', { name: SAVE_VIDEO }).click();
    await expect(chargeOf(page, 'Downloading video')).toBeVisible();
    await passTime(page, 2000);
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
    // 8.10, 9.6: the batch is held item by item, and the reports in between must not read as a running batch.
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 1013);
    await dock.getByRole('button', { name: /^Save 4 videos, / }).click();
    await expect(chargeOf(page, 'Saving 4 items')).toBeVisible();
    await dock.getByRole('button', { name: 'Cancel downloads' }).click();
    await expect(dock.getByRole('button', { name: /^Save 4 videos, / })).toBeVisible();
    await expect(page.getByText('Canceled 4 items', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Undo cancel' })).toBeVisible();
  });
});

test.describe('share entry', () => {
  test('a share opens on the resolving post, and Android leads back to X once it is saved (2.6, 11.9)', async ({ page }, testInfo) => {
    const side = sideOf(testInfo);
    const dock = dockOf(page);
    await page.goto(sharedRoute(demoLink(1001)));

    // Nothing to tap first (2.6): the post is already on its way.
    await expect(dock.getByRole('button', { name: 'Finding post…' })).toBeDisabled();
    await expect(page.getByLabel('Loading post')).toBeVisible();

    await dock.getByRole('button', { name: SAVE_VIDEO }).click();
    await passTimeUntil(page, rowOf(page, /^Video from SpaceX, Saved, /));
    // Android offers Back to X after a share with nothing else running (row 21); iOS has no such button (11.9).
    await expect(dock.getByRole('button', { name: side === 'android' ? 'Back to X' : 'Paste link' })).toBeVisible();
    await expect(dock.getByRole('button', { name: side === 'android' ? 'Paste link' : 'Back to X' })).toHaveCount(0);
  });

  test('shared text without a link shows No X link found (8.5, SV-78)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/?shared=hello%20world&at=1');
    const card = page.getByRole('heading', { name: /^No X link found\./ });
    await expect(card).toContainText("The shared text doesn't include a link to a post on X.");
    // Paste link is the way on, and the only one: the card has no button of its own. The header always has How it works.
    await expect(dock.getByRole('button', { name: 'Paste link' })).toBeEnabled();
    await expect(dock.getByRole('button')).toHaveCount(1);
    await expect(page.getByRole('button')).toHaveCount(2);
    await expect(inputOf(page)).toHaveValue('');
    await expectAnnounced(page, "No X link found. The shared text doesn't include a link to a post on X.");
  });
});
