/**
 * The screenshot catalog (docs/DESIGN.md 16.3): every row marked W, which is every state of the app's one screen the
 * web preview can reach, with its tour, quality sheet, toasts, offline status and crash screens. Light and dark, iPhone
 * and Android come from the four projects (11.14).
 *
 * There are no `toHaveScreenshot` baselines: fonts differ between machines and CI. With `SAVE_SHOTS_DIR` set, each
 * test drives the mock engine to its state and writes `<SAVE_SHOTS_DIR>/<project>/<ID>.png` (at 1×, or at
 * `SAVE_SHOTS_SCALE`) for a review against the spec; without it the catalog is skipped. Each capture waits for its
 * state first, so a missing state still fails the test, and the capture then shows what came instead.
 */
import { type BrowserContext, expect, type Locator, type Page } from '@playwright/test';

import { chargeOf, demoLink, dockOf, inputOf, pasteLink, type Side, sharedRoute, shareWhileOpen, sideOf, test } from './support/save';

const DIR = process.env.SAVE_SHOTS_DIR;

test.skip(!DIR, 'Set SAVE_SHOTS_DIR to capture the Save screenshot catalog');
// `SAVE_SHOTS_SCALE=2` captures at 2× for screenshots a person will see.
test.use({ deviceScaleFactor: Number(process.env.SAVE_SHOTS_SCALE) || 1 });

type Shot = {
  readonly id: string;
  readonly title: string;
  /** Captured on one side only (SV-45, SV-46: only Android has Back to X). */
  readonly only?: Side;
  /** Installs `page.clock` before the first load. */
  readonly clock?: boolean;
  /** An app defect keeps this state from showing: the test is expected to fail until it's fixed. */
  readonly defect?: string;
  readonly run: (page: Page, context: BrowserContext) => Promise<void>;
};

const SAVE_VIDEO = /^Save video, /;
const SAVE_TWO = /^Save 2 videos, /;
const SAVE_FOUR = /^Save 4 videos, /;
/** The primaries a resolve error leaves in the Dock, under its card (8.2–8.5). */
const ERROR_PRIMARY = /^(Try another link|Retry|Retry now|Check for updates|Try again)$/;
/** A saved row's state in the downloads list (7.1). */
const SAVED = /^Saved to (Photos|Gallery) · [\d.]+ (KB|MB)$/;

/** Lets entrances and cross-fades finish before a capture. */
async function settle(page: Page, ms = 700): Promise<void> {
  await page.waitForTimeout(ms);
}

/** A button of the Dock by its exact name: the list's rows have a Cancel, a Retry and a Share of their own. */
function dockButton(page: Page, name: string | RegExp): Locator {
  return dockOf(page).getByRole('button', { name, exact: true });
}

/** The downloads list's title: the canvas shows the list (7.1). */
function listTitle(page: Page): Locator {
  return page.getByRole('heading', { name: 'Downloads', exact: true });
}

/** Pastes `text` and leaves the input, as Paste link does: an unfocused input shows the Link Lift, not the raw link (6.2). */
async function paste(page: Page, text: string): Promise<void> {
  await pasteLink(page, text);
  await inputOf(page).blur();
}

/** Opens the app, pastes `link` and waits for the Dock to offer `primary` (rows 7 to 12, and 26). */
async function readyFor(page: Page, link: string, primary: string | RegExp): Promise<void> {
  await page.goto('/');
  await paste(page, link);
  await expect(dockButton(page, primary)).toBeVisible();
  await settle(page);
}

const ready = (page: Page, id: number, primary: string | RegExp = SAVE_VIDEO) => readyFor(page, demoLink(id), primary);

/** A post of text only (row 26): Copy text takes Save's place, with Share text beside it. */
async function textPost(page: Page, id: number): Promise<void> {
  await ready(page, id, 'Copy text');
  await expect(dockButton(page, 'Share text')).toBeVisible();
  await expect(dockOf(page).getByText('Text only · Copies to your clipboard', { exact: true })).toBeVisible();
}

