/**
 * Save behavior on the web preview, with the mock engine (docs/DESIGN.md 6.21, 6.22, 7.1, 7.2, 8.8, 9.6, 12.2): the
 * first frame of a share, the downloads list, a second link while a save runs, per-item retry, posts of text only,
 * which notices speak, and the Undo bars.
 *
 * Every test runs in the four projects (phone-light, phone-dark, android, android-dark). Controls are found by role
 * and accessible name (12.1); what a screen reader would hear is read back from the live region (12.2). `page.clock`
 * stands in for waits.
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
  pastePost,
  photosApp,
  recordAnnouncements,
  rowButtonOf,
  rowOf,
  sharedRoute,
  sideOf,
  test,
} from './support/save';

const SAVE_VIDEO = /^Save video, [\d.]+ megabytes$/;
const SAVE_4_VIDEOS = /^Save 4 videos, /;
/** Every row of the downloads list says what it is and who posted it. */
const ANY_ROW = /^(Video|GIF|Photo)\b.* from .+, /;

test.beforeEach(async ({ page }) => {
  await recordAnnouncements(page);
  await page.clock.install();
});

/** Pastes the link of m1003 and saves its GIF to the end: its saved row. */
async function saveGif(page: Page): Promise<Locator> {
  await pastePost(page, 1003);
  await dockOf(page).getByRole('button', { name: 'Save GIF', exact: true }).click();
  const row = rowOf(page, /^GIF from Dev Mood, Saved, /);
  await passTimeUntil(page, row);
  return row;
}

/** Puts another app in front, or this one back: on the web, the app's state is the page's visibility. */
async function switchApp(page: Page, visibility: 'hidden' | 'visible'): Promise<void> {
  await page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
    document.dispatchEvent(new Event('visibilitychange'));
  }, visibility);
}

test.describe('a share', () => {
  test('a cold share draws the skeleton first, never the empty screen (7.2, m1001)', async ({ page }) => {
    await page.addInitScript(() => {
      const seen: string[] = [];
      Object.assign(window, { __canvas: seen });
      const note = (what: string) => {
        if (seen.at(-1) !== what) seen.push(what);
      };
      new MutationObserver(() => {
        if (document.querySelector('[aria-label="Loading post"]')) note('skeleton');
        if (document.querySelector('[role="toolbar"] [aria-label="Paste link"]')) note('empty screen');
      }).observe(document, { subtree: true, childList: true, characterData: true });
    });
    await page.goto(sharedRoute(demoLink(1001)));
    await expect(dockOf(page).getByRole('button', { name: SAVE_VIDEO })).toBeVisible();
    const seen = await page.evaluate(() => (window as Window & { __canvas?: string[] }).__canvas ?? []);
    expect(seen).toEqual(['skeleton']);
  });
});

