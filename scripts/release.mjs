#!/usr/bin/env node
/**
 * Prepares a release: bumps the version, dates the changelog, commits and tags.
 *
 *   npm run release -- patch        # 1.2.3 → 1.2.4
 *   npm run release -- minor        # 1.2.3 → 1.3.0
 *   npm run release -- major        # 1.2.3 → 2.0.0
 *   npm run release -- 1.5.0        # explicit version
 *   npm run release -- patch --dry-run
 *
 * After a prerelease the bumps work like `npm version`: from 1.3.0-beta.1, patch, minor and 1.3.0 all
 * give 1.3.0, and major gives 2.0.0.
 *
 * Then push the commit and tag (`git push --follow-tags --atomic`): the Release workflow builds the apps and publishes the
 * GitHub release, with the changelog section as its notes. Without --atomic the tag would arrive even when GitHub refuses
 * the commit, because `main` has moved on.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const bump = args.find((arg) => !arg.startsWith('--'));

const fail = (message) => {
  console.error(`release: ${message}`);
  process.exit(1);
};
const git = (...command) => execFileSync('git', command, { encoding: 'utf8' }).trim();

if (!bump) fail('say which version to release: patch, minor, major or x.y.z');

const pkgPath = new URL('../package.json', import.meta.url);
const lockPath = new URL('../package-lock.json', import.meta.url);
const changelogPath = new URL('../CHANGELOG.md', import.meta.url);

const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
// x.y.z, optionally with a prerelease (1.3.0-beta.1) and build metadata (+abc).
const parsed = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/.exec(pkg.version);
if (!parsed) fail(`can't read the current version "${pkg.version}"`);
const current = parsed.slice(1, 4).map(Number);
const prerelease = parsed[4] !== undefined;
// The final version a prerelease leads to: 1.3.0 for 1.3.0-beta.1.
const base = current.join('.');

let next;
if (bump === 'major') next = prerelease && current[1] === 0 && current[2] === 0 ? base : `${current[0] + 1}.0.0`;
else if (bump === 'minor') next = prerelease && current[2] === 0 ? base : `${current[0]}.${current[1] + 1}.0`;
else if (bump === 'patch') next = prerelease ? base : `${current[0]}.${current[1]}.${current[2] + 1}`;
else if (/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(bump)) next = bump;
else fail(`"${bump}" isn't patch, minor, major or a plain x.y.z version`);

const [a, b, c] = next.split('.').map(Number);
const encode = (x, y, z) => x * 1_000_000 + y * 1_000 + z;
const order = encode(a, b, c) - encode(...current);
// Equal is fine for a prerelease's final version (1.3.0 after 1.3.0-beta.1), or to tag the current
// version as it is.
if (order < 0 || (order === 0 && !prerelease && next !== pkg.version)) fail(`${next} must be newer than ${pkg.version}`);
if (b > 999 || c > 999) fail('minor and patch must stay below 1000 (they are packed into the build number)');

if (git('status', '--porcelain')) fail('commit or stash your changes first');
if (git('tag', '--list', `v${next}`)) fail(`tag v${next} already exists`);

const changelog = readFileSync(changelogPath, 'utf8');
// A version must not get two sections: the current one, tagged as it is, can have its own already.
const section = new RegExp(`^## \\[${next.replaceAll('.', '\\.')}\\]`, 'm');
if (section.test(changelog)) fail(`CHANGELOG.md already has a "## [${next}]" section`);
const unreleased = /^## \[Unreleased\][^\n]*\n([\s\S]*?)(?=^## \[|^\[[^\]]+\]:\s|(?![\s\S]))/m.exec(changelog);
if (!unreleased?.[1].trim()) fail('CHANGELOG.md needs notes under "## [Unreleased]" first');

const today = new Date().toISOString().slice(0, 10);
const notes = unreleased[1].trim();
// Spliced in by position: String.replace would expand `$&`, `$'` or `$$` in the notes.
const updated =
  changelog.slice(0, unreleased.index) +
  `## [Unreleased]\n\n## [${next}] - ${today}\n\n${notes}\n\n` +
  changelog.slice(unreleased.index + unreleased[0].length);

console.log(`Releasing ${pkg.version} → ${next}${dryRun ? ' (dry run)' : ''}`);
if (dryRun) {
  console.log(`\n${notes}\n`);
  process.exit(0);
}

pkg.version = next;
writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
try {
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  lock.version = next;
  if (lock.packages?.['']) lock.packages[''].version = next;
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
} catch {
  // No lockfile: nothing to update.
}
writeFileSync(changelogPath, updated);

git('add', 'package.json', 'CHANGELOG.md', ...(git('ls-files', 'package-lock.json') ? ['package-lock.json'] : []));
git('commit', '-m', `chore(release): v${next}`);
git('tag', '-a', `v${next}`, '-m', `X Downloader ${next}`);
console.log(`Tagged v${next}. Publish it with:\n\n  git push --follow-tags --atomic\n`);
