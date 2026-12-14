/**
 * Save behavior on the web preview, with the mock engine (docs/DESIGN.md 3.2, 6.12, 6.16, 6.20, 6.21, 7.2, 7.9, 8.8,
 * 12.2): the first frame of a share, per-item retry, the large-text batch card, the TransferPill's figures, which
 * notices speak, and the Undo bars of Cancel and Clear finished.
 *
 * Every test runs in the four projects (phone-light, phone-dark, android, android-dark). Controls are found by role
 * and accessible name (12.1); what a screen reader would hear is read back from the live region (12.2). `page.clock`
 * stands in for long waits.
 */
import { expect, type Page, test } from '@playwright/test';

import {
  announcements,
  chargeOf,
  demoLink,
  dockOf,
  expectAnnounced,
  pasteLink,
  recordAnnouncements,
  savedNoticeOf,
  sideOf,
} from './support/save';

const SAVE_VIDEO = /^Save video, about [\d.]+ megabytes$/;
const SAVE_4_VIDEOS = /^Save 4 videos, /;

test.beforeEach(async ({ page }) => {
  await recordAnnouncements(page);
});

/**
 * React Native Web always reports font scale 1, so the large-text layouts (3.2) never show on web. This serves the
 * bundle with its Dimensions at 1.5 instead; the text itself doesn't grow. Call it before `page.goto()`.
 */
async function atFontScale15(page: Page): Promise<() => boolean> {
  let patched = false;
  await page.route('**/_expo/static/js/web/entry-*.js', async (route) => {
    const response = await route.fetch();
    const source = await response.text();
    const body = source.replaceAll('fontScale:1,height', 'fontScale:1.5,height');
    patched ||= body !== source;
    await route.fulfill({ response, body });
  });
  return () => patched;
}

/** Records the TransferPill's text as it changes, from now on: "Saving 4 items · 46%", then "Saved 4 items" (6.20). */
async function watchPill(page: Page): Promise<void> {
  await page.evaluate(() => {
    const texts: string[] = [];
    Object.assign(window, { __pill: texts });
    const pill = /^(Saving (video|GIF|photo|\d+ items) · \d+%|Saved (video|GIF|photo|\d+ items))$/;
    setInterval(() => {
      const buttons = Array.from(document.querySelectorAll('button, [role="button"]'));
      const text = buttons.map((button) => button.textContent ?? '').find((candidate) => pill.test(candidate));
      if (text && texts.at(-1) !== text) texts.push(text);
    }, 20);
  });
}

async function pillTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as Window & { __pill?: string[] }).__pill ?? []);
}