test.describe('downloads list', () => {
  test('each save joins the list on top, and its Share finds the file (7.1, m1001 and m1003)', async ({ page, context }, testInfo) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 1001);
    await dock.getByRole('button', { name: SAVE_VIDEO }).click();
    await passTimeUntil(page, rowOf(page, /^Video from SpaceX, Saved, /));

    // The Dock is ready for the next link once its finish has played (4.3): Paste link takes it from the clipboard.
    await passTime(page, 1000);
    await page.evaluate((link) => navigator.clipboard.writeText(link), demoLink(1003));
    await dock.getByRole('button', { name: 'Paste link' }).click();
    await dock.getByRole('button', { name: 'Save GIF', exact: true }).click();
    await passTimeUntil(page, rowOf(page, /^GIF from Dev Mood, Saved, /));

    const rows = rowOf(page, ANY_ROW);
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toHaveAttribute('aria-label', /^GIF from Dev Mood, Saved, [\d.]+ kilobytes$/);
    await expect(rows.nth(1)).toHaveAttribute('aria-label', /^Video from SpaceX, Saved, [\d.]+ megabytes$/);

    // Both files are still there, or Share would say it can't find them. (The preview has no share sheet for a file,
    // and no menu to send the post's text with it: src/features/downloads/__tests__/actions.test.ts covers those.)
    await rowButtonOf(rows.nth(0), 'Share GIF').click();
    await rowButtonOf(rows.nth(1), 'Share video').click();
    await passTime(page, 1000);
    expect(await announcements(page)).not.toContain(`Can't find it in ${photosApp(sideOf(testInfo))}`);
  });

  test('a long press takes a saved row off the list, and Undo puts it back (7.1, 6.21, m1003)', async ({ page }) => {
    await page.goto('/');
    const row = await saveGif(page);

    // On the thumbnail: the link beside it opens the post.
    await row.click({ delay: 600, position: { x: 30, y: 30 } });
    await expect(row).toHaveCount(0);
    await expect(page.getByText('Removed from the list', { exact: true })).toBeVisible();
    await expectAnnounced(page, 'Removed from the list. Undo available.');

    await page.getByRole('button', { name: 'Undo remove' }).click();
    await expect(row).toBeVisible();
    await expect(rowButtonOf(row, 'Share GIF')).toBeVisible();
  });

  test('Clear empties the list, for good once its Undo ends (7.1, 6.21, m1003)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 1003);
    await dock.getByRole('button', { name: 'Save GIF', exact: true }).click();
    const row = rowOf(page, /^GIF from Dev Mood, /);
    await expect(row).toBeVisible();
    // Nothing to clear while it downloads.
    const clear = page.getByRole('button', { name: 'Clear downloads', exact: true });
    await expect(clear).toHaveCount(0);
    await passTimeUntil(page, clear);

    await clear.click();
    await expect(row).toHaveCount(0);
    await expect(page.getByText('List cleared', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Undo clear' }).click();
    await expect(row).toBeVisible();

    // 8000 ms for a bulk action (6.21).
    await clear.click();
    await expect(page.getByRole('button', { name: 'Undo clear' })).toBeVisible();
    await page.clock.fastForward(8500);
    await expect(page.getByRole('button', { name: 'Undo clear' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Downloads' })).toHaveCount(0);
    await expect(dock.getByRole('button', { name: 'Paste link' })).toBeEnabled();
  });

  test('a second link saves while the first save goes on in its row (7.1, 9.6, m5003 and m1003)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 5003);
    await dock.getByRole('button', { name: SAVE_VIDEO }).click();
    const video = rowOf(page, /^Video from SpaceX, /);
    await expect(video).toHaveAttribute('aria-label', /, \d+ percent$/);

    // The next link takes the Dock and the screen; the video's row goes on under the GIF's.
    await saveGif(page);
    const rows = rowOf(page, ANY_ROW);
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toHaveAttribute('aria-label', /^GIF from Dev Mood, Saved, /);
    await expect(rows.nth(1)).toHaveAttribute('aria-label', /^Video from SpaceX, \d+ percent$/);
    await expect(dock.getByRole('button', { name: 'Paste link' })).toBeEnabled();

    // The row's own Cancel holds the video for the Undo, which goes on from there.
    await rowButtonOf(video, 'Cancel download').click();
    await expect(video).toHaveCount(0);
    await expectAnnounced(page, 'Download canceled. Undo available.');
    await page.getByRole('button', { name: 'Undo cancel' }).click();
    await expect(video).toHaveAttribute('aria-label', /, \d+ percent$/);

    // It ends without the Dock: the row says so, and it's announced by its kind (12.2).
    await passTimeUntil(page, rowButtonOf(video, 'Share video'));
    await expect(video).toHaveAttribute('aria-label', /, Saved, [\d.]+ megabytes$/);
    await expectAnnounced(page, 'Saved video');
  });

  test('a sensitive post stays blurred in the list, also after Show (6.9, m1010)', async ({ page }) => {
    await page.goto('/');
    await pastePost(page, 1010);
    await page.getByRole('button', { name: /^Sensitive content\./ }).click();
    await dockOf(page).getByRole('button', { name: SAVE_VIDEO }).click();
    const row = rowOf(page, /^Video from .+, Saved, /);
    await passTimeUntil(page, row);
    await expect(row.locator('..').locator('img').first()).toHaveCSS('filter', /blur/);
  });

  test("a photo's bar starts short when its size comes in (6.15, m1004)", async ({ page }) => {
    await page.goto('/');
    await pastePost(page, 1004);
    await page.clock.pauseAt(new Date(Date.now() + 60_000));
    await dockOf(page).getByRole('button', { name: 'Save 2 photos', exact: true }).click();
    const card = rowOf(page, /^Photo 1 of 2 from /).locator('..');
    await expect(card).toBeVisible();

    // One frame at a time: how much of the track is filled, and the percent beside it once the size is known.
    const frames: { filled: number; percent?: number }[] = [];
    for (let frame = 0; frame < 60; frame++) {
      await page.clock.runFor(16);
      frames.push(
        await card.evaluate((row) => {
          const track = [...row.querySelectorAll('div')].find((div) => div.clientHeight === 4 && div.childElementCount === 1);
          const [bar, fill] = [track, track?.firstElementChild].map((part) => part?.getBoundingClientRect());
          const percent = /(\d+)%/.exec(row.textContent ?? '')?.[1];
          const filled = bar && fill ? (Math.min(bar.right, fill.right) - Math.max(bar.left, fill.left)) / bar.width : 0;
          return { filled: Math.max(0, filled), percent: percent === undefined ? undefined : Number(percent) };
        }),
      );
    }
    expect(frames.some((frame) => frame.percent === undefined && frame.filled > 0)).toBe(true);
    expect(frames.some((frame) => (frame.percent ?? 0) > 10)).toBe(true);
    for (const { filled, percent } of frames) expect(filled).toBeLessThan(percent === undefined ? 0.31 : percent / 100 + 0.02);
  });
});

test.describe('per-item retry', () => {
  test('a failed item runs again from its row, alone (7.1, 8.8, m5009)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 5009);
    await dock.getByRole('button', { name: SAVE_4_VIDEOS }).click();
    const retryAll = dock.getByRole('button', { name: 'Retry 1 item' });
    await passTimeUntil(page, retryAll);
    const failed = rowOf(page, /^Video 3 of 4 from .+, Failed$/);
    const saved = rowOf(page, /^Video [124] of 4 from .+, Saved, /);
    await expect(failed).toBeVisible();
    await expect(saved).toHaveCount(3);

    await rowButtonOf(failed, 'Retry video 3').click();
    // The batch runs again, then stops on the same item: the saved three stay saved.
    await expect(chargeOf(page, 'Saving 4 items')).toBeVisible();
    await expect(rowOf(page, /^Video 3 of 4 from .+, \d+ percent$/)).toBeVisible();
    await expect(saved).toHaveCount(3);
    await passTimeUntil(page, retryAll);
    await expect(dock.getByText("Saved 3 of 4 · 1 couldn't download", { exact: true })).toBeVisible();
    await expect(failed).toBeVisible();
    await expect(saved).toHaveCount(3);
  });
});

