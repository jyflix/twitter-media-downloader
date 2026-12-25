#!/usr/bin/env node
/**
 * Prints the release notes for a version from CHANGELOG.md (Keep a Changelog format).
 *
 *   node scripts/release-notes.mjs 1.2.0                             # just the changelog section
 *   node scripts/release-notes.mjs 1.2.0 --with-install              # plus how to download and install it, for GitHub
 *   node scripts/release-notes.mjs 1.2.0 --with-install --with-ios   # the same, when the release has an iPhone app
 *
 * Exits with an error when the changelog has no section for the version, so a release can't ship
 * without notes.
 */
import { readFileSync } from 'node:fs';

const [version, ...flags] = process.argv.slice(2);
if (!version) {
  console.error('Usage: node scripts/release-notes.mjs <version> [--with-install [--with-ios]]');
  process.exit(2);
}

const changelog = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const heading = new RegExp(`^## \\[${escaped}\\][^\\n]*$`, 'm');
const match = heading.exec(changelog);
if (!match) {
  console.error(`CHANGELOG.md has no "## [${version}]" section. Add one before releasing.`);
  process.exit(1);
}
const rest = changelog.slice(match.index + match[0].length);
const end = rest.search(/^## \[|^\[[^\]]+\]:\s/m);
const body = (end === -1 ? rest : rest.slice(0, end)).trim();
if (!body) {
  console.error(`The "## [${version}]" section in CHANGELOG.md is empty.`);
  process.exit(1);
}

/**
 * Puts wrapped lines back together: unlike in a file, GitHub shows every line break of release notes. What is no wrapped
 * line stays as it is: code blocks, headings, tables, and whatever starts something of its own.
 */
function unwrapped(text) {
  const lines = [];
  /** The code block we're in ends with this. */
  let fence = '';
  /** Whether the next line can go on with the last one. */
  let open = false;
  for (const line of text.split('\n')) {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    const code = fence !== '' || mark !== undefined;
    const startsAnew = !line.trim() || /^\s*(?:[-*+] |-{3}|#{1,6} |[>|]|\d+[.)] )/.test(line);
    if (open && !code && !startsAnew) lines.push(`${lines.pop()} ${line.trimStart()}`);
    else lines.push(line);
    if (!fence) fence = mark ?? '';
    else if (mark?.startsWith(fence)) fence = '';
    // Two spaces or a backslash at the end are a line break that's meant.
    open = !code && !/^\s*(?:#{1,6} |$)|\||\\$|\s$/.test(line);
  }
  return lines.join('\n');
}

let notes = body;
if (flags.includes('--with-install')) {
  const { homepage } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  /** A file of the release as a link, so that a tap on its name downloads it. */
  const file = (kind) => {
    const name = `X-Downloader-${version}-${kind}`;
    return `[\`${name}\`](${homepage}/releases/download/v${version}/${name})`;
  };
  const iphone = flags.includes('--with-ios')
    ? `

**iPhone and iPad** (iOS 16.4 or newer): ${file('ios-unsigned.ipa')}. It isn't in the App Store, so install it with
AltStore, SideStore, Sideloadly or TrollStore. Step by step: [Installing on iPhone](${homepage}#iphone-and-ipad).`
    : '';
  // The download comes first: that's what most people are here for.
  notes = unwrapped(`## Download

**Android** (7.0 or newer): tap one of these on your phone, and open it when it's downloaded. Android may ask you to allow installs from your browser.

| File | For |
| --- | --- |
| ${file('android-arm64-v8a.apk')} | Almost every phone made since 2017 (**recommended**) |
| ${file('android-armeabi-v7a.apk')} | Older 32-bit phones |
| ${file('android-universal.apk')} | Not sure? It works on both, but is a bigger download |

You already have X Downloader? Install the new version over the old one. Your files stay where they are.${iphone}

Want to check your download? Compare it with \`SHA256SUMS.txt\`: \`shasum -a 256 <file>\`.

## What's new

${body}

---

No accounts, no ads, no tracking. [What X Downloader talks to, and what it remembers](${homepage}#privacy).`);
}

process.stdout.write(`${notes}\n`);
