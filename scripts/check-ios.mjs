#!/usr/bin/env node
/**
 * Does the app save a real X post on an iPhone? Runs it in the simulator, the way someone uses it: opens a post's link with
 * the app, taps Save, and looks for the files in the photo library.
 *
 *   node scripts/check-ios.mjs <link> <files> [name] [--while-open | --copied | --share-sheet | --away]
 *   node scripts/check-ios.mjs --tour    # the app's first start
 *
 * <files> is what the post holds, in any order: "mp4,jpg". Or it's what the app should say, and then nothing is saved:
 * "says:Save 2 items". Pictures of every step, in light and in dark, and the saved files go to ios-check/<name>.
 * The link is opened the way the share extension does it. That starts the app, or with --while-open reaches it while it's
 * open on the screen. With --copied the link is on the clipboard when the app is opened, and goes in with the system's Paste
 * button. Then it starts the app once more, whose history has to know what was saved, lead back to the post, and stay empty
 * once it's cleared. With --share-sheet the extension itself gets its turn: the app shares the post it shows, which needs several
 * photos, and is chosen in the share sheet. With --away the app is left for a minute in the middle of the download, which
 * takes a big file.
 * With --tour nothing is saved: an app that was never open before is opened from its icon, and shows its tour.
 * It needs a Mac with one simulator booted, and in that the app and WebDriverAgent, which reads the screen and taps. The
 * Check iPhone workflow sees to all of it (.github/workflows/check-ios.yml).
 */
