/**
 * The Save screenshot catalog (docs/DESIGN.md 16.3): every SV row marked W, the Save overlays (quality sheet, How to
 * save from X, the Undo bar, the OfflineBanner, the TransferPill and its sheet) and the crash screens, plus a few
 * unmarked Save rows a review needs (typing hints, already saved, batches, the sensitive cover).
 *
 * There are no `toHaveScreenshot` baselines yet: fonts differ between machines and CI. With `SAVE_SHOTS_DIR` set,
 * each test drives the mock engine to its state and writes `<SAVE_SHOTS_DIR>/<project>/<ID>.png` at 1× for a review
 * against the spec and the mockups; without it the catalog is skipped. Each capture waits for its state first, so a
 * missing state still fails the test, and the capture then shows what came instead.
 */
import { type BrowserContext, expect, type Page, test } from '@playwright/test';

import { chargeOf, demoLink, dockOf, inputOf, pasteLink, type Side, sideOf } from './support/save';

const DIR = process.env.SAVE_SHOTS_DIR;

test.skip(!DIR, 'Set SAVE_SHOTS_DIR to capture the Save screenshot catalog');
test.use({ deviceScaleFactor: 1 });

type Shot = {
  readonly id: string;
  readonly title: string;
  /** Captured on one side only (SV-04: the iOS fallback). */
  readonly only?: Side;
  /** Installs `page.clock` before the first load. */
  readonly clock?: boolean;
  /** Settings saved before the first load, as the settings store keeps them (src/core/settings.ts). */
  readonly settings?: Record<string, unknown>;
  /** An app defect keeps this state from showing: the test is expected to fail until it's fixed. */
  readonly defect?: string;
  /** Why this state can't be reached yet. */
  readonly pending?: string;
  readonly run: (page: Page, context: BrowserContext) => Promise<void>;
};

const SAVE_VIDEO = /^Save video, /;
/** The primaries a resolve error can leave in the Dock (8.2–8.5). */
const ERROR_PRIMARY = /^(Try another link|Retry|Retry now|Check for updates|Try again|Paste link)$/;

/** Lets entrances and cross-fades finish before a capture. */
async function settle(page: Page, ms = 700): Promise<void> {
  await page.waitForTimeout(ms);
}

async function ready(page: Page, id: number, primary: RegExp = SAVE_VIDEO): Promise<void> {
  await page.goto('/');
  await pasteLink(page, demoLink(id));
  await expect(dockOf(page).getByRole('button', { name: primary })).toBeVisible();
  await settle(page);
}

/** Pastes `id` and moves the clock on until its resolve error shows (some take 15 s, 8.11). */
async function failedResolve(page: Page, id: number): Promise<void> {
  await page.goto('/');
  await pasteLink(page, demoLink(id));
  const primary = dockOf(page).getByRole('button', { name: ERROR_PRIMARY });
  for (let step = 0; step < 10 && (await primary.count()) === 0; step++) await page.clock.fastForward(2000);
  await expect(primary).toBeVisible();
  await settle(page);
}

/** Saves `id` and waits for its transfer error or partial batch (rows 24–25: Dismiss sits beside the primary). */
async function failedTransfer(page: Page, id: number, primary: RegExp = SAVE_VIDEO): Promise<void> {
  await ready(page, id, primary);
  await dockOf(page).getByRole('button', { name: primary }).click();
  await expect(dockOf(page).getByRole('button', { name: 'Dismiss' })).toBeVisible({ timeout: 20_000 });
  await settle(page, 1000);
}

/** Stops the page's clock just after now. Its time runs ahead of this process's after a `fastForward()`. */
async function pauseClock(page: Page): Promise<void> {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 50);
}

/** Starts the slow save (m5003, 4 s to resolve, about 26 s to download) and stops the clock just after Save. */
async function slowSave(page: Page): Promise<void> {
  await page.goto('/');
  await pasteLink(page, demoLink(5003));
  await page.clock.fastForward(4000);
  const save = dockOf(page).getByRole('button', { name: SAVE_VIDEO });
  await expect(save).toBeVisible();
  await settle(page);
  await save.click();
  await pauseClock(page);
}

