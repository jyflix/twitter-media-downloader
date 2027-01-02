#!/usr/bin/env node
/**
 * Does the app save a real X post? Runs the APK on the connected Android device or emulator, the way someone uses it:
 * shares a post's link with the app, taps Save, and looks for the files in the gallery.
 *
 *   node scripts/check-android.mjs <link> <files> [name] [--while-open | --copied | --share-sheet | --away]
 *   node scripts/check-android.mjs --tour    # the app's first start
 *
 * <files> is what the post holds, in any order: "mp4,jpg". Or it's what the app should say, and then nothing is saved:
 * "says:Couldn't reach X". Screenshots and the saved files go to android-check/<name>. The app must be installed.
 * The share starts the app, or with --while-open reaches it while it's open on the screen, which Android does another way.
 * Then the saved file is also shared from the app's list, and once more from its history after a restart, which leads back
 * to the post as well, and stays empty once it's cleared.
 * With --copied nothing is shared: the link is on the clipboard when the app is opened, which has to offer it. It must be
 * a link this phone hasn't opened yet, because the app offers each one only once. It's copied from the app's own box,
 * which has to work above the open keyboard for that.
 * With --share-sheet the app shares the post it shows, which needs several photos, and is chosen in Android's share sheet.
 * With --away the app is left in the middle of the download, and Android freezes it. That takes a big file. It also takes a
 * device with `su`, which an emulator has, as --while-open does.
 * With --tour nothing is saved: an app that was never open before is opened from its icon, and shows its tour.
 * To start as new, the app loses what it has stored on the device: with --tour, and before a share that starts it.
 * The Android workflow runs it on an emulator (.github/workflows/check-android.yml).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const PACKAGE = 'com.jyflix.xvideo';
const APP = 'X Downloader';
const ALBUM = '/sdcard/Pictures/X Downloader';

const WHILE_OPEN = '--while-open';
const COPIED = '--copied';
const SHARE_SHEET = '--share-sheet';
const AWAY = '--away';
const TOUR = '--tour';
const MODES = [WHILE_OPEN, COPIED, SHARE_SHEET, AWAY];
const mode = process.argv.find((argument) => [...MODES, TOUR].includes(argument));
const [link, holds, name = mode === TOUR ? 'tour' : 'post'] = process.argv.slice(2).filter((argument) => argument !== mode);
if (mode !== TOUR && (!link || !holds)) {
  console.error(`Usage: node scripts/check-android.mjs <link> <files, e.g. mp4,jpg, or says:words> [name] [${MODES.join(' | ')}]`);
  console.error('       node scripts/check-android.mjs --tour');
  process.exit(2);
}
const words = holds?.startsWith('says:') ? holds.slice('says:'.length) : undefined;
const expected = holds?.split(',').sort();
const folder = path.join('android-check', name);
mkdirSync(folder, { recursive: true });

const adb = (...args) => execFileSync('adb', args, { maxBuffer: 64 * 1024 * 1024 });
const shell = (command) => adb('shell', command).toString();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const screenshot = (step) => writeFileSync(path.join(folder, `${step}.png`), adb('exec-out', 'screencap', '-p'));

const ENTITIES = { '&quot;': '"', '&apos;': "'", '&#39;': "'", '&lt;': '<', '&gt;': '>', '&amp;': '&' };
const decode = (text) => text.replace(/&(?:quot|apos|#39|lt|gt|amp);/g, (entity) => ENTITIES[entity]).replaceAll('\u00a0', ' ');

/** Everything on screen: what each view says, and where it is. A view that is transparent isn't among them. */
function screen() {
  let xml;
  try {
    // While something still moves there's no dump, and no error either: then the file is missing.
    xml = shell('rm -f /sdcard/screen.xml; uiautomator dump /sdcard/screen.xml > /dev/null 2>&1; cat /sdcard/screen.xml 2> /dev/null');
  } catch {
    return [];
  }
  const views = Array.from(xml.matchAll(/<node [^>]*>/g), ([node]) => {
    const attribute = (key) => decode(new RegExp(` ${key}="([^"]*)"`).exec(node)?.[1] ?? '');
    const [left, top, right, bottom] = (attribute('bounds').match(/\d+/g) ?? []).map(Number);
    const text = attribute('text');
    return { says: attribute('content-desc') || text, text, x: (left + right) / 2, y: (top + bottom) / 2 };
  }).filter(({ says }) => says);
  // On a slow emulator Android itself can hang for a while. It says so in a window over the app, which has to go.
  const wait = views.find(({ says }) => says === 'Wait');
  if (wait && views.some(({ says }) => says.endsWith(" isn't responding") && !says.startsWith(APP))) tap(wait);
  return views;
}