test.describe('text-only posts', () => {
  test('a post without media offers its text: Copy text and Share text (row 26, m4200)', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    // Stands in for the browser's share sheet, which a test browser doesn't have.
    await page.addInitScript(() => {
      const shared: ShareData[] = [];
      Object.assign(window, { __shared: shared });
      Object.defineProperty(navigator, 'share', { configurable: true, value: async (data: ShareData) => void shared.push(data) });
    });
    const dock = dockOf(page);
    const text = 'Thoughts on the new release? Honestly the best update in years. What do you all think?';
    await page.goto('/');
    await pastePost(page, 4200);

    const copy = dock.getByRole('button', { name: 'Copy text' });
    await expect(copy).toBeVisible();
    await expect(dock.getByText('Text only · Copies to your clipboard', { exact: true })).toBeVisible();
    await expect(dock.getByRole('button', { name: /^Save/ })).toHaveCount(0);
    await expectAnnounced(page, 'Post ready. Sam Rivera. Copy text.');

    await copy.click();
    await expectAnnounced(page, 'Text copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);

    await dock.getByRole('button', { name: 'Share text' }).click();
    await expect.poll(() => page.evaluate(() => (window as Window & { __shared?: ShareData[] }).__shared)).toEqual([{ text }]);
    // It stays ready: copying or sharing the text isn't a save.
    await expect(copy).toBeVisible();
    await expect(inputOf(page)).toHaveValue(demoLink(4200));
  });
});

test.describe('notices', () => {
  test('a transfer notice is announced once while Save is in front (12.2, m5002)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 5002);
    await dock.getByRole('button', { name: SAVE_VIDEO }).click();
    const title = dock.getByText(/^Download stopped at \d+%$/);
    await passTimeUntil(page, title);
    const notice = /^Download stopped at \d+%\. The connection dropped\.$/;
    await expectAnnounced(page, notice);

    // It stays in the Dock without being said again.
    await passTime(page, 5000);
    await expect(title).toBeVisible();
    expect((await announcements(page)).filter((said) => notice.test(said))).toHaveLength(1);
  });

  test('a notice that appears while another app is in front is never announced (12.2, m5002)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 5002);
    await dock.getByRole('button', { name: SAVE_VIDEO }).click();
    await expect(chargeOf(page, 'Downloading video')).toBeVisible();
    await switchApp(page, 'hidden');
    const title = dock.getByText(/^Download stopped at \d+%$/);
    await passTimeUntil(page, title);

    await switchApp(page, 'visible');
    await passTime(page, 2000);
    await expect(title).toBeVisible();
    expect((await announcements(page)).filter((said) => said.startsWith('Download stopped'))).toEqual([]);
  });

  test('going offline behind the quality sheet shows in the header, unannounced (6.22, 12.2, m1001)', async ({ page, context }) => {
    await page.goto('/');
    await pastePost(page, 1001);
    await dockOf(page).getByRole('button', { name: 'Quality: 1080p' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await context.setOffline(true);
    await expect(page.getByText('Offline', { exact: true }).first()).toBeVisible();

    // Closing the sheet doesn't say it late either: the next thing said is the connection's return.
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await context.setOffline(false);
    await expectAnnounced(page, 'Back online.');
    expect((await announcements(page)).filter((said) => said.startsWith("You're offline"))).toEqual([]);
  });
});

test.describe('Undo bars', () => {
  test('holding the bar holds the cancel window (6.21, 9.6, m5003)', async ({ page }) => {
    const dock = dockOf(page);
    await page.goto('/');
    await pastePost(page, 5003);
    await dock.getByRole('button', { name: SAVE_VIDEO }).click();
    await expect(chargeOf(page, 'Downloading video')).toBeVisible();
    await passTime(page, 2000);
    await dock.getByRole('button', { name: 'Cancel download' }).click();
    const undo = page.getByRole('button', { name: 'Undo cancel' });
    await expect(undo).toBeVisible();

    // Held well past its 5000 ms, by the message rather than the Undo. (`hover()` waits for the bar to be in place: the
    // list it replaces fades out over it.)
    await page.getByText('Download canceled', { exact: true }).hover();
    await page.mouse.down();
    await passTime(page, 8000);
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