const RESOLVE_ERRORS: readonly [string, number][] = [
  ['SV-51', 4040],
  ['SV-52', 4100],
  ['SV-53', 4101],
  ['SV-54', 4102],
  ['SV-55', 4103],
  ['SV-56', 4104],
  ['SV-57', 4105],
  ['SV-58', 4106],
  ['SV-59', 4107],
  ['SV-60', 1009],
  ['SV-61', 4200],
  ['SV-62', 4201],
  ['SV-63', 4202],
  ['SV-64', 4203],
  ['SV-65', 4204],
  ['SV-66', 4205],
  ['SV-67', 4290],
  ['SV-68', 4291],
  ['SV-69', 5000],
  ['SV-70', 5001],
  ['SV-71', 5004],
  ['SV-72', 5010],
  ['SV-73', 5013],
  ['SV-74', 5014],
];

const TRANSFER_ERRORS: readonly [string, number, RegExp?][] = [
  ['SV-80', 5002],
  ['SV-81', 5015],
  ['SV-82', 5005],
  ['SV-83', 5006],
  ['SV-84', 5007],
  ['SV-85', 5008],
  ['SV-86', 5009, /^Save 4 videos, /],
  ['SV-87', 5016],
];

const SHOTS: Shot[] = [
  // --- Home -------------------------------------------------------------------------------------
  {
    id: 'SV-01',
    title: 'first run, empty clipboard',
    run: async (page) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Save X videos in two taps' })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'SV-04',
    title: 'iOS fallback without the Paste control',
    only: 'ios',
    run: async (page) => {
      await page.goto('/');
      await expect(dockOf(page).getByRole('button', { name: 'Paste link' })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'SV-05',
    title: 'idle with recents (seed 3)',
    run: async (page) => {
      await page.goto('/?seed=3');
      await expect(page.getByRole('heading', { name: 'Recent' })).toBeVisible();
      await settle(page, 1200);
    },
  },
  {
    id: 'SV-07',
    title: 'typing, detected (extra)',
    run: async (page) => {
      await page.goto('/');
      await inputOf(page).click();
      await page.keyboard.type('x.com/demo/status/1001');
      await expect(dockOf(page).getByText('Looks like an X post', { exact: true })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'SV-08',
    title: 'typing, near-miss hint (extra)',
    run: async (page) => {
      await page.goto('/');
      await inputOf(page).click();
      await page.keyboard.type('x.com/nasa');
      await expect(dockOf(page).getByText("That's a profile, not a post", { exact: true })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'SV-10',
    title: 'typing, not a link, after Go (extra)',
    run: async (page) => {
      await page.goto('/');
      await inputOf(page).click();
      await page.keyboard.type('hello');
      await page.keyboard.press('Enter');
      await expect(dockOf(page).getByText('Paste a link to a post on X', { exact: true })).toBeVisible();
      await settle(page);
    },
  },
  // --- Resolving --------------------------------------------------------------------------------
  {
    id: 'SV-12',
    title: 'resolving, skeleton (m5012 at 1 s)',
    clock: true,
    run: async (page) => {
      await page.goto('/');
      await pasteLink(page, demoLink(5012));
      await page.clock.fastForward(1000);
      await expect(page.getByLabel('Loading post')).toBeVisible();
      await settle(page, 500);
    },
  },
  {
    id: 'SV-13',
    title: 'resolving, still looking (m5012 at 4.5 s)',
    clock: true,
    run: async (page) => {
      await page.goto('/');
      await pasteLink(page, demoLink(5012));
      await page.clock.fastForward(4500);
      await expect(dockOf(page).getByText('Still looking…', { exact: true })).toBeVisible();
      await settle(page, 500);
    },
  },
  {
    id: 'SV-14',
    title: 'resolving, slow connection (m5012 at 7.5 s)',
    clock: true,
    run: async (page) => {
      await page.goto('/');
      await pasteLink(page, demoLink(5012));
      await page.clock.fastForward(4500);
      await page.clock.fastForward(3000);
      await expect(dockOf(page).getByText('Slow connection. Still trying…', { exact: true })).toBeVisible();
      await settle(page, 500);
    },
  },
  // --- Ready ------------------------------------------------------------------------------------
  { id: 'SV-17', title: 'ready, single video (m1001)', run: (page) => ready(page, 1001) },
  {
    id: 'SV-19',
    title: 'ready, already saved (extra)',
    run: async (page) => {
      await ready(page, 1001);
      await dockOf(page).getByRole('button', { name: SAVE_VIDEO }).click();
      await dockOf(page).getByRole('button', { name: 'Save another' }).click({ timeout: 15_000 });
      await pasteLink(page, demoLink(1001));
      await expect(dockOf(page).getByRole('button', { name: 'Already in your Library · Play' })).toBeVisible();
      await settle(page);
    },
  },
  { id: 'SV-20', title: 'ready, GIF (m1003)', run: (page) => ready(page, 1003, /^Save GIF$/) },
  { id: 'SV-22', title: 'ready, four videos (m1007)', run: (page) => ready(page, 1007, /^Save 4 videos, /) },
  {
    id: 'SV-23',
    title: 'ready, one deselected (m1007, tile 2)',
    run: async (page) => {
      await ready(page, 1007, /^Save 4 videos, /);
      await page.getByRole('checkbox', { name: /^Video 2 of 4, / }).click();
      await expect(dockOf(page).getByRole('button', { name: /^Save 3 videos, / })).toBeVisible();
      await settle(page);
    },
  },
  { id: 'SV-27', title: 'ready, mixed media (extra, m1005)', run: (page) => ready(page, 1005, /^Save 3 items/) },
  { id: 'SV-29', title: 'ready, two photos (extra, m1004)', run: (page) => ready(page, 1004, /^Save 2 photos$/) },
  { id: 'SV-31', title: 'ready, sensitive cover (extra, m1010)', run: (page) => ready(page, 1010) },
  { id: 'SV-32', title: 'ready, one item unavailable (extra, m1012)', run: (page) => ready(page, 1012) },
  // --- Active -----------------------------------------------------------------------------------
  {
    id: 'SV-35',
    title: 'starting, before the first byte (m5003)',
    clock: true,
    run: async (page) => {
      await slowSave(page);
      // m5003's first bytes come about 200 ms after Save; the paused clock holds them back while the fades finish.
      await page.clock.runFor(80);
      // The Charge draws each label twice: on the track and, inverted, on the fill.
      await expect(dockOf(page).getByText('Starting…', { exact: true }).first()).toBeVisible();
      await settle(page, 400);
      await expect(dockOf(page).getByText(/ of [\d.]+ MB$/)).toHaveCount(0);
    },
  },
  {
    id: 'SV-36',
    title: 'downloading (m5003, about 60%)',
    clock: true,
    run: async (page) => {
      await slowSave(page);
      await page.clock.runFor(16_000);
      await expect(chargeOf(page, 'Downloading video')).toBeVisible();
    },
  },
  {
    id: 'SV-37',
    title: 'stalled (m5011, 4 s into the stall)',
    clock: true,
    run: async (page) => {
      await ready(page, 5011);
      await dockOf(page).getByRole('button', { name: SAVE_VIDEO }).click();
      await pauseClock(page);
      // 30% arrives after about 0.6 s; the stall shows from 2 s to 6 s (row 15).
      await page.clock.runFor(4700);
      await expect(chargeOf(page, 'Downloading video')).toBeVisible();
    },
  },
  {
    id: 'SV-38',
    title: 'saving, clock paused at S (extra, m1001)',
    clock: true,
    run: async (page) => {
      await ready(page, 1001);
      await dockOf(page).getByRole('button', { name: SAVE_VIDEO }).click();
      await pauseClock(page);
      const saving = dockOf(page).getByText(/^Saving to (Photos|Gallery)…$/);
      for (let step = 0; step < 60 && (await saving.count()) === 0; step++) await page.clock.runFor(50);
      // The web preview's save takes 450 ms: at S + 300 the fill is full and the label has settled (6.10 Phase B).
      await page.clock.runFor(300);
      await expect(saving.first()).toBeVisible();
      await settle(page, 500);
    },
  },
  {
    id: 'SV-39',
    title: 'paused offline (m5003)',
    clock: true,
    run: async (page, context) => {
      await slowSave(page);
      await page.clock.runFor(10_000);
      await context.setOffline(true);
      await page.clock.runFor(1500);
      await expect(dockOf(page).getByText("You're offline", { exact: true })).toBeVisible();
    },
  },
  {
    id: 'SV-40',
    title: 'batch rings (extra, m1013)',
    run: async (page) => {
      await ready(page, 1013, /^Save 4 videos, /);
      await dockOf(page)
        .getByRole('button', { name: /^Save 4 videos, / })
        .click();
      await expect(chargeOf(page, 'Saving 4 items')).toBeVisible();
      await settle(page, 3000);
    },
  },
  {
    id: 'SV-41',
    title: 'cancel with Undo (m5003)',
    clock: true,
    run: async (page) => {
      await slowSave(page);
      await page.clock.runFor(6000);
      await page.clock.resume();
      await dockOf(page).getByRole('button', { name: 'Cancel download' }).click();
      await expect(page.getByRole('button', { name: 'Undo cancel' })).toBeVisible();
      await settle(page, 600);
    },
  },
  // --- Done -------------------------------------------------------------------------------------
  {
    id: 'SV-42',
    title: 'done (m1001)',
    run: async (page) => {
      await ready(page, 1001);
      await dockOf(page).getByRole('button', { name: SAVE_VIDEO }).click();
      await expect(dockOf(page).getByRole('button', { name: 'Save another' })).toBeVisible({ timeout: 15_000 });
      await settle(page, 1200);
    },
  },
  {
    id: 'SV-50',
    title: 'done, batch (extra, m1007)',
    run: async (page) => {
      await ready(page, 1007, /^Save 4 videos, /);
      await dockOf(page)
        .getByRole('button', { name: /^Save 4 videos, / })
        .click();
      await expect(dockOf(page).getByRole('button', { name: 'Save another' })).toBeVisible({ timeout: 20_000 });
      await settle(page, 1200);
    },
  },
  // --- Failed resolve (SV-51 to SV-74) and transfers (SV-80 to SV-87) ---------------------------
  ...RESOLVE_ERRORS.map(
    ([id, mock]): Shot => ({
      id,
      title: `failed resolve (m${mock})`,
      clock: true,
      // The screen-level crash screen shows instead: error-view.ts passes the plural a11y.dock.retryIn to t().
      defect: mock === 4290 ? 'Defect: a rate limit of 90 s or less crashes the Save screen (8.2)' : undefined,
      run: (page) => failedResolve(page, mock),
    }),
  ),
  {
    id: 'SV-75',
    title: 'short link that breaks (extra)',
    run: async (page) => {
      await page.goto('/');
      await pasteLink(page, 'https://t.co/broken');
      await expect(dockOf(page).getByRole('button', { name: 'Try another link' })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'SV-78',
    title: 'shared text with no link',
    run: async (page) => {
      await page.goto('/?shared=hello%20world&at=1');
      await expect(page.getByRole('heading', { name: /^No X link found\./ })).toBeVisible();
      await settle(page);
    },
  },
  ...TRANSFER_ERRORS.map(
    ([id, mock, primary]): Shot => ({
      id,
      title: `failed transfer or partial (m${mock})`,
      run: (page) => failedTransfer(page, mock, primary),
    }),
  ),
  // --- Overlays ---------------------------------------------------------------------------------
  {
    id: 'QS-01',
    title: 'quality sheet, pick (m1001)',
    run: async (page) => {
      await ready(page, 1001);
      await dockOf(page).getByRole('button', { name: 'Quality: 1080p' }).click();
      await expect(page.getByRole('dialog').getByRole('heading', { name: 'Quality' })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'QS-02',
    title: 'quality sheet, save (Ask every time)',
    settings: { quality: 'ask' },
    run: async (page) => {
      await ready(page, 1001, /^Choose quality$/);
      await dockOf(page).getByRole('button', { name: 'Choose quality' }).click();
      await expect(page.getByRole('dialog').getByRole('heading', { name: 'Quality' })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'QS-03',
    title: 'quality sheet, batch (m1007)',
    run: async (page) => {
      await ready(page, 1007, /^Save 4 videos, /);
      await dockOf(page).getByRole('button', { name: 'Quality: Best' }).click();
      await expect(page.getByRole('dialog').getByRole('heading', { name: 'Quality' })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'SH-02',
    title: 'How to save from X sheet',
    run: async (page) => {
      await page.goto('/');
      await page.getByRole('button', { name: 'How to save from X' }).click();
      await expect(page.getByRole('dialog').getByRole('heading', { name: 'How to save from X' })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'OF-01',
    title: 'offline banner',
    run: async (page, context) => {
      await page.goto('/?seed=2');
      await expect(page.getByRole('heading', { name: 'Recent' })).toBeVisible();
      await context.setOffline(true);
      await expect(page.getByText("You're offline · Saves continue when you're back", { exact: true })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'OF-02',
    title: 'back online',
    run: async (page, context) => {
      await page.goto('/?seed=2');
      await expect(page.getByRole('heading', { name: 'Recent' })).toBeVisible();
      await context.setOffline(true);
      await expect(page.getByText("You're offline · Saves continue when you're back", { exact: true })).toBeVisible();
      await settle(page, 400);
      await context.setOffline(false);
      await expect(page.getByText('Back online', { exact: true })).toBeVisible();
      await settle(page, 400);
    },
  },
  {
    id: 'TP-01',
    title: 'TransferPill on Save (m5003 saving, then m1003)',
    run: async (page) => {
      await page.goto('/');
      await pasteLink(page, demoLink(5003));
      await dockOf(page).getByRole('button', { name: SAVE_VIDEO }).click({ timeout: 10_000 });
      await expect(chargeOf(page, 'Downloading video')).toBeVisible();
      await pasteLink(page, demoLink(1003));
      await expect(page.getByRole('button', { name: /^Transfers: / })).toBeVisible();
      await expect(dockOf(page).getByRole('button', { name: 'Save GIF' })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'TR-01',
    title: 'TransferPill on Library (m5003)',
    pending: 'The Library is a placeholder until 15.4 step 10, so the pill has no list to sit on yet (6.20)',
    run: async (page) => {
      await page.goto('/');
      await pasteLink(page, demoLink(5003));
      await dockOf(page).getByRole('button', { name: SAVE_VIDEO }).click({ timeout: 10_000 });
      await expect(chargeOf(page, 'Downloading video')).toBeVisible();
      await page.getByRole('tab', { name: 'Library' }).click();
      await expect(page.getByRole('button', { name: /^Transfers: / })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'TR-09',
    title: 'transfers sheet, in progress (m1013)',
    run: async (page) => {
      await page.goto('/');
      await pasteLink(page, demoLink(1013));
      await dockOf(page)
        .getByRole('button', { name: /^Save 4 videos, / })
        .click({ timeout: 10_000 });
      await expect(chargeOf(page, 'Saving 4 items')).toBeVisible();
      await pasteLink(page, demoLink(1003));
      await page.getByRole('button', { name: /^Transfers: / }).click();
      await expect(page.getByRole('dialog').getByRole('heading', { name: 'Transfers' })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'CR-01',
    title: 'app-level crash',
    run: async (page) => {
      await page.goto('/?crash=app');
      await expect(page.getByRole('alert').filter({ hasText: 'X Video hit an unexpected problem.' })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'CR-02',
    title: 'screen-level crash (m9000)',
    run: async (page) => {
      await page.goto('/');
      await pasteLink(page, demoLink(9000));
      await expect(page.getByRole('alert').filter({ hasText: 'This screen hit an unexpected problem.' })).toBeVisible();
      await settle(page);
    },
  },
];

for (const shot of SHOTS) {
  test(`${shot.id} ${shot.title}`, async ({ page, context }, testInfo) => {
    test.skip(shot.only !== undefined && shot.only !== sideOf(testInfo), `${shot.id} is captured on the ${shot.only} side only`);
    test.fixme(shot.pending !== undefined, shot.pending);
    test.fail(shot.defect !== undefined, shot.defect);
    if (shot.settings) {
      const saved = JSON.stringify({ state: shot.settings, version: 1 });
      await page.addInitScript((value) => window.localStorage.setItem('xvideo.settings', value), saved);
    }
    if (shot.clock) await page.clock.install();
    let failure: unknown;
    try {
      await shot.run(page, context);
    } catch (error) {
      failure = error;
    }
    await page.screenshot({ path: `${DIR}/${testInfo.project.name}/${shot.id}.png` });
    if (failure !== undefined) throw failure;
  });
}