/** Saves post `id` and waits for the Dock to ask for the next link (row 18). */
async function save(page: Page, id: number, primary: string | RegExp = SAVE_VIDEO): Promise<void> {
  await paste(page, demoLink(id));
  await dockButton(page, primary).click();
  await expect(dockButton(page, 'Paste link')).toBeVisible({ timeout: 20_000 });
}

/** Opens the app as it is some days after a few saves: what it then remembers is its History (7.1). */
async function reopened(page: Page): Promise<void> {
  const days = (n: number) => new Date().setHours(12, 0, 0, 0) - n * 86_400_000;
  const item = (id: number, name: string, handle: string, savedAt: number, fields: object) => ({
    id: `${id}:1`,
    savedAt,
    url: `https://x.com/${handle}/status/${id}`,
    name,
    handle,
    type: 'video',
    index: 1,
    total: 1,
    thumbnail: `/demo/media-${(id % 6) + 1}.jpg`,
    ...fields,
  });
  const items = [
    item(1, 'SpaceX', 'SpaceX', days(0), { durationMs: 87_000, bytes: 24.1e6, assetId: '1', text: 'Liftoff!' }),
    item(2, 'Dev Mood', 'devmood', days(0) - 1, { type: 'gif', bytes: 1.2e6, assetId: '2' }),
    item(3, 'A Name That Is Too Long for a Phone', 'long_name', days(1), { type: 'photo', bytes: 3.4e6, index: 2, total: 4 }),
    item(4, 'Kai Moreno', 'kai', days(1) - 1, { durationMs: 3_912_000, bytes: 812e6 }),
    item(5, 'Marked as Sensitive', 'covered', days(12), { bytes: 3e6, sensitive: true }),
    item(6, 'Without a Picture', 'nothing', days(400), { type: 'gif', thumbnail: undefined }),
  ];
  await page.addInitScript((stored) => localStorage.setItem('xvideo.history', stored), JSON.stringify(items));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible();
  await settle(page);
}

/** Pastes `id` and moves the clock on until the card that says `words` shows (some errors take 15 s, 8.11). */
async function failedResolve(page: Page, id: number, words: string): Promise<void> {
  await page.goto('/');
  await paste(page, demoLink(id));
  const card = page.getByRole('heading', { name: words });
  for (let step = 0; step < 10 && (await card.count()) === 0; step++) await page.clock.fastForward(2000);
  await expect(card).toBeVisible();
  await expect(dockButton(page, ERROR_PRIMARY)).toBeVisible();
  await settle(page);
}

/** Saves `id` and waits for the notice of its transfer error or partial batch (rows 24 and 25), with Dismiss beside `next`. */
async function failedTransfer(page: Page, id: number, notice: string | RegExp, next: string, primary = SAVE_VIDEO): Promise<void> {
  await ready(page, id, primary);
  await dockButton(page, primary).click();
  await expect(dockButton(page, 'Dismiss')).toBeVisible({ timeout: 20_000 });
  await expect(dockOf(page).getByText(notice, { exact: true })).toBeVisible();
  await expect(dockButton(page, next)).toBeVisible();
  await settle(page, 1000);
}

/** Opens the tour from the home screen and goes on to a step, whose picture then plays to its end (7.10). */
async function tourStep(page: Page, step: number): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'How it works' }).click();
  for (let at = 1; at < step; at++) {
    await page.getByRole('button', { name: 'Next' }).click();
    // The button takes no other tap while the step slides in.
    await settle(page);
  }
  // The other steps are on the page too, hidden from screen readers.
  await expect(page.getByLabel(new RegExp(`^Step ${step} of 3\\. `))).not.toHaveAttribute('aria-hidden', 'true');
  await settle(page, 4000);
}