/** The app's process, or '' when it isn't running. */
const app = () => shell(`pidof ${PACKAGE} || true`).trim();
let started = '';
/** Whether the app is still the one that was started. Android can have ended it while it was still starting. */
const running = () => started !== '' && app() === started;

/** Waits until `find` returns something, and says what was on screen when it doesn't. */
async function waitFor(what, seconds, find) {
  const until = Date.now() + seconds * 1000;
  for (;;) {
    const found = find();
    if (found) return found;
    if (!running()) throw new Error(`The app closed before there was a ${what}`);
    if (Date.now() > until) {
      screenshot('failed');
      const seen = screen().map(({ says }) => says);
      throw new Error(`No ${what} after ${seconds} s. On screen: ${JSON.stringify(seen)}`);
    }
    await sleep(1000);
  }
}

/** The files in the gallery album. A file still being written has a name that starts with ".pending". */
function album() {
  return shell(`ls '${ALBUM}' 2>/dev/null || true`)
    .split('\n')
    .map((line) => line.trim())
    .filter((file) => file && !file.startsWith('.'));
}

/** Whether a file is whole: an MP4 is a row of boxes that ends with the file, a JPEG ends with its end marker. */
const WHOLE = {
  mp4(bytes) {
    const boxes = [];
    let at = 0;
    while (at + 8 <= bytes.length) {
      const size = bytes.readUInt32BE(at);
      boxes.push(bytes.toString('latin1', at + 4, at + 8));
      at += size === 1 ? Number(bytes.readBigUInt64BE(at + 8)) : size || bytes.length - at;
    }
    return at === bytes.length && boxes[0] === 'ftyp' && boxes.includes('moov') && boxes.includes('mdat');
  },
  jpg: (bytes) => bytes.readUInt16BE(0) === 0xffd8 && bytes.readUInt16BE(bytes.length - 2) === 0xffd9,
};

/** What Android logged when the app crashed or hung, or ''. */
const crashed = () => {
  const crashes = adb('logcat', '-d', '-b', 'crash').toString();
  return crashes.includes(PACKAGE) ? crashes : shell(`logcat -d -s ActivityManager | grep 'ANR in ${PACKAGE}' || true`);
};

/** Why Android ended the app, in its own words, or ''. */
const whyEnded = () =>
  shell(`logcat -d -s ActivityManager lowmemorykiller | grep -E 'Killing|Kill |has died' | grep -F ${PACKAGE} | tail -n 3 || true`).trim();

const activity = `-n ${PACKAGE}/.MainActivity`;
const FROM_ICON = `${activity} -a android.intent.action.MAIN -c android.intent.category.LAUNCHER`;
const tap = ({ x, y }) => shell(`input tap ${Math.round(x)} ${Math.round(y)}`);
/** Waits for the view that says exactly this. */
const viewSaying = (exactly, seconds) => waitFor(`"${exactly}"`, seconds, () => screen().find(({ says }) => says === exactly));
const saveButton = () => screen().find(({ says }) => /^Save (?:\d+ |video|GIF|photo)/.test(says));

/** Swipes up until the app is there with its icon and name, among all of the phone's apps or those of the share sheet. */
async function findIcon(among) {
  const [width, height] = shell('wm size')
    .match(/\d+(?=x)|(?<=x)\d+/g)
    .map(Number);
  const icon = () => screen().find(({ says }) => says === APP);
  for (let swipes = 0; swipes < 5 && !icon(); swipes++) {
    shell(`input swipe ${width / 2} ${height * 0.8} ${width / 2} ${height * 0.3} 300`);
    await sleep(1500);
  }
  return waitFor(`${APP} among ${among}`, 5, icon);
}

/** Waits for Android's share sheet, an app of its own. */
async function shareSheet() {
  const inFront = () => shell("dumpsys activity activities | grep -E 'topResumedActivity|ResumedActivity:' || true");
  await waitFor('share sheet', 30, () => inFront().includes('ChooserActivity'));
  await sleep(2000);
}