test.describe('a share', () => {
  test('a cold share draws the skeleton first, never the first-run page (7.2, m1001)', async ({ page }) => {
    await page.addInitScript(() => {
      const seen: string[] = [];
      Object.assign(window, { __canvas: seen });
      const note = (what: string) => {
        if (seen.at(-1) !== what) seen.push(what);
      };
      new MutationObserver(() => {
        if (document.querySelector('[aria-label="Loading post"]')) note('skeleton');
        if (document.body?.textContent?.includes('Save X videos in two taps')) note('onboarding');
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    await page.goto(`/?shared=${encodeURIComponent(demoLink(1001))}&at=1&via=share`);
    await expect(dockOf(page).getByRole('button', { name: SAVE_VIDEO })).toBeVisible();
    const seen = await page.evaluate(() => (window as Window & { __canvas?: string[] }).__canvas ?? []);
    expect(seen[0]).toBe('skeleton');
    expect(seen).not.toContain('onboarding');
  });
});

test.describe('per-item retry', () => {
  test('a failed tile runs that item again, alone (6.12, 8.8, m5009)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pasteLink(page, demoLink(5009));
    await dock.getByRole('button', { name: SAVE_4_VIDEOS }).click({ timeout: 10_000 });
    const failed = page.getByRole('button', { name: /^Video 3 of 4, / });
    await expect(failed).toBeVisible({ timeout: 20_000 });
    await expect(dock.getByRole('button', { name: 'Retry 1 item' })).toBeVisible();
    for (const index of [1, 2, 4]) await expect(page.getByRole('checkbox', { name: new RegExp(`^Video ${index} of 4, `) })).toBeVisible();

    await failed.click();
    // The batch runs again, then stops on the same item: the saved three stay saved.
    await expect(chargeOf(page, 'Saving 4 items')).toBeVisible();
    await expect(dock.getByRole('button', { name: 'Retry 1 item' })).toBeVisible({ timeout: 20_000 });
    await expect(dock.getByText("Saved 3 of 4 · 1 couldn't download", { exact: true })).toBeVisible();
    await expect(failed).toBeVisible();
    for (const index of [1, 2, 4]) await expect(page.getByRole('checkbox', { name: new RegExp(`^Video ${index} of 4, `) })).toBeVisible();
  });

  test('at font scale 1.5 the batch is a DownloadCard, whose Retry runs that item again (3.2, 6.16, m5009)', async ({ page }) => {
    const patched = await atFontScale15(page);
    const dock = dockOf(page);
    await page.goto('/');
    expect(patched()).toBe(true);
    await pasteLink(page, demoLink(5009));
    await dock.getByRole('button', { name: SAVE_4_VIDEOS }).click({ timeout: 10_000 });
    await expect(page.getByRole('heading', { name: /^Saving 4 items from at kaiflies, \d+ percent$/ })).toBeVisible();

    const retry = page.getByRole('button', { name: 'Retry video 3' });
    await expect(retry).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Saved', { exact: true })).toHaveCount(3);
    await expect(page.getByText('Failed', { exact: true })).toHaveCount(1);
    // The card's list rows leave the transfer to the DownloadCard: none of them turns into a retry.
    await expect(page.getByRole('button', { name: /^Video 3 of 4, / })).toHaveCount(0);

    await retry.click();
    await expect(chargeOf(page, 'Saving 4 items')).toBeVisible();
    await expect(retry).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Saved', { exact: true })).toHaveCount(3);
  });
});

test.describe('TransferPill', () => {
  test('keeps the batch count and never moves backward (6.20, m1007)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pasteLink(page, demoLink(1007));
    await dock.getByRole('button', { name: SAVE_4_VIDEOS }).click({ timeout: 10_000 });
    await expect(chargeOf(page, 'Saving 4 items')).toBeVisible();
    await watchPill(page);
    // A new link takes Save: the batch goes on in the pill.
    await pasteLink(page, demoLink(1003));
    await expect(page.getByRole('button', { name: /^Transfers: saving 4 items, / })).toBeVisible();
    await expect.poll(async () => (await pillTexts(page)).at(-1), { timeout: 30_000 }).toBe('Saved 4 items');

    const saving = (await pillTexts(page)).flatMap((text) => {
      const match = /^Saving (\d+) items · (\d+)%$/.exec(text);
      return match ? [{ count: Number(match[1]), percent: Number(match[2]) }] : [];
    });
    expect(saving.length).toBeGreaterThan(1);
    for (const shown of saving) expect(shown.count).toBe(4);
    for (const [index, shown] of saving.entries()) if (index > 0) expect(shown.percent).toBeGreaterThanOrEqual(saving[index - 1].percent);
  });

  test('says nothing after Save another: Save already showed the done (6.20, m1001)', async ({ page }, testInfo) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pasteLink(page, demoLink(1001));
    await dock.getByRole('button', { name: SAVE_VIDEO }).click({ timeout: 10_000 });
    await expect(savedNoticeOf(page, sideOf(testInfo))).toBeVisible();
    await watchPill(page);
    await dock.getByRole('button', { name: 'Save another' }).click();
    // The pill would hold a Saved line for 2500 ms.
    await page.waitForTimeout(3000);
    expect(await pillTexts(page)).toEqual([]);
    await expect(page.getByText('Saved video', { exact: true })).toHaveCount(0);
  });
});

test.describe('notices', () => {
  test('a transfer notice is announced once while Save is in front (12.2, m5002)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pasteLink(page, demoLink(5002));
    await dock.getByRole('button', { name: SAVE_VIDEO }).click({ timeout: 10_000 });
    await expect(dock.getByText(/^Download stopped at \d+%$/)).toBeVisible({ timeout: 20_000 });
    await expectAnnounced(page, /^Download stopped at \d+%\. The connection to X dropped\.$/);
  });

  test('a notice that appears while another tab is in front is never announced (12.2, m5002)', async ({ page }) => {
    const dock = dockOf(page);
    await page.clock.install();
    await page.goto('/');
    await pasteLink(page, demoLink(5002));
    await page.clock.fastForward(2000);
    await dock.getByRole('button', { name: SAVE_VIDEO }).click();
    await expect(chargeOf(page, 'Downloading video')).toBeVisible();
    await page.getByRole('tab', { name: 'Library' }).click();
    await page.clock.runFor(5000);

    await page.getByRole('tab', { name: 'Save' }).click();
    await expect(dock.getByText(/^Download stopped at \d+%$/)).toBeVisible();
    await page.clock.runFor(2000);
    expect((await announcements(page)).filter((text) => text.startsWith('Download stopped'))).toEqual([]);
  });
});

