/**
 * scripts/release.mjs and scripts/release-notes.mjs, run for real in throwaway git repositories that hold
 * a copy of both scripts, a package.json and a CHANGELOG.md.
 */
import { afterEach, describe, expect, it } from 'vitest';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const fs: {
  copyFileSync(from: string, to: string): void;
  mkdirSync(directory: string, options: { recursive: true }): void;
  mkdtempSync(prefix: string): string;
  readFileSync(file: string, encoding: 'utf8'): string;
  rmSync(file: string, options: { recursive: true; force: true }): void;
  writeFileSync(file: string, data: string): void;
} = nodeRequire('node:fs');
const { tmpdir }: { tmpdir(): string } = nodeRequire('node:os');
const path: { dirname(file: string): string; join(...parts: string[]): string } = nodeRequire('node:path');
const {
  spawnSync,
}: {
  spawnSync(
    command: string,
    args: string[],
    options: { cwd: string; encoding: 'utf8'; env: Record<string, string | undefined> },
  ): { status: number | null; stdout: string; stderr: string };
} = nodeRequire('node:child_process');
const { env: processEnv, execPath }: { env: Record<string, string | undefined>; execPath: string } = nodeRequire('node:process');

const ROOT = path.dirname(nodeRequire.resolve('../../package.json'));
// A fixed identity, and nothing from the machine running the tests: no global or system git config (signing,
// hooks), and no GIT_DIR or GIT_INDEX_FILE (set inside git hooks), which would point the commits at this repository.
const ENV = {
  ...Object.fromEntries(Object.entries(processEnv).filter(([name]) => !name.startsWith('GIT_'))),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Release Test',
  GIT_AUTHOR_EMAIL: 'release-test@example.com',
  GIT_COMMITTER_NAME: 'Release Test',
  GIT_COMMITTER_EMAIL: 'release-test@example.com',
};
const TODAY = new Date().toISOString().slice(0, 10);
const HOMEPAGE = 'https://github.com/someone/app';
const NOTES = '### Fixed\n\n- Saving works again.';
const changelog = (notes = NOTES, older = '## [0.9.0] - 2026-01-01\n\n- Older notes.\n') =>
  `# Changelog\n\n## [Unreleased]\n\n${notes}\n\n${older}`;

const projects: string[] = [];

function git(cwd: string, ...args: string[]): string {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: ENV });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout.trim();
}

/** A committed project at `version` with the given CHANGELOG.md. */
function project(version: string, log: string): string {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'x-video-release-'));
  projects.push(dir);
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  for (const script of ['release.mjs', 'release-notes.mjs']) {
    fs.copyFileSync(path.join(ROOT, 'scripts', script), path.join(dir, 'scripts', script));
  }
  fs.writeFileSync(path.join(dir, 'package.json'), `${JSON.stringify({ name: 'x-video', version, homepage: HOMEPAGE }, null, 2)}\n`);
  fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), log);
  git(dir, 'init', '-q');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'init');
  return dir;
}

function node(dir: string, ...args: string[]) {
  const result = spawnSync(execPath, args, { cwd: dir, encoding: 'utf8', env: ENV });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const read = (dir: string, file: string) => fs.readFileSync(path.join(dir, file), 'utf8');

afterEach(() => {
  for (const dir of projects.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('scripts/release-notes.mjs', () => {
  it('for GitHub: starts with the download, and puts wrapped lines back together', () => {
    const section = [
      'A first line',
      'and its second.',
      '',
      '### Added',
      '',
      '- One thing that is',
      '  wrapped.',
      '- Another:',
      '  ```bash',
      '  one',
      '  two',
      '  ```',
      '### Fixed',
      'A text right below its heading.',
    ];
    const dir = project('1.2.3', changelog('- Next.', `## [1.2.3] - 2026-12-24\n\n${section.join('\n')}\n`));

    const { stdout } = node(dir, 'scripts/release-notes.mjs', '1.2.3', '--with-install');

    expect(stdout.startsWith('## Download\n')).toBe(true);
    // A tap on a file's name downloads it.
    const name = 'X-Downloader-1.2.3-android-universal.apk';
    expect(stdout).toContain(`| [\`${name}\`](${HOMEPAGE}/releases/download/v1.2.3/${name}) | Not sure?`);
    const whatsNew = [
      'A first line and its second.',
      '',
      '### Added',
      '',
      '- One thing that is wrapped.',
      '- Another:',
      '  ```bash',
      '  one',
      '  two',
      '  ```',
      '### Fixed',
      'A text right below its heading.',
    ];
    expect(stdout).toContain(`## What's new\n\n${whatsNew.join('\n')}\n\n---`);
  });
});

describe('scripts/release.mjs', { timeout: 30_000 }, () => {
  it.each([
    ['1.2.3', 'patch', '1.2.4'],
    ['1.2.3', 'minor', '1.3.0'],
    ['1.2.3', 'major', '2.0.0'],
    // After a prerelease, like `npm version`: the bump that the prerelease already made is not made again.
    ['1.3.0-beta.1', 'patch', '1.3.0'],
    ['1.3.0-beta.1', 'minor', '1.3.0'],
    ['1.3.0-beta.1', '1.3.0', '1.3.0'],
    ['1.3.0-beta.1', 'major', '2.0.0'],
    ['1.3.1-beta.1', 'patch', '1.3.1'],
    ['1.3.1-beta.1', 'minor', '1.4.0'],
    ['2.0.0-rc.1', 'minor', '2.0.0'],
    ['2.0.0-rc.1', 'major', '2.0.0'],
  ])('from %s, %s releases %s', (current, bump, next) => {
    const dir = project(current, changelog());

    const result = node(dir, 'scripts/release.mjs', bump, '--dry-run');

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`Releasing ${current} → ${next} (dry run)`);
  });

  it('refuses a version older than the prerelease it follows', () => {
    const dir = project('1.3.0-beta.1', changelog());

    const result = node(dir, 'scripts/release.mjs', '1.2.9', '--dry-run');

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('1.2.9 must be newer than 1.3.0-beta.1');
  });

  it('moves the notes into the new section exactly as written, $ patterns included', () => {
    const notes = "- Prices like $5 & $10, and $&, $', $`, $$ or $1, stay as typed.";
    const dir = project('1.0.0', changelog(notes));

    const result = node(dir, 'scripts/release.mjs', 'patch');

    expect(result.status).toBe(0);
    expect(read(dir, 'CHANGELOG.md')).toBe(
      `# Changelog\n\n## [Unreleased]\n\n## [1.0.1] - ${TODAY}\n\n${notes}\n\n## [0.9.0] - 2026-01-01\n\n- Older notes.\n`,
    );
    expect(JSON.parse(read(dir, 'package.json')).version).toBe('1.0.1');
    expect(git(dir, 'tag', '--list')).toBe('v1.0.1');
    expect(node(dir, 'scripts/release-notes.mjs', '1.0.1').stdout).toBe(`${notes}\n`);
  });

  it('refuses to give a version a second changelog section', () => {
    // The first release: package.json and CHANGELOG.md already say 1.0.0.
    const log = changelog(NOTES, '## [1.0.0] - 2026-12-13\n\nThe first release.\n');
    const dir = project('1.0.0', log);

    const result = node(dir, 'scripts/release.mjs', '1.0.0');

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('CHANGELOG.md already has a "## [1.0.0]" section');
    expect(read(dir, 'CHANGELOG.md')).toBe(log);
    expect(git(dir, 'tag', '--list')).toBe('');
  });
});