/** Opens the app, and waits until it's there. Android itself could wait for minutes when a start comes to nothing. */
const open = (how) => shell(`timeout 90 am start -W ${how}`);

/** Opens the app from its icon, freshly started. */
function start() {
  shell(`am force-stop ${PACKAGE}`);
  adb('logcat', '-c');
  open(FROM_ICON);
  started = app();
}

/**
 * Makes the app forget everything, as if it had never been opened. A second after that Android ends whatever is left of it,
 * and would end a new start as well.
 */
async function makeNew() {
  shell(`am force-stop ${PACKAGE}`);
  shell(`pm clear ${PACKAGE}`);
  await sleep(3000);
}

/** Opens the app from its icon, up to the home screen. An app that has never been opened shows its tour first. */
async function openFromIcon() {
  start();
  const first = await waitFor('home screen', 60, () => screen().find(({ says }) => says === 'Save controls' || says === 'Skip'));
  if (first.says === 'Skip') {
    tap(first);
    await viewSaying('Save controls', 15);
  }
}

/** Goes through the tour, a step back included, and sees that the next start goes without it. */
async function takeTour() {
  await makeNew();
  start();
  const step = async (number, title) => {
    await waitFor(`step ${number}`, 60, () => screen().find(({ says }) => says.startsWith(`Step ${number} of 3. ${title}.`)));
    // Its picture plays for up to three and a half seconds.
    await sleep(4000);
    screenshot(`step-${number}`);
  };
  const next = async () => tap(await viewSaying('Next', 10));
  await step(1, 'Share a video from X');
  await next();
  await step(2, 'Or copy its link');
  shell('input keyevent BACK');
  await step(1, 'Share a video from X');
  await next();
  await step(2, 'Or copy its link');
  await next();
  await step(3, 'Then tap Save');
  tap(await viewSaying('Get started', 10));
  await viewSaying('Save controls', 15);
  await viewSaying('How it works', 15);
  await sleep(1000);
  const { y } = await viewSaying(APP, 15);
  screenshot('home');

  start();
  await viewSaying('Save controls', 60);
  await sleep(1000);
  // It could lie under the status bar after the tour.
  const usual = (await viewSaying(APP, 15)).y;
  if (y !== usual) throw new Error(`After the tour the title is at ${y}, and at the next start at ${usual}`);
  if (screen().some(({ says }) => says === 'Skip')) throw new Error('The tour is back at the second start');
  console.log('The tour shows once, and leads to the home screen');

  // How its name looks under its icon is something to see.
  shell('input keyevent KEYCODE_HOME');
  await sleep(1500);
  await findIcon("the phone's apps");
  screenshot('icon');
}

/** Shares the link with the app, freshly started. */
async function share() {
  if (mode === WHILE_OPEN) {
    await openFromIcon();
  } else {
    // As if it had never been opened: a share has to lead to its post, never to the tour.
    await makeNew();
    adb('logcat', '-c');
  }
  open(`${activity} -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT '${link}'`);
  // Otherwise the share has started the app afresh, which is the other way in.
  if (mode === WHILE_OPEN && !running()) throw new Error('The app closed before the link was shared');
  started = app();
}

/**
 * Shares the post from the app with the app, through Android's share sheet, as a share from X comes in. One photo is left
 * out first, which a post that comes in anew undoes.
 */
async function shareAgain() {
  const all = (await waitFor('Save button', 90, saveButton)).says;
  const menu = await viewSaying('More options for this post', 15);
  screenshot('ready');
  tap(await waitFor('first photo', 15, () => screen().find(({ says }) => /^Photo 1 of \d+/.test(says))));
  await waitFor('Save button for the other photos', 15, () => {
    const save = saveButton();
    return save && save.says !== all;
  });
  tap(menu);
  tap(await viewSaying('Share link', 15));
  await shareSheet();
  const icon = await findIcon('the apps in the share sheet');
  screenshot('share-sheet');
  tap(icon);
}

/**
 * Shares the saved file from the app's list or its history. What the app itself still has of it goes first, so that it has
 * to come from the gallery, out of an album with a space in its name.
 */
