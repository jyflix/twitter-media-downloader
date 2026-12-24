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

/** Puts wrapped lines back together: unlike in a file, GitHub shows every line break of release notes. */
const unwrapped = (text) =>
  text
    .split(/(^```[\s\S]*?^```$)/m)
    .map((part) => (part.startsWith('```') ? part : part.replace(/(\S)\n(?!\n|\s*(?:[-*+>#|]|\d+\. |```))[ \t]*/g, '$1 ')))
    .join('');

let notes = body;
if (flags.includes('--with-install')) {
  const { homepage } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const iphone = flags.includes('--with-ios')
    ? `

**iPhone and iPad** (iOS 16.4 or newer): \`Downloader-${version}-ios-unsigned.ipa\`. It isn't in the App Store, so install it with
AltStore, SideStore, Sideloadly or TrollStore. Step by step: [Installing on iPhone](${homepage}#iphone-and-ipad).`
    : '';
  // The download comes first: that's what most people are here for.
  notes = unwrapped(`## Download

**Android** (7.0 or newer): download one of these on your phone and open it. Android may ask you to allow installs from your browser.

| File | For |
| --- | --- |
| \`Downloader-${version}-android-arm64-v8a.apk\` | Almost every phone made since 2017 (**recommended**) |
| \`Downloader-${version}-android-armeabi-v7a.apk\` | Older 32-bit phones |
| \`Downloader-${version}-android-universal.apk\` | Not sure? It works on both, but is a bigger download |

You already have Downloader? Install the new version over the old one. Your files stay where they are.${iphone}

Want to check your download? Compare it with \`SHA256SUMS.txt\`: \`shasum -a 256 <file>\`.

## What's new

${body}

---

No accounts, no sign-in, no tracking. Downloader talks only to the hosts it needs to find a post and download it:
FxTwitter's public API, X's own page for embedded posts and VxTwitter's public API for the post, X's media servers for the files, and
\`t.co\`, \`pic.x.com\` and \`pic.twitter.com\` to see where a short link points (one hop at a time, never followed off X). It looks
posts up without cookies.`);
}

process.stdout.write(`${notes}\n`);
