/**
 * Save behavior on the web preview, with the mock engine (docs/DESIGN.md 6.12, 6.21, 7.2, 8.8, 12.2): the first
 * frame of a share, per-item retry, which notices speak, and the Undo bar of Cancel.
 *
 * Every test runs in the four projects (phone-light, phone-dark, android, android-dark). Controls are found by role
 * and accessible name (12.1); what a screen reader would hear is read back from the live region (12.2). `page.clock`
 * stands in for long waits.
 */
import { expect, test } from '@playwright/test';

import { announcements, chargeOf, demoLink, dockOf, expectAnnounced, pasteLink, recordAnnouncements } from './support/save';

const SAVE_VIDEO = /^Save video, about [\d.]+ megabytes$/;
const SAVE_4_VIDEOS = /^Save 4 videos, /;

test.beforeEach(async ({ page }) => {
  await recordAnnouncements(page);
});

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
});
