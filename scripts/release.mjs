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
 * Then push the commit and tag (`git push --follow-tags`); the Release workflow builds the APKs and
 * the IPA and publishes the GitHub release with the changelog section as its notes.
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
const current = pkg.version.split('-')[0].split('.').map(Number);
if (current.length !== 3 || current.some(Number.isNaN)) fail(`can't read the current version "${pkg.version}"`);

let next;
if (bump === 'major') next = `${current[0] + 1}.0.0`;
else if (bump === 'minor') next = `${current[0]}.${current[1] + 1}.0`;
else if (bump === 'patch') next = `${current[0]}.${current[1]}.${current[2] + 1}`;
else if (/^\d+\.\d+\.\d+$/.test(bump)) next = bump;
else fail(`"${bump}" isn't patch, minor, major or a plain x.y.z version`);

const [a, b, c] = next.split('.').map(Number);
const encode = (x, y, z) => x * 1_000_000 + y * 1_000 + z;
if (encode(a, b, c) <= encode(...current) && !(bump === next && next === pkg.version)) {
  fail(`${next} must be newer than ${pkg.version}`);
}
if (b > 999 || c > 999) fail('minor and patch must stay below 1000 (they are packed into the build number)');

if (git('status', '--porcelain')) fail('commit or stash your changes first');
if (git('tag', '--list', `v${next}`)) fail(`tag v${next} already exists`);

const changelog = readFileSync(changelogPath, 'utf8');
const unreleased = /^## \[Unreleased\][^\n]*\n([\s\S]*?)(?=^## \[|^\[[^\]]+\]:\s|(?![\s\S]))/m.exec(changelog);
if (!unreleased?.[1].trim()) fail('CHANGELOG.md needs notes under "## [Unreleased]" first');

const today = new Date().toISOString().slice(0, 10);
const updated = changelog.replace(unreleased[0], `## [Unreleased]\n\n## [${next}] - ${today}\n\n${unreleased[1].trim()}\n\n`);

console.log(`Releasing ${pkg.version} → ${next}${dryRun ? ' (dry run)' : ''}`);
if (dryRun) {
  console.log(`\n${unreleased[1].trim()}\n`);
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
git('tag', '-a', `v${next}`, '-m', `X Video ${next}`);
console.log(`Tagged v${next}. Publish it with:\n\n  git push --follow-tags\n`);