/** Stops the page's clock just after now. Its time runs ahead of this process's after a `fastForward()`. */
async function pauseClock(page: Page): Promise<void> {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 50);
}

/** Starts the slow save (m5003, 4 s to resolve, about 26 s to download) and stops the clock just after Save. */
async function slowSave(page: Page): Promise<void> {
  await paste(page, demoLink(5003));
  await page.clock.fastForward(4000);
  await expect(dockButton(page, SAVE_VIDEO)).toBeVisible();
  await settle(page);
  await dockButton(page, SAVE_VIDEO).click();
  await pauseClock(page);
}

/** Every resolve error (8.2 to 8.5): its mock post, and words only its card has. */
const RESOLVE_ERRORS: readonly [id: string, mock: number, words: string][] = [
  ['SV-51', 4040, "This post doesn't exist anymore"],
  ['SV-52', 4100, 'These posts are protected'],
  ['SV-53', 4101, 'The author is suspended'],
  ['SV-54', 4102, 'X restricts this media'],
  ['SV-55', 4103, 'X removed this post'],
  ['SV-56', 4104, 'X is hiding this media'],
  ['SV-57', 4105, 'Not available in your country'],
  ['SV-58', 4106, 'This post was deleted'],
  ['SV-59', 4107, "This post isn't available"],
  ['SV-60', 1009, 'X removed this media'],
  ['SV-62', 4201, "Live broadcasts can't be saved"],
  ['SV-65', 4204, "Spaces can't be saved"],
  ['SV-66', 4205, "This video can't be saved"],
  ['SV-67', 4290, 'X Downloader will try again by itself'],
  ['SV-68', 4291, 'Try again in a few minutes'],
  ['SV-69', 5000, "X didn't answer"],
  ['SV-70', 5001, 'X changed something on their side'],
  ['SV-71', 5004, "You're offline"],
  ['SV-72', 5010, "X Downloader couldn't load this post"],
  ['SV-73', 5013, 'X took too long to answer'],
  ['SV-74', 5014, 'X is having trouble right now'],
];

