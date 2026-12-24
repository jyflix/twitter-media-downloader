#!/usr/bin/env node
/**
 * Does the app save a real X post? Runs the APK on the connected Android device or emulator, the way someone uses it:
 * shares a post's link with the app, taps Save, and looks for the files in the gallery.
 *
 *   node scripts/check-android.mjs <link> <files> [name] [--while-open]    # the app must be installed
 *
 * <files> is what the post holds, in any order: "mp4,jpg". For a link that can't work it's what the app should say:
 * "says:Couldn't reach X". Screenshots and the saved files go to android-check/<name>.
 * The share starts the app, or with --while-open reaches it while it's open on the screen, which Android does another way.
 * The Android workflow runs it on an emulator (.github/workflows/check-android.yml).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const PACKAGE = 'com.jyflix.xvideo';
const ALBUM = '/sdcard/Pictures/Downloader';

const WHILE_OPEN = '--while-open';
const whileOpen = process.argv.includes(WHILE_OPEN);
const [link, holds, name = 'post'] = process.argv.slice(2).filter((argument) => argument !== WHILE_OPEN);
if (!link || !holds) {
  console.error('Usage: node scripts/check-android.mjs <link> <files, e.g. mp4,jpg, or says:words> [name] [--while-open]');
  process.exit(2);
}
const words = holds.startsWith('says:') ? holds.slice('says:'.length) : undefined;
const expected = holds.split(',').sort();
const folder = path.join('android-check', name);
mkdirSync(folder, { recursive: true });

const adb = (...args) => execFileSync('adb', args, { maxBuffer: 64 * 1024 * 1024 });
const shell = (command) => adb('shell', command).toString();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const screenshot = (step) => writeFileSync(path.join(folder, `${step}.png`), adb('exec-out', 'screencap', '-p'));

const ENTITIES = { '&quot;': '"', '&apos;': "'", '&#39;': "'", '&lt;': '<', '&gt;': '>', '&amp;': '&' };
const decode = (text) => text.replace(/&(?:quot|apos|#39|lt|gt|amp);/g, (entity) => ENTITIES[entity]);

/** Everything on screen: what each view says, and where it is. */
function screen() {
  let xml;
  try {
    // While something still moves there's no dump, and no error either: then the file is missing.
    xml = shell('rm -f /sdcard/screen.xml; uiautomator dump /sdcard/screen.xml > /dev/null 2>&1; cat /sdcard/screen.xml 2> /dev/null');
  } catch {
    return [];
  }
  return Array.from(xml.matchAll(/<node [^>]*>/g), ([node]) => {
    const attribute = (key) => decode(new RegExp(` ${key}="([^"]*)"`).exec(node)?.[1] ?? '');
    const [left, top, right, bottom] = (attribute('bounds').match(/\d+/g) ?? []).map(Number);
    return { says: attribute('content-desc') || attribute('text'), x: (left + right) / 2, y: (top + bottom) / 2 };
  }).filter(({ says }) => says);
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
  return shell(`ls ${ALBUM} 2>/dev/null || true`)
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

const crashed = () => {
  const crashes = adb('logcat', '-d', '-b', 'crash').toString();
  return crashes.includes(PACKAGE) ? crashes : '';
};

const activity = `-n ${PACKAGE}/.MainActivity`;

/** Shares the link with the app, freshly started. */
async function share() {
  shell(`am force-stop ${PACKAGE}`);
  adb('logcat', '-c');
  if (whileOpen) {
    shell(`am start -W ${activity} -a android.intent.action.MAIN -c android.intent.category.LAUNCHER`);
    started = app();
    await waitFor('Save screen', 60, () => screen().find(({ says }) => says === 'Save controls'));
  }
  shell(`am start -W ${activity} -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT '${link}'`);
  // Otherwise the share has started the app afresh, which is the other way in.
  if (whileOpen && !running()) throw new Error('The app closed before the link was shared');
  started = app();
}

/** Taps Save, and checks the files that land in the gallery. */
async function saveFiles() {
  const before = new Set(album());
  const added = () => album().filter((file) => !before.has(file));
  const since = Date.now();
  const save = await waitFor('Save button', 90, () => screen().find(({ says }) => /^Save (?:\d+ |video|GIF|photo)/.test(says)));
  console.log(`Ready after ${((Date.now() - since) / 1000).toFixed(1)} s: "${save.says}"`);
  screenshot('ready');
  shell(`input tap ${Math.round(save.x)} ${Math.round(save.y)}`);

  await waitFor(`${expected.length} saved files`, 120, () => added().length >= expected.length);
  await sleep(2000);
  screenshot('saved');

  const kindOf = (file) => path.extname(file).slice(1).toLowerCase();
  const files = added();
  if (files.map(kindOf).sort().join() !== expected.join()) throw new Error(`Expected ${expected.join(', ')}, got ${files.join(', ')}`);
  for (const file of files) {
    adb('pull', `${ALBUM}/${file}`, folder);
    const bytes = readFileSync(path.join(folder, file));
    if (!WHOLE[kindOf(file)]?.(bytes)) throw new Error(`${file} isn't a whole ${kindOf(file)}`);
    console.log(`Saved ${file}, ${(bytes.length / 1e6).toFixed(1)} MB`);
  }
}

async function readWords() {
  const { says } = await waitFor(`"${words}"`, 90, () => screen().find((view) => view.says.includes(words)));
  console.log(`Says "${says}"`);
  screenshot('says');
}

for (let attempt = 1; ; attempt++) {
  try {
    await share();
    await (words === undefined ? saveFiles() : readWords());
    break;
  } catch (error) {
    // On a fresh emulator, Google Play services restart soon after the first start, and Android ends every app that is
    // using them. That isn't the app's doing.
    if (attempt > 1 || running() || crashed()) throw error;
    console.log(`${error.message}, without having crashed: Android ended it. Once more.`);
  }
}

if (crashed()) throw new Error(`The app crashed:\n${crashed()}`);