import { execFile, execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const APP = 'X Downloader';
/** What Xcode calls it, and so its process: a name without spaces. */
const PROCESS = 'XDownloader';
const BUNDLE_ID = 'com.jyflix.xvideo';
/** The first start on a fresh phone can take more than a minute. */
const START_SECONDS = 180;

const WHILE_OPEN = '--while-open';
const COPIED = '--copied';
const SHARE_SHEET = '--share-sheet';
const AWAY = '--away';
const TOUR = '--tour';
const MODES = [WHILE_OPEN, COPIED, SHARE_SHEET, AWAY];
const mode = process.argv.find((argument) => [...MODES, TOUR].includes(argument));
const [link, holds, name = mode === TOUR ? 'tour' : 'post'] = process.argv.slice(2).filter((argument) => argument !== mode);
if (mode !== TOUR && (!link || !holds)) {
  console.error(`Usage: node scripts/check-ios.mjs <link> <files, e.g. mp4,jpg, or says:words> [name] [${MODES.join(' | ')}]`);
  console.error('       node scripts/check-ios.mjs --tour');
  process.exit(2);
}
const words = holds?.startsWith('says:') ? holds.slice('says:'.length) : undefined;
const expected = holds?.split(',').sort();
const folder = path.join('ios-check', name);
mkdirSync(folder, { recursive: true });

/** Runs a program on the Mac. With a time limit, because a simulator in trouble can keep one waiting for good. */
const run = (program, ...args) => execFileSync(program, args, { encoding: 'utf8', stdio: 'pipe', timeout: START_SECONDS * 1000 });
const simctl = (...args) => run('xcrun', 'simctl', ...args);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const [phone] = Object.values(JSON.parse(simctl('list', 'devices', 'booted', '-j')).devices).flat();
if (!phone) throw new Error('No simulator is booted');

let look = 'light';
simctl('ui', phone.udid, 'appearance', look);
/** Photographs the screen in light and in dark. The app goes on in the second look, so both of them get used. */
async function picture(step) {
  const shoot = async () => {
    await sleep(1000); // What moves comes to rest.
    simctl('io', phone.udid, 'screenshot', path.join(folder, `${step}-${look}.png`));
  };
  await shoot();
  look = look === 'light' ? 'dark' : 'light';
  simctl('ui', phone.udid, 'appearance', look);
  await shoot();
}

/** Asks WebDriverAgent for something. */
async function ask(method, route, body) {
  const response = await fetch(`http://127.0.0.1:8100/${route}`, {
    method,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  const { value } = await response.json();
  if (!response.ok) throw Object.assign(new Error(value?.message), { code: value?.error });
  return value;
}

let session;
/** The same in a session, which its settings need. */
async function agent(method, route, body) {
  if (!session) {
    const { sessionId } = await ask('POST', 'session', { capabilities: { alwaysMatch: {} } });
    const settings = {
      defaultActiveApplication: BUNDLE_ID,
      // As deep as iOS lets it look: React Native's views lie deep.
      snapshotMaxDepth: 62,
      // Otherwise it waits for the app to stand still, and something in there always moves.
      waitForIdleTimeout: 0,
      animationCoolOffTimeout: 0,
    };
    await ask('POST', `session/${sessionId}/appium/settings`, { settings });
    session = sessionId;
  }
  return ask(method, `session/${session}/${route}`, body);
}

const windows = new Set();
/**
 * Answers a window of iOS the way someone does who wants the app to work: "Open in “X Downloader”?", or access to
 * Photos. Returns what a window says that can't be answered like that.
 */
async function answerWindow() {
  let text;
  try {
    text = await agent('GET', 'alert/text');
  } catch (error) {
    if (error.code === 'no such alert') return '';
    throw error;
  }
  const yes = (await agent('GET', 'wda/alert/buttons')).find((button) => /^(?:Open|Allow|Allow Paste|OK)$/.test(button));
  if (!yes) return text;
  if (!windows.has(text)) {
    windows.add(text);
    console.log(`iOS asks ${JSON.stringify(text)}: ${yes}`);
    // The system's Paste button is there to spare people this one.
    if (yes === 'Allow Paste') console.log('::warning title=Paste alert::iOS asked whether the app may paste');
    await picture(`window-${windows.size}`);
  }
  await agent('POST', 'alert/accept', { name: yes });
  return '';
}

/** What's left out takes long to find out, and nothing here needs it. */
const SOURCE =
  'source?format=json&excluded_attributes=visible,accessible,nativeAccessibilityElement,focused,frame,nativeFrame,traits,customActions';
let tree;

/** Everything on the screen, the front first: what each view says, and where its middle is. */
async function screen() {
  try {
    const window = await answerWindow();
    tree = await agent('GET', SOURCE);
    // It lies over the app and isn't one of its views.
    if (window) tree = { ...tree, children: [...(tree.children ?? []), { label: window }] };
  } catch (error) {
    // On a busy phone a look can fail. The next one starts over, with a new session.
    session = undefined;
    tree = { label: `(The screen can't be read: ${error.cause?.message || error.message})` };
  }
  const { width = 0, height = 0 } = tree.rect ?? {};
  const views = [];
  const add = ({ type, label, value, isEnabled, rect = { x: 0, y: 0, width: 0, height: 0 }, children = [] }) => {
    for (const child of children.toReversed()) add(child);
    const [x, y] = [rect.x + rect.width / 2, rect.y + rect.height / 2];
    // What has been scrolled off the screen is in there as well.
    if ((label || value) && x >= 0 && x <= width && y >= 0 && y <= height) {
      views.push({
        says: String(label || value).replaceAll('\u00a0', ' '),
        value,
        type,
        enabled: isEnabled !== '0',
        x,
        y,
        height: rect.height,
      });
    }
  };
  add(tree);
  return views;
}

/** The app's process, which is one of the Mac's own, or '' when it isn't running. */
function app() {
  try {
    return run('pgrep', '-f', `${PROCESS}\\.app/${PROCESS}( |$)`).trim();
  } catch {
    return '';
  }
}
let started = '';
/** Whether the app has ended since it was first seen. A new one in its place doesn't count. */
function closed() {
  const now = app();
  started ||= now;
  return now !== started;
}

const REPORTS = path.join(homedir(), 'Library/Logs/DiagnosticReports');
/** What the Mac has written down about crashes of the app and its share extension. */
const reports = () =>
  (existsSync(REPORTS) ? readdirSync(REPORTS) : []).filter((file) => /^(?:XDownloader|expo-sharing-extension)-.*\.ips$/.test(file));
const oldReports = reports();

/** What crashed since the start, and why, or ''. */
const crashed = () =>
  reports()
    .filter((file) => !oldReports.includes(file))
    .map((file) => `${file}: ${reasonIn(readFileSync(path.join(REPORTS, file), 'utf8'))}`)
    .join('\n');

/** The reason in a crash report: a line about the report, then JSON with the error and what each thread was doing. */
function reasonIn(report) {
  try {
    const { exception, asi = {}, lastExceptionBacktrace, threads, faultingThread } = JSON.parse(report.slice(report.indexOf('\n')));
    const frames = lastExceptionBacktrace ?? threads[faultingThread].frames;
    const functions = frames.map(({ symbol }) => symbol).filter(Boolean);
    return [exception.type, exception.signal, ...Object.values(asi).flat(), ...functions.slice(0, 10)].join(' | ');
  } catch {
    return report.slice(0, 2000);
  }
}

/** Why the app has closed. The report about a crash takes the Mac a moment. */
async function whyClosed() {
  for (let tries = 0; tries < 20 && !crashed(); tries++) await sleep(500);
  return crashed() || "there's no crash report, so see the app's log";
}

const saying = (exactly) => (views) => views.find(({ says }) => says === exactly);
const textBox = saying('X post link');
const skipButton = saying('Skip');
const saveButton = (views) => views.find(({ says }) => /^Save (?:\d+ |video|GIF|photo)/.test(says));
/** The button under the text box, or on a crash screen, once the app won't get any further by itself. */
const gaveUp = (views) =>
  views.find(({ says, y }) => /^(?:Retry(?! now)|Try again|Try another link|Allow access)/.test(says) && y > (textBox(views)?.y ?? 0));
/**
 * On GitHub's Macs the simulator sometimes takes longer to check a website's certificate than the app waits for an answer.
 * Then the script does what a person would: it taps Retry, this many times at most.
 */
let retries = 3;

/** Waits until `find` finds something on the screen, and says what was there when it doesn't. */
async function waitFor(what, seconds, find) {
  const until = Date.now() + seconds * 1000;
  for (;;) {
    const views = await screen();
    if (closed() || crashed()) throw new Error(`Closed before there was any ${what}: ${await whyClosed()}`);
    const found = find(views);
    if (found) return found;
    const seen = `On screen: ${JSON.stringify([...new Set(views.map(({ says }) => says))].reverse())}`;
    const button = gaveUp(views);
    if (button?.says === 'Retry' && views.some(({ says }) => says.startsWith("Couldn't reach X")) && retries-- > 0) {
      console.log(`::warning title=${name} on the iPhone::Tapped Retry. ${seen}`);
      await agent('POST', 'wda/tap', { x: button.x, y: button.y });
      await sleep(2000);
      continue;
    }
    if (button) throw new Error(`The app gave up before there was any ${what}. ${seen}`);
    if (Date.now() > until) throw new Error(`No ${what} after ${seconds} s. ${seen}`);
    await sleep(500);
  }
}

/** Taps a view, once it can be tapped and holds still. */
async function tap(what, seconds, find) {
  let last;
  const { x, y } = await waitFor(`${what} to tap`, seconds, (views) => {
    const view = find(views);
    const still = view?.enabled && last && Math.hypot(view.x - last.x, view.y - last.y) < 2;
    last = view;
    return still && view;
  });
  await agent('POST', 'wda/tap', { x, y });
}

/** Ends the app, so that it starts afresh. */
async function quit() {
  try {
    simctl('terminate', phone.udid, BUNDLE_ID);
  } catch {
    // It wasn't running.
  }
  for (let tries = 0; tries < 20 && app(); tries++) await sleep(500);
}

/** Opens the app from its icon. Returns the first screen: its text box, or Skip on the tour of an app that was never open. */
async function start() {
  simctl('launch', phone.udid, BUNDLE_ID);
  started = app() || 'gone already';
  return waitFor('text box', START_SECONDS, (views) => textBox(views) ?? skipButton(views));
}

/** The same, up to the home screen. */
async function openFromIcon() {
  const { says } = await start();
  if (says !== 'Skip') return;
  await tap('Skip', 15, skipButton);
  await waitFor('text box', 15, textBox);
}

/** Goes through the tour, a swipe back included, and sees that the next start goes without it. */
async function takeTour() {
  const step = async (number, title) => {
    await waitFor(`step ${number}`, 15, (views) => views.find(({ says }) => says.startsWith(`Step ${number} of 3. ${title}.`)));
    // Its picture plays for up to three and a half seconds.
    await sleep(4000);
    await picture(`step-${number}`);
  };
  const next = () => tap('Next', 15, saying('Next'));
  if ((await start()).says !== 'Skip') throw new Error('The first start shows no tour');
  await step(1, 'Share a video from X');
  await next();
  await step(2, 'Or copy its link');
  // The only way back on an iPhone.
  await agent('POST', 'wda/dragfromtoforduration', { fromX: 60, fromY: 300, toX: 340, toY: 300, duration: 0 });
  await step(1, 'Share a video from X');
  await next();
  await step(2, 'Or copy its link');
  await next();
  await step(3, 'Then tap Save');
  await tap('Get started', 15, saying('Get started'));
  await waitFor('text box', 15, textBox);
  await waitFor('way back to the tour', 15, saying('How it works'));
  await picture('home');
  const title = (views) => views.find(({ says, type }) => says === APP && type !== 'Application');
  const { y } = await waitFor('title', 15, title);

  await quit();
  if ((await start()).says === 'Skip') throw new Error('The tour is back at the second start');
  await sleep(1000);
  const usual = (await waitFor('title', 15, title)).y;
  if (y !== usual) throw new Error(`After the tour the title is at ${y}, and at the next start at ${usual}`);
  console.log('The tour shows once, and leads to the home screen');
  await showIcon().catch((error) => console.log(`::warning title=No picture of the icon::${error.message}`));
}

/**
 * Photographs the first two pages of the phone's Home Screen: how the app's name looks under its icon is something to see.
 * A new app lands on one of them.
 */
async function showIcon() {
  await ask('POST', 'wda/homescreen');
  await picture('home-screen-1');
  await agent('POST', 'wda/dragfromtoforduration', { fromX: 340, fromY: 300, toX: 60, toY: 300, duration: 0 });
  await picture('home-screen-2');
}

/** Opens the keyboard, which lifts the text box. It has to take taps up there: one that goes past it closes the keyboard. */
async function openKeyboard() {
  const resting = await waitFor('text box', 15, textBox);
  const lifted = (views) => {
    const box = textBox(views);
    return box?.y < resting.y - 100 ? box : undefined;
  };
  await tap('text box', 15, textBox);
  await tap('text box above the keyboard', 15, lifted);
  await sleep(1500);
  if (!lifted(await screen())) throw new Error('A tap on the text box above the keyboard went past it');
  await picture('keyboard');
  // Everything beside the Dock is the canvas, where a tap closes the keyboard.
  await agent('POST', 'wda/tap', { x: resting.x, y: 150 });
  await waitFor('text box back in its place', 15, (views) => textBox(views)?.y > resting.y - 5);
}

/** Opens the link with the app, as its share extension does (plugins/with-x-video.js). */
async function share() {
  const text = encodeURI(link).replace(/[&=]/g, encodeURIComponent);
  const args = ['simctl', 'openurl', phone.udid, `xvideo://expo-sharing?text=${text}`];
  // Nothing waits for it to end: iOS may ask "Open in “X Downloader”?" first, which is answered along the way.
  execFile('xcrun', args, (error) => {
    if (error) console.log(`::warning title=The link wasn't opened::${error.message.trim().split('\n').pop()}`);
  });
  await waitFor('text box', START_SECONDS, textBox);
}

/** The system's Paste button. iOS may keep it from being read, but it's always in the same place: 46 points below the box. */
function pasteButton(views) {
  const box = textBox(views);
  return saying('Paste')(views) ?? (box && { ...box, enabled: true, y: box.y + box.height / 2 + 46 });
}

/** Opens the app with the link on the clipboard, and takes it up on its offer. */
async function paste() {
  await agent('POST', 'wda/setPasteboard', { contentType: 'url', content: Buffer.from(link).toString('base64') });
  await openFromIcon();
  await waitFor('offer of the copied link', 20, (views) => views.find(({ says }) => says.startsWith('Copied a link?')));
  await picture('offered');
  await tap('Paste button', 20, pasteButton);
}

/** Shares the post from the app with the app. One photo is left out first, which a post that comes in anew undoes. */
async function shareAgain() {
  const all = (await waitFor('Save button', 90, saveButton)).says;
  await tap('first photo', 15, (views) => views.find(({ says }) => /^Photo 1 of \d+$/.test(says)));
  await waitFor('Save button for the other photos', 15, (views) => saveButton(views) && saveButton(views).says !== all);
  await tap('menu', 15, saying('More options for this post'));
  await tap('Share Link in the menu', 15, saying('Share Link'));
  await waitFor(`${APP} in the share sheet`, 30, iconInSheet);
  await picture('share-sheet');
  writeFileSync(path.join(folder, 'share-sheet.json'), JSON.stringify(tree, null, 1));
  await tap(`${APP} in the share sheet`, 15, iconInSheet);
}

/**
 * The app's icon in the share sheet. iOS draws the sheet in a process of its own and says where things are on the sheet, not
 * on the screen. The sheet floats at the bottom, as far from that edge as from the sides.
 */
function iconInSheet(views) {
  const icon = views.find(({ says, type }) => says === APP && ['Cell', 'Button', 'Icon'].includes(type));
  if (!icon) return undefined;
  const { width, height } = tree.rect;
  const sheets = [];
  const look = ({ rect, children = [] }) => {
    if (rect?.x === 0 && rect.y === 0 && rect.width < width && rect.width > width / 2 && rect.height < height) sheets.push(rect);
    for (const child of children) look(child);
  };
  look(tree);
  const [sheet] = sheets;
  if (!sheet || icon.y > height / 2) return icon;
  const margin = (width - sheet.width) / 2;
  return { ...icon, x: icon.x + margin, y: icon.y + height - sheet.height - margin };
}

/** How far the download is, or undefined when none is running. */
function progress(views) {
  const bar = views.find(({ says, value }) => says.startsWith('Downloading ') && /^\d+ percent/.test(value));
  return bar && { percent: Number.parseInt(bar.value, 10) };
}

/**
 * Leaves the app in the middle of the download, for longer than one that gets no bytes may take, and comes back. iOS goes on
 * with it meanwhile, so there has to be a lot more of it then, or all of it, and soon: a download that stood still, or starts
 * over, gets about one percent a second at the workflow's speed.
 */
async function goAway(saved) {
  const left = await waitFor('progress', 60, progress);
  await ask('POST', 'wda/homescreen');
  await sleep(60_000);
  await agent('POST', 'wda/apps/activate', { bundleId: BUNDLE_ID });
  const since = Date.now();
  const back = await waitFor(`download that went on from ${left.percent} percent meanwhile`, 15, (views) => {
    if (saved().length > 0) return { percent: 100 };
    const now = progress(views);
    return now?.percent > left.percent + 30 ? now : undefined;
  });
  const seconds = ((Date.now() - since) / 1000).toFixed(1);
  console.log(`Left at ${left.percent} percent, and ${seconds} s after the return it was at ${back.percent}`);
  await picture('back');
}

/** The photo library, a folder on the Mac. */
const LIBRARY = path.join(phone.dataPath, 'Media/DCIM');
const kindOf = (file) => path.extname(file).slice(1).toLowerCase().replace('jpeg', 'jpg');
const library = () => (existsSync(LIBRARY) ? readdirSync(LIBRARY, { recursive: true }) : []).filter(kindOf);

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

/** Taps Save, and checks the files that land in the photo library. */
async function saveFiles() {
  const before = new Set(library());
  const added = () => library().filter((file) => !before.has(file));
  const since = Date.now();
  const { says } = await waitFor('Save button', 90, saveButton);
  console.log(`Ready after ${((Date.now() - since) / 1000).toFixed(1)} s: "${says}"`);
  // The post comes in with a fade, and has to be there when that's over.
  await waitFor('picture of the post', 15, (views) => views.find((view) => /^(?:Video|GIF|Photo)(?: \d+ of \d+)?(?:,|$)/.test(view.says)));
  await picture('ready');
  await tap('Save button', 15, saveButton);
  if (mode === AWAY) await goAway(added);

  await waitFor(`set of ${expected.length} new files in Photos`, 120, () => added().length >= expected.length);
  await waitFor('saved file in the list', 30, (views) => {
    const busy = views.some((view) => /^(?:Saving|Downloading) /.test(view.says));
    return !busy && views.find((view) => /, Saved(?:,|$)/.test(view.says));
  });
  await picture('saved');

  const files = added();
  if (files.map(kindOf).sort().join() !== expected.join()) throw new Error(`Expected ${expected.join(', ')}, got ${files.join(', ')}`);
  for (const file of files) {
    const copy = path.join(folder, path.basename(file));
    copyFileSync(path.join(LIBRARY, file), copy);
    const bytes = readFileSync(copy);
    if (!WHOLE[kindOf(file)]?.(bytes)) throw new Error(`${file} isn't a whole ${kindOf(file)}`);
    console.log(`Saved ${file}, ${(bytes.length / 1e6).toFixed(1)} MB`);
    // The workflow keeps the folder.
    if (bytes.length > 50e6) rmSync(copy);
  }
}

/**
 * Marks a saved photo the way X marks a sensitive post, in the app's storage, which is a folder on the Mac. How well its
 * picture is covered is something to see.
 */
function markSensitive() {
  const data = simctl('get_app_container', phone.udid, BUNDLE_ID, 'data').trim();
  const storage = path.join(data, 'Library/Application Support', BUNDLE_ID, 'RCTAsyncLocalStorage_V1');
  let marked = false;
  for (const file of readdirSync(storage)) {
    const text = readFileSync(path.join(storage, file), 'utf8');
    // A long value has a file of its own. A short one stands in the list of all, with its quotes escaped.
    const changed = text.replace(/(\\?")type(\\?":\\?"photo)/, '$1sensitive$1:true,$1type$2');
    if (changed === text) continue;
    writeFileSync(path.join(storage, file), changed);
    marked = true;
  }
  if (!marked) console.log('::warning title=No covered picture::No saved photo in the app’s storage');
}

/** The home screen without a history. At the end of one, too, there is a way to the tour. */
const emptyHome = (views) => (saying('History')(views) ? undefined : saying('How it works')(views));

/**
 * Starts the app afresh. Its history has to know what was saved, and a tap has to lead back to the post, with this one of its
 * items selected. Once cleared it has to stay empty.
 */
async function tryHistory() {
  const ENTRY = /^(?:Video|GIF|Photo)(?: \d+ of \d+)? from .+, [\d.]+ \w*bytes?$/;
  const entry = (views) => views.find((view) => ENTRY.test(view.says));
  await quit();
  // While a link is on the clipboard, the Dock offers it, and the home screen goes without its way to the tour.
  await agent('POST', 'wda/setPasteboard', { contentType: 'plaintext', content: Buffer.from('-').toString('base64') });
  markSensitive();
  await start();
  const { says } = await waitFor('saved file in the history', 30, entry);
  await waitFor('title over the history', 15, saying('History'));
  await picture('history');
  await tap('saved file in the history', 15, entry);
  const save = await waitFor('Save button of the post from the history', 90, saveButton);
  await picture('from-history');
  await tap('× that clears the link', 15, saying('Clear link'));

  await tap('Clear button of the history', 15, saying('Clear history'));
  await waitFor('home screen without a history', 30, emptyHome);
  await quit();
  await start();
  await waitFor('home screen without a history after a restart', 30, emptyHome);
  console.log(`The history knows "${says}" after a restart, leads to "${save.says}", and stays empty once it's cleared`);
}

async function readWords() {
  const { says } = await waitFor(`"${words}"`, 90, (views) => views.find((view) => view.says.includes(words)));
  console.log(`Says "${says}"`);
  await picture('says');
}

try {
  await quit();
  if (mode === TOUR) {
    await takeTour();
  } else if (mode === COPIED) {
    await paste();
  } else {
    if (mode === WHILE_OPEN || mode === SHARE_SHEET) await openFromIcon();
    if (mode === WHILE_OPEN) {
      await picture('open');
      await openKeyboard();
    }
    await share();
    if (mode === SHARE_SHEET) await shareAgain();
  }
  if (mode !== TOUR) await (words === undefined ? saveFiles() : readWords());
  if (mode === COPIED) await tryHistory();
  if (crashed()) throw new Error(crashed());
} catch (error) {
  await picture('failed').catch(() => {});
  writeFileSync(path.join(folder, 'failed.json'), JSON.stringify(tree ?? null, null, 1));
  // GitHub puts this sentence at the top of the run. A line break in it is spelled %0A.
  console.log(`::error title=${name} on the iPhone::${error.message.replaceAll('%', '%25').replaceAll('\n', '%0A')}`);
  process.exitCode = 1;
}
// The program that opened the link might still be waiting.
process.exit();