async function shareSaved(step) {
  shell(`su 0 rm -rf /data/data/${PACKAGE}/cache/downloads`);
  tap(await waitFor('Share button', 10, () => screen().find(({ says }) => /^Share (?:video|GIF|photo)$/.test(says))));
  // The post has a text, so a menu asks whether that should go along.
  tap(
    await waitFor('choice to share the file alone', 10, () => screen().find(({ says }) => /^Share (?:video|GIF|photo) only$/.test(says))),
  );
  await shareSheet();
  screenshot(step);
  const shared = shell(`dumpsys activity | grep -o 'content://${PACKAGE}[^ }]*' | sort -u || true`).trim();
  // The sheet opens for a missing file as well, so only the address says where the file is from.
  if (!shared.includes(`/Pictures/${encodeURIComponent(APP)}/`)) throw new Error(`Not shared from the gallery: ${shared || 'nothing'}`);
  console.log(`Shared ${shared}`);
  shell('input keyevent BACK');
}

/**
 * Sees that the home screen has no history, and still has none 3 seconds later: after a start the storage answers first.
 * While the bar that offers Undo is there, nothing can be read.
 */
async function emptyHome() {
  const without = () =>
    waitFor('home screen without a history', 30, () => {
      const views = screen();
      return views.some(({ says }) => says === 'History') ? undefined : views.find(({ says }) => says === 'Save controls');
    });
  await without();
  await sleep(3000);
  await without();
}

/**
 * Starts the app afresh. Its history has to know what was saved: with a Share button, and a tap that leads back to the post.
 * Once cleared it has to stay empty.
 */
async function tryHistory() {
  const ENTRY = /^(?:Video|GIF|Photo)(?: \d+ of \d+)? from .+, [\d.]+ \w*bytes?$/;
  const entry = () => waitFor('saved file in the history', 60, () => screen().find(({ says }) => ENTRY.test(says)));
  // Opening the app again clears the log that would say it crashed or hung.
  const startAgain = async () => {
    await sleep(1000);
    if (!running() || crashed()) throw new Error(`The app closed or hung:\n${crashed()}`);
    start();
  };
  await startAgain();
  const { says } = await entry();
  await viewSaying('History', 10);
  await sleep(1000);
  screenshot('history');
  await shareSaved('shared-from-history');
  tap(await entry());
  const save = await waitFor('Save button of the post from the history', 90, saveButton);
  shell('input keyevent BACK');
  await entry();

  tap(await viewSaying('Clear history', 10));
  await emptyHome();
  await startAgain();
  await emptyHome();
  console.log(`The history knows "${says}" after a restart, leads to "${save.says}", and stays empty once it's cleared`);
}

/** Waits until the app's box for links shows a text that `fits`, and returns the box. */
const boxWhere = (what, fits) => waitFor(what, 30, () => screen().find((view) => view.says === 'X post link' && fits(view)));

/** Opens the keyboard, which lifts the box. It has to take taps up there: one that goes past it closes the keyboard. */
async function openKeyboard() {
  const resting = await boxWhere('box', () => true);
  const lifted = ({ y }) => y < resting.y - 100;
  tap(resting);
  tap(await boxWhere('box above the keyboard', lifted));
  await sleep(2000);
  if (!lifted(await boxWhere('box', () => true))) throw new Error('A tap on the box above the keyboard went past it');
}

/**
 * Puts the link on the clipboard, which only what is on the screen may do: types it into the app's box and copies it from
 * there. A few letters at a time, because Android throws typing away that has waited for 10 seconds.
 */
async function copyLink() {
  await openFromIcon();
  await openKeyboard();
  for (let length = 8; ; length += 8) {
    const typed = link.slice(0, length);
    shell(`input text '${link.slice(length - 8, length)}'`);
    await boxWhere(`"${typed}" in the box`, ({ text }) => text === typed);
    if (length >= link.length) break;
  }
  // A text box gets its taps from Android itself. This one moves the cursor from the end into the link.
  tap(await boxWhere('box', () => true));
  shell("input text '_'");
  const { text } = await boxWhere('"_" in the box', (view) => view.text !== link);
  if (text.endsWith('_')) throw new Error("A tap on the box above the keyboard didn't move its cursor");
  shell('input keyevent KEYCODE_DEL');
  await boxWhere(`"${link}" in the box`, (view) => view.text === link);
  shell('input keycombination 113 29'); // Ctrl + A
  shell('input keycombination 113 31'); // Ctrl + C
  await sleep(1000);
}