/** Every transfer error and the partial batch (8.7, 8.8): its mock post, its notice, its way on and the Save before it. */
const TRANSFER_ERRORS: readonly [id: string, mock: number, notice: string | RegExp, next: string, primary?: RegExp][] = [
  ['SV-80', 5002, 'Download stopped at 42%', 'Retry'],
  ['SV-81', 5015, "Couldn't start the download", 'Retry'],
  ['SV-82', 5005, 'Not enough space', 'Save in 360p'],
  ['SV-83', 5006, 'Not enough space', 'Retry'],
  ['SV-84', 5007, /^X\sDownloader can't add to (Photos|Gallery)$/, 'Allow access'],
  ['SV-85', 5008, /^Couldn't save to (Photos|Gallery)$/, 'Share instead'],
  ['SV-86', 5009, "Saved 3 of 4 · 1 couldn't download", 'Retry 1 item', SAVE_FOUR],
  ['SV-87', 5016, "Couldn't finish this save", 'Retry'],
];

const SHOTS: Shot[] = [
  // --- The tour ---------------------------------------------------------------------------------
  { id: 'TR-01', title: 'the tour, sharing from X', run: (page) => tourStep(page, 1) },
  { id: 'TR-02', title: 'the tour, copying a link', run: (page) => tourStep(page, 2) },
  { id: 'TR-03', title: 'the tour, saving', run: (page) => tourStep(page, 3) },
  // --- Home and typing --------------------------------------------------------------------------
  {
    id: 'SV-01',
    title: 'cold start, nothing listed',
    run: async (page) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'X Downloader', exact: true })).toBeVisible();
      await expect(dockButton(page, 'Paste link')).toBeEnabled();
      await expect(listTitle(page)).toHaveCount(0);
      await settle(page);
    },
  },
  {
    id: 'SV-05',
    title: 'downloads list, three posts saved (m1001, m1003, m1004)',
    run: async (page) => {
      await page.goto('/');
      await save(page, 1001);
      await save(page, 1003, 'Save GIF');
      await save(page, 1004, 'Save 2 photos');
      await expect(listTitle(page)).toBeVisible();
      await expect(page.getByText(SAVED)).toHaveCount(4);
      await settle(page, 1200);
    },
  },
  {
    id: 'SV-06',
    title: 'list cleared, with Undo (m1001)',
    run: async (page) => {
      await page.goto('/');
      await save(page, 1001);
      await page.getByRole('button', { name: 'Clear downloads', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Undo clear' })).toBeVisible();
      await expect(listTitle(page)).toHaveCount(0);
      await settle(page);
    },
  },
  { id: 'HI-01', title: 'the History, after a few saves', run: reopened },
  {
    id: 'HI-02',
    title: 'the end of the History',
    run: async (page) => {
      await reopened(page);
      await page.getByText('Your history stays on this device').scrollIntoViewIfNeeded();
      await settle(page);
    },
  },
  {
    id: 'HI-03',
    title: 'a download over the History (m1002)',
    run: async (page) => {
      await reopened(page);
      await paste(page, demoLink(1002));
      await dockButton(page, SAVE_TWO).click();
      await expect(listTitle(page)).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'SV-07',
    title: 'typing a link',
    run: async (page) => {
      await page.goto('/');
      await inputOf(page).click();
      await page.keyboard.type('x.com/demo/status/1001');
      await expect(inputOf(page)).toHaveValue('x.com/demo/status/1001');
      await expect(dockButton(page, 'Find post')).toBeEnabled();
      await settle(page);
    },
  },
  {
    id: 'SV-08',
    title: 'typing, near-miss hint',
    run: async (page) => {
      await page.goto('/');
      await inputOf(page).click();
      await page.keyboard.type('x.com/nasa');
      await expect(dockOf(page).getByText("That's a profile, not a post", { exact: true })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'SV-09',
    title: "typing another site's link",
    run: async (page) => {
      await page.goto('/');
      await inputOf(page).click();
      await page.keyboard.type('youtube.com/watch?v=1');
      await expect(dockOf(page).getByText("X Downloader can't open YouTube links", { exact: true })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'SV-10',
    title: 'typing, not a link, after Go',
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
      await paste(page, demoLink(5012));
      await page.clock.fastForward(1000);
      await expect(page.getByLabel('Loading post')).toBeVisible();
      await expect(dockButton(page, 'Finding post…')).toBeVisible();
      await settle(page, 500);
    },
  },
  {
    id: 'SV-13',
    title: 'resolving, still looking (m5012 at 4.5 s)',
    clock: true,
    run: async (page) => {
      await page.goto('/');
      await paste(page, demoLink(5012));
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
      await paste(page, demoLink(5012));
      await page.clock.fastForward(4500);
      await page.clock.fastForward(3000);
      await expect(dockOf(page).getByText('Slow connection. Still trying…', { exact: true })).toBeVisible();
      await settle(page, 500);
    },
  },
  {
    id: 'SV-15',
    title: 'opening a short link',
    clock: true,
    run: async (page) => {
      await page.goto('/');
      await paste(page, 'https://t.co/abc');
      // The short link takes 600 ms; the stopped clock holds it there while the fades finish.
      await pauseClock(page);
      await expect(dockButton(page, 'Opening link…')).toBeVisible();
      await page.clock.runFor(300);
      await settle(page, 400);
    },
  },
  // --- Ready ------------------------------------------------------------------------------------
  { id: 'SV-17', title: 'ready to save, one video (m1001)', run: (page) => ready(page, 1001) },
  { id: 'SV-18', title: 'ready, video in a quoted post (m1006)', run: (page) => ready(page, 1006) },
  { id: 'SV-20', title: 'ready, GIF (m1003)', run: (page) => ready(page, 1003, 'Save GIF') },
  { id: 'SV-21', title: 'ready, one photo (m1011)', run: (page) => ready(page, 1011, 'Save photo') },
  { id: 'SV-22', title: 'ready, four videos (m1007)', run: (page) => ready(page, 1007, SAVE_FOUR) },
  {
    id: 'SV-23',
    title: 'ready, one deselected (m1007, tile 2)',
    run: async (page) => {
      await ready(page, 1007, SAVE_FOUR);
      await page.getByRole('checkbox', { name: /^Video 2 of 4, / }).click();
      await expect(dockButton(page, /^Save 3 videos, /)).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'SV-24',
    title: 'ready, from a /video/2 link (m1007)',
    run: async (page) => {
      await readyFor(page, `${demoLink(1007)}/video/2`, SAVE_VIDEO);
      await expect(dockOf(page).getByText('1 of 4 selected · from your link', { exact: true })).toBeVisible();
    },
  },
  {
    id: 'SV-25',
    title: 'ready, none selected (m1007)',
    run: async (page) => {
      await ready(page, 1007, SAVE_FOUR);
      for (const tile of await page.getByRole('checkbox').all()) await tile.click();
      await expect(dockButton(page, 'Select items to save')).toBeDisabled();
      await settle(page);
    },
  },
  { id: 'SV-27', title: 'ready, a video, a GIF and a photo (m1005)', run: (page) => ready(page, 1005, /^Save 3 items/) },
  { id: 'SV-28', title: 'ready, two vertical videos (m1002)', run: (page) => ready(page, 1002, SAVE_TWO) },
  { id: 'SV-29', title: 'ready, two photos (m1004)', run: (page) => ready(page, 1004, 'Save 2 photos') },
  { id: 'SV-30', title: 'ready, two square videos (m1008)', run: (page) => ready(page, 1008, SAVE_TWO) },
  { id: 'SV-31', title: 'ready, sensitive cover (m1010)', run: (page) => ready(page, 1010) },
  { id: 'SV-32', title: 'ready, one item unavailable (m1012)', run: (page) => ready(page, 1012) },
  { id: 'SV-61', title: 'ready, text only (m4200)', run: (page) => textPost(page, 4200) },
  { id: 'SV-63', title: 'ready, text with a link preview (m4202)', run: (page) => textPost(page, 4202) },
  { id: 'SV-64', title: 'ready, text with a poll (m4203)', run: (page) => textPost(page, 4203) },
  // --- Active: the downloads list from Save on ----------------------------------------------------
  {
    id: 'SV-35',
    title: 'starting, before the first byte (m5003)',
    clock: true,
    run: async (page) => {
      await page.goto('/');
      await slowSave(page);
      // m5003's first bytes come about 200 ms after Save; the paused clock holds them back while the fades finish.
      await page.clock.runFor(80);
      // The Charge draws each label twice: on the track and, inverted, on the fill.
      await expect(dockOf(page).getByText('Starting…', { exact: true }).first()).toBeVisible();
      await expect(listTitle(page)).toBeVisible();
      await settle(page, 400);
      await expect(dockOf(page).getByText(/ of [\d.]+ MB$/)).toHaveCount(0);
    },
  },
  {
    id: 'SV-36',
    title: 'downloading (m5003, about 60%)',
    clock: true,
    run: async (page) => {
      await page.goto('/');
      await slowSave(page);
      await page.clock.runFor(16_000);
      await expect(chargeOf(page, 'Downloading video')).toBeVisible();
      await expect(page.getByLabel(/^Video from SpaceX, \d+ percent$/)).toBeVisible();
    },
  },
  {
    id: 'SV-37',
    title: 'stalled (m5011, 4 s into the stall)',
    clock: true,
    run: async (page) => {
      await ready(page, 5011);
      await dockButton(page, SAVE_VIDEO).click();
      await pauseClock(page);
      // 30% arrives after about 0.6 s; the stall shows from 2 s to 6 s (row 15).
      await page.clock.runFor(4700);
      await expect(dockOf(page).getByText('Waiting for the file…', { exact: true }).first()).toBeVisible();
      await expect(page.getByLabel('Video from SpaceX, Waiting for the file', { exact: true })).toBeVisible();
    },
  },
  {
    id: 'SV-38',
    title: 'saving, clock paused at S (m1001)',
    clock: true,
    run: async (page) => {
      await ready(page, 1001);
      await dockButton(page, SAVE_VIDEO).click();
      await pauseClock(page);
      const saving = dockOf(page).getByText(/^Saving to (Photos|Gallery)…$/);
      for (let step = 0; step < 60 && (await saving.count()) === 0; step++) await page.clock.runFor(50);
      // The web preview's save takes 450 ms: at S + 300 the fill is full and the label has settled (4.3, Phase B).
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
      await page.goto('/');
      await slowSave(page);
      await page.clock.runFor(10_000);
      await context.setOffline(true);
      await page.clock.runFor(1500);
      await expect(dockOf(page).getByText("You're offline", { exact: true })).toBeVisible();
      await expect(page.getByLabel('Video from SpaceX, Waiting for connection', { exact: true })).toBeVisible();
    },
  },
  {
    id: 'SV-40',
    title: 'several items saving (m1013)',
    run: async (page) => {
      await ready(page, 1013, SAVE_FOUR);
      await dockButton(page, SAVE_FOUR).click();
      await expect(chargeOf(page, 'Saving 4 items')).toBeVisible();
      await expect(page.getByLabel(/^Video \d of 4 from Kai Moreno, \d+ percent$/)).toHaveCount(2);
      await expect(page.getByLabel(/^Video \d of 4 from Kai Moreno, Waiting$/)).toHaveCount(2);
      await settle(page, 3000);
    },
  },
  {
    id: 'SV-41',
    title: 'cancel with Undo (m5003)',
    clock: true,
    run: async (page) => {
      await page.goto('/');
      await slowSave(page);
      await page.clock.runFor(6000);
      await page.clock.resume();
      await dockButton(page, 'Cancel download').click();
      await expect(page.getByRole('button', { name: 'Undo cancel' })).toBeVisible();
      await settle(page, 600);
    },
  },
  {
    id: 'SV-88',
    title: 'downloading above an earlier save (m1003 saved, then m5003)',
    clock: true,
    run: async (page) => {
      await page.goto('/');
      await save(page, 1003, 'Save GIF');
      await slowSave(page);
      await page.clock.runFor(9000);
      await expect(page.getByLabel(/^Video from SpaceX, \d+ percent$/)).toBeVisible();
      await expect(page.getByText(SAVED)).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Share GIF' })).toBeVisible();
    },
  },
  // --- Done -------------------------------------------------------------------------------------
  {
    id: 'SV-42',
    title: 'saved, with Share (m1001)',
    run: async (page) => {
      await page.goto('/');
      await save(page, 1001);
      await expect(page.getByText(SAVED)).toHaveCount(1);
      await expect(page.getByRole('button', { name: 'Share video' })).toBeVisible();
      await settle(page, 1200);
    },
  },
  {
    id: 'SV-45',
    title: 'saved from a share, Back to X (m1001)',
    only: 'android',
    run: async (page) => {
      await page.goto(sharedRoute(demoLink(1001)));
      await dockButton(page, SAVE_VIDEO).click();
      await expect(dockButton(page, 'Back to X')).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText(SAVED)).toHaveCount(1);
      await settle(page, 1200);
    },
  },
  {
    id: 'SV-46',
    title: 'saved from a share, another save running (m5003, then m1003)',
    only: 'android',
    run: async (page) => {
      await page.goto('/');
      await paste(page, demoLink(5003));
      await dockButton(page, SAVE_VIDEO).click({ timeout: 10_000 });
      await expect(chargeOf(page, 'Downloading video')).toBeVisible();
      await shareWhileOpen(page, demoLink(1003));
      await dockButton(page, 'Save GIF').click();
      await expect(page.getByText(SAVED)).toHaveCount(1, { timeout: 15_000 });
      await expect(dockOf(page).getByText('Another save is still running', { exact: true })).toBeVisible();
      await expect(dockButton(page, 'Paste link')).toBeVisible();
      await settle(page, 1200);
    },
  },
  {
    id: 'SV-50',
    title: 'several items saved (m1007)',
    run: async (page) => {
      await page.goto('/');
      await save(page, 1007, SAVE_FOUR);
      await expect(page.getByText(SAVED)).toHaveCount(4);
      await settle(page, 1200);
    },
  },
  // --- Failed resolves (SV-51 to SV-79) and transfers (SV-80 to SV-89) ----------------------------
  ...RESOLVE_ERRORS.map(
    ([id, mock, words]): Shot => ({
      id,
      title: `failed resolve: ${words} (m${mock})`,
      clock: true,
      run: (page) => failedResolve(page, mock, words),
    }),
  ),
  {
    id: 'SV-75',
    title: 'short link that breaks',
    run: async (page) => {
      await readyFor(page, 'https://t.co/broken', 'Try another link');
      await expect(page.getByRole('heading', { name: "This link doesn't work" })).toBeVisible();
    },
  },
  {
    id: 'SV-76',
    title: 'short link to another site',
    run: async (page) => {
      await readyFor(page, 'https://t.co/ext', 'Try another link');
      await expect(page.getByRole('heading', { name: 'X Downloader only works with X' })).toBeVisible();
    },
  },
  {
    id: 'SV-77',
    title: 'short link to a profile',
    run: async (page) => {
      await readyFor(page, 'https://t.co/profile', 'Try another link');
      await expect(page.getByRole('heading', { name: "This link isn't a post" })).toBeVisible();
    },
  },
  {
    id: 'SV-78',
    title: 'shared text with no link',
    run: async (page) => {
      await page.goto(sharedRoute('hello world'));
      await expect(page.getByRole('heading', { name: /^No X link found\./ })).toBeVisible();
      await expect(dockButton(page, 'Paste link')).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'SV-79',
    title: 'shared link to another site',
    run: async (page) => {
      await page.goto(sharedRoute('https://youtu.be/abc'));
      await expect(page.getByRole('heading', { name: 'X Downloader only works with X' })).toBeVisible();
      await settle(page);
    },
  },
  ...TRANSFER_ERRORS.map(
    ([id, mock, notice, next, primary]): Shot => ({
      id,
      title: `failed transfer, ${next} (m${mock})`,
      run: (page) => failedTransfer(page, mock, notice, next, primary),
    }),
  ),
  {
    id: 'SV-89',
    title: 'a failed item among saved ones, after Dismiss (m5009)',
    run: async (page) => {
      await failedTransfer(page, 5009, "Saved 3 of 4 · 1 couldn't download", 'Retry 1 item', SAVE_FOUR);
      await dockButton(page, 'Dismiss').click();
      await expect(dockButton(page, 'Paste link')).toBeVisible();
      await expect(page.getByText(SAVED)).toHaveCount(3);
      await expect(page.getByRole('button', { name: 'Retry video 3' })).toBeVisible();
      await settle(page);
    },
  },
  // --- The quality sheet ------------------------------------------------------------------------
  {
    id: 'QS-01',
    title: 'quality sheet, one video (m1001)',
    run: async (page) => {
      await ready(page, 1001);
      await dockButton(page, 'Quality: 1080p').click();
      await expect(page.getByRole('dialog').getByRole('heading', { name: 'Quality' })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'QS-03',
    title: 'quality sheet, several videos (m1007)',
    run: async (page) => {
      await ready(page, 1007, SAVE_FOUR);
      await dockButton(page, 'Quality: Best').click();
      await expect(page.getByRole('dialog').getByRole('heading', { name: 'Quality' })).toBeVisible();
      await settle(page);
    },
  },
  // --- Crash screens, the offline status and toasts -------------------------------------------------
  {
    id: 'CR-01',
    title: 'app-level crash',
    run: async (page) => {
      await page.goto('/?crash=app');
      await expect(page.getByRole('alert').filter({ hasText: 'X Downloader hit an unexpected problem.' })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'CR-02',
    title: 'screen-level crash (m9000)',
    run: async (page) => {
      await page.goto('/');
      await paste(page, demoLink(9000));
      await expect(page.getByRole('alert').filter({ hasText: 'This screen hit an unexpected problem.' })).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'CR-03',
    title: 'crash details copied',
    clock: true,
    run: async (page) => {
      await page.goto('/?crash=app');
      await page.getByRole('button', { name: 'Copy error details' }).click();
      await expect(page.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
      // "Copied" holds for 2 s.
      await pauseClock(page);
      await settle(page);
    },
  },
  {
    id: 'OF-01',
    title: 'offline, nothing listed',
    run: async (page, context) => {
      await page.goto('/');
      await expect(dockButton(page, 'Paste link')).toBeVisible();
      await context.setOffline(true);
      await expect(page.getByLabel('Offline', { exact: true })).toBeVisible();
      await expect(page.getByText("You can still paste a link. X Downloader finds it when you're back online.")).toBeVisible();
      await settle(page);
    },
  },
  {
    id: 'OF-02',
    title: 'back online',
    run: async (page, context) => {
      await page.goto('/');
      await expect(dockButton(page, 'Paste link')).toBeVisible();
      await context.setOffline(true);
      await expect(page.getByLabel('Offline', { exact: true })).toBeVisible();
      await settle(page, 400);
      await context.setOffline(false);
      await expect(page.getByLabel('Back online', { exact: true })).toBeVisible();
      await settle(page, 400);
    },
  },
  {
    id: 'TS-01',
    title: 'a row removed, with Undo (m1001 and m1003, long press)',
    run: async (page) => {
      await page.goto('/');
      await save(page, 1001);
      await save(page, 1003, 'Save GIF');
      // On the thumbnail: the row's middle is the link that opens the post.
      await page.getByLabel(/^GIF from Dev Mood, Saved, /).click({ position: { x: 20, y: 20 }, delay: 600 });
      await expect(page.getByRole('button', { name: 'Undo remove' })).toBeVisible();
      await expect(page.getByText(SAVED)).toHaveCount(1);
      await settle(page);
    },
  },
  {
    id: 'TS-02',
    title: 'plain toast, Text copied (m4200)',
    run: async (page) => {
      await textPost(page, 4200);
      await dockButton(page, 'Copy text').click();
      await expect(page.getByText('Text copied', { exact: true }).first()).toBeVisible();
      await settle(page, 400);
    },
  },
  {
    id: 'TS-03',
    title: 'toast with an action, Allow access (m5007)',
    run: async (page) => {
      await failedTransfer(page, 5007, /^X\sDownloader can't add to (Photos|Gallery)$/, 'Allow access');
      await dockButton(page, 'Dismiss').click();
      await dockButton(page, 'Clear link').click();
      await page.getByRole('button', { name: 'Retry video 1' }).click();
      await expect(page.getByText(/^Allow (Photos access, then save again|storage access to save)$/).first()).toBeVisible();
      await expect(page.getByRole('button', { name: 'Allow access' })).toBeVisible();
      await settle(page, 400);
    },
  },
];

for (const shot of SHOTS) {
  test(`${shot.id} ${shot.title}`, async ({ page, context }, testInfo) => {
    test.skip(shot.only !== undefined && shot.only !== sideOf(testInfo), `${shot.id} is captured on the ${shot.only} side only`);
    test.fail(shot.defect !== undefined, shot.defect);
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