test.describe('Undo bars', () => {
  test('holding the bar holds the cancel window (6.21, 9.6, m5003)', async ({ page }) => {
    const dock = dockOf(page);
    await page.clock.install();
    await page.goto('/');
    await pasteLink(page, demoLink(5003));
    await page.clock.fastForward(4000);
    await dock.getByRole('button', { name: SAVE_VIDEO }).click();
    await expect(chargeOf(page, 'Downloading video')).toBeVisible();
    await page.clock.runFor(2000);
    await dock.getByRole('button', { name: 'Cancel download' }).click();
    const undo = page.getByRole('button', { name: 'Undo cancel' });
    await expect(undo).toBeVisible();

    // Held well past its 5000 ms, by the message rather than the Undo.
    const box = await page.getByText('Download canceled', { exact: true }).boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2);
    await page.mouse.down();
    await page.clock.runFor(8000);
    await expect(undo).toBeVisible();
    // Keyboard focus on Undo holds it too (6.21), so letting go starts no clock before Undo runs.
    await undo.focus();
    await page.mouse.up();

    // The window was held with the bar: Undo still resumes the download.
    await page.keyboard.press('Enter');
    await expect(chargeOf(page, 'Downloading video')).toBeVisible();
    await expectAnnounced(page, 'Download resumed');
  });

  test('Clear finished offers Undo, and a newer bar replaces it (7.9, 6.21, 4.3)', async ({ page }, testInfo) => {
    const dock = dockOf(page);
    await page.goto('/');
    // A finished batch, then a slow one that keeps the pill up.
    await pasteLink(page, demoLink(1001));
    await dock.getByRole('button', { name: SAVE_VIDEO }).click({ timeout: 10_000 });
    await expect(savedNoticeOf(page, sideOf(testInfo))).toBeVisible();
    await pasteLink(page, demoLink(1013));
    await dock.getByRole('button', { name: SAVE_4_VIDEOS }).click({ timeout: 10_000 });
    await expect(chargeOf(page, 'Saving 4 items')).toBeVisible();
    await pasteLink(page, demoLink(1003));
    await page.getByRole('button', { name: /^Transfers: / }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: 'Transfers' })).toBeVisible();

    const finished = sheet.getByText(/^1 item · /);
    const clear = sheet.getByRole('button', { name: 'Clear finished' });
    await expect(finished).toBeVisible();
    await clear.click();
    await expect(sheet.getByText('Finished transfers cleared', { exact: true })).toBeVisible();
    await expect(finished).toHaveCount(0);
    await sheet.getByRole('button', { name: 'Undo clear' }).click();
    await expect(sheet.getByText('Restored', { exact: true })).toBeVisible();
    await expect(finished).toBeVisible();

    // Cleared again, then Cancel all: the cancel's bar takes the clear's place, and the clear commits.
    await clear.click();
    await expect(sheet.getByRole('button', { name: 'Undo clear' })).toBeVisible();
    await sheet.getByRole('button', { name: 'Cancel all' }).click();
    await expect(sheet.getByText('Canceled 4 items', { exact: true })).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Undo clear' })).toHaveCount(0);
    await expect(sheet.getByText('Finished transfers cleared', { exact: true })).toHaveCount(0);
    await expect(finished).toHaveCount(0);
  });
});