/** Opens the app with the link on the clipboard, and takes the app up on its offer. */
async function openCopied(attempt) {
  // Each link is offered once, so a second try starts with an app that has forgotten the first.
  if (attempt > 1) await makeNew();
  await copyLink();
  // Opening the app again clears the log that would say it crashed.
  if (!running()) throw new Error('The app closed as the link was copied');
  await openFromIcon();
  await waitFor('offer of the copied link', 20, () => screen().find(({ says }) => /^COPIED LINK$|^Tap Paste link/.test(says)));
  screenshot('offered');
  tap(await viewSaying('Paste link', 10));
}

/**
 * Leaves the app in the middle of the download, for longer than one that gets no bytes may take, and comes back. Android
 * freezes an app some time after it was left. Stopping its process does the same at once.
 */
async function goAway(saved) {
  const megabytes = () => Number.parseInt(shell(`su 0 du -sk /data/data/${PACKAGE}/cache/downloads 2>/dev/null || true`) || '0', 10) / 1024;
  await waitFor('download', 30, () => megabytes() > 1);
  shell('input keyevent KEYCODE_HOME');
  // Android takes a moment to put it aside.
  await sleep(3000);
  shell(`su 0 kill -STOP ${started}`);
  if (saved().length > 0) throw new Error('The file was saved before the app was left');
  const kept = megabytes();
  await sleep(50_000);
  if (Math.abs(megabytes() - kept) > 1) throw new Error('The download went on, so the app was not frozen');
  shell(`su 0 kill -CONT ${started}`);
  open(FROM_ICON);
  console.log(`Away for 50 s, with ${Math.round(kept)} MB downloaded`);
  screenshot('back');
  // It goes on from the bytes it has. One that started over has fewer of them for a moment.
  for (let look = 0; look < 10 && saved().length === 0; look++) {
    if (megabytes() < kept - 1) throw new Error('The download started over after the return');
    await sleep(300);
  }
}

/** Taps Save, and checks the files that land in the gallery. */
async function saveFiles() {
  const before = new Set(album());
  const added = () => album().filter((file) => !before.has(file));
  const since = Date.now();
  const save = await waitFor('Save button', 90, saveButton);
  console.log(`Ready after ${((Date.now() - since) / 1000).toFixed(1)} s: "${save.says}"`);
  // The post comes in with a fade, and has to be there when that's over.
  await viewSaying('More options for this post', 15);
  screenshot('ready');
  tap(save);
  if (mode === AWAY) await goAway(added);

  await waitFor(`${expected.length} saved files`, 120, () => added().length >= expected.length);
  await waitFor('saved file in the list', 15, () => screen().find(({ says }) => says.includes(', Saved, ')));
  await sleep(1000);
  screenshot('saved');

  const kindOf = (file) => path.extname(file).slice(1).toLowerCase();
  const files = added();
  if (files.map(kindOf).sort().join() !== expected.join()) throw new Error(`Expected ${expected.join(', ')}, got ${files.join(', ')}`);
  for (const file of files) {
    adb('pull', `${ALBUM}/${file}`, folder);
    const bytes = readFileSync(path.join(folder, file));
    if (!WHOLE[kindOf(file)]?.(bytes)) throw new Error(`${file} isn't a whole ${kindOf(file)}`);
    console.log(`Saved ${file}, ${(bytes.length / 1e6).toFixed(1)} MB`);
    // The workflow keeps the folder.
    if (bytes.length > 50e6) rmSync(path.join(folder, file));
  }
  if (mode !== WHILE_OPEN) return;
  await shareSaved('shared');
  await tryHistory();
}

async function readWords() {
  const { says } = await waitFor(`"${words}"`, 90, () => screen().find((view) => view.says.includes(words)));
  console.log(`Says "${says}"`);
  screenshot('says');
}

for (let attempt = 1; ; attempt++) {
  try {
    if (mode === TOUR) {
      await takeTour();
      break;
    }
    await (mode === COPIED ? openCopied(attempt) : share());
    if (mode === SHARE_SHEET) await shareAgain();
    await (words === undefined ? saveFiles() : readWords());
    break;
  } catch (error) {
    // On a fresh emulator, Google Play services restart soon after the first start, and Android ends every app that is
    // using them. That isn't the app's doing.
    if (attempt > 1 || running() || crashed()) throw error;
    console.log(`${error.message}, without having crashed: Android ended it. Once more.\n${whyEnded()}`);
  }
}

if (crashed()) throw new Error(`The app crashed:\n${crashed()}`);
