/**
 * The publish job of .github/workflows/release.yml. Its shell steps are read from the workflow file and
 * run with bash, as the runner does, against fake build outputs and a fake `gh` that records its arguments.
 */
import { afterEach, describe, expect, it } from 'vitest';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const fs: {
  chmodSync(file: string, mode: number): void;
  existsSync(file: string): boolean;
  mkdirSync(directory: string, options: { recursive: true }): void;
  mkdtempSync(prefix: string): string;
  readFileSync(file: string, encoding: 'utf8'): string;
  rmSync(file: string, options: { recursive: true; force: true }): void;
  writeFileSync(file: string, data: string): void;
} = nodeRequire('node:fs');
const { tmpdir }: { tmpdir(): string } = nodeRequire('node:os');
const path: { dirname(file: string): string; join(...parts: string[]): string } = nodeRequire('node:path');
const { createHash }: { createHash(algorithm: 'sha256'): { update(data: string): { digest(encoding: 'hex'): string } } } =
  nodeRequire('node:crypto');
const {
  spawnSync,
}: { spawnSync(command: string, args: string[], options: SpawnOptions): { status: number | null; stdout: string | null } } =
  nodeRequire('node:child_process');
const { env: processEnv }: { env: Record<string, string | undefined> } = nodeRequire('node:process');

interface SpawnOptions {
  cwd: string;
  encoding: 'utf8';
  env: Record<string, string | undefined>;
}

const ROOT = path.dirname(nodeRequire.resolve('../../package.json'));
const LINES = fs.readFileSync(path.join(ROOT, '.github/workflows/release.yml'), 'utf8').split('\n');
const indentOf = (line: string) => line.search(/\S/);

/** The steps of a job, each as its lines: the workflow keeps GitHub's usual layout (`- ` items under `steps:`). */
function stepsOf(job: string): string[][] {
  const start = LINES.indexOf(`  ${job}:`);
  if (start === -1) throw new Error(`release.yml has no "${job}" job`);
  const steps: string[][] = [];
  for (const line of LINES.slice(start + 1)) {
    const indent = indentOf(line);
    if (indent !== -1 && indent <= 2) break;
    if (indent === 6 && line.trimStart().startsWith('- ')) steps.push([line]);
    else if (indent === -1 || indent > 6) steps.at(-1)?.push(line);
  }
  return steps;
}

/** A nested block (`with:` or `run: |`): the lines indented below its key. */
function block(step: string[], key: RegExp): string[] {
  const at = step.findIndex((line) => key.test(line));
  if (at === -1) return [];
  const lines: string[] = [];
  for (const line of step.slice(at + 1)) {
    if (indentOf(line) !== -1 && indentOf(line) <= indentOf(step[at])) break;
    lines.push(line);
  }
  return lines;
}

function inputs(step: string[]): Record<string, string> {
  return Object.fromEntries(block(step, /^\s*with:$/).map((line) => line.trim().split(/:\s*/, 2)));
}

function script(step: string[]): string {
  const lines = block(step, /^\s*run: \|$/);
  const strip = Math.min(...lines.filter((line) => line.trim()).map(indentOf));
  return lines.map((line) => line.slice(strip)).join('\n');
}

const PUBLISH = stepsOf('publish');

function step(name: string): string[] {
  const found = PUBLISH.find((lines) => lines[0].trim() === `- name: ${name}`);
  if (!found) throw new Error(`the publish job has no "${name}" step`);
  return found;
}

const VERSION = '1.2.3';
const APKS = ['arm64-v8a', 'armeabi-v7a', 'universal'].map((abi) => `X-Downloader-${VERSION}-android-${abi}.apk`);
const IPA = `X-Downloader-${VERSION}-ios-unsigned.ipa`;
/** A release has the Android app, and the iPhone app too when its build was asked for. */
const RELEASES = [
  { name: 'Android only', ios: 'false', files: APKS },
  { name: 'Android and iPhone', ios: 'true', files: [...APKS, IPA] },
];
/** What a re-run after an iOS failure also has in the run: the build log artifact. */
const BUILD_LOG = 'xcodebuild.log';

// The job runs on ubuntu-latest; elsewhere (stock macOS) bash may be too old or sha256sum missing.
const bashVersion = spawnSync('bash', ['-c', 'command -v sha256sum >/dev/null && echo $((BASH_VERSINFO[0] * 100 + BASH_VERSINFO[1]))'], {
  cwd: ROOT,
  encoding: 'utf8',
  env: processEnv,
}).stdout;
const canRunJob = Number(bashVersion) >= 404;

const workspaces: string[] = [];

/** A checkout with `dist/` holding the given files, release notes, and a fake `gh` first on the PATH. */
function workspace(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'x-video-publish-'));
  workspaces.push(dir);
  fs.mkdirSync(path.join(dir, 'dist'), { recursive: true });
  for (const file of files) fs.writeFileSync(path.join(dir, 'dist', file), `contents of ${file}\n`);
  fs.writeFileSync(path.join(dir, 'notes.md'), 'Notes\n');
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  // One line per call, arguments separated by \037. `release view` answers GH_VIEW_STATUS; like the real
  // gh, create and upload fail on a file that doesn't exist.
  const gh = `#!/usr/bin/env bash
{ printf '%s\\037' "$@"; printf '\\n'; } >> "$GH_LOG"
if [ "$1 $2" = "release view" ]; then exit "$GH_VIEW_STATUS"; fi
for arg in "$@"; do case "$arg" in dist/*) [ -f "$arg" ] || exit 1 ;; esac; done
`;
  fs.writeFileSync(path.join(dir, 'bin', 'gh'), gh);
  fs.chmodSync(path.join(dir, 'bin', 'gh'), 0o755);
  return dir;
}

/** Runs a publish step the way the runner does (`bash -e`), in its working directory, with the job's env. */
function run(dir: string, name: string, env: Record<string, string> = {}) {
  const lines = step(name);
  const workingDirectory = lines
    .find((line) => /^\s*working-directory:/.test(line))
    ?.split(':')[1]
    .trim();
  const result = spawnSync('bash', ['-e', '-c', script(lines)], {
    cwd: workingDirectory ? path.join(dir, workingDirectory) : dir,
    encoding: 'utf8',
    env: {
      PATH: `${path.join(dir, 'bin')}:${processEnv.PATH}`,
      GH_LOG: path.join(dir, 'gh.log'),
      GH_VIEW_STATUS: '1',
      TAG: `v${VERSION}`,
      VERSION,
      PRERELEASE: 'false',
      IOS: 'false',
      ...env,
    },
  });
  const log = path.join(dir, 'gh.log');
  const calls = fs.existsSync(log)
    ? fs
        .readFileSync(log, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => line.split('\u001f').slice(0, -1))
    : [];
  return { status: result.status, stdout: result.stdout, calls };
}

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
const assets = (args: string[]) => args.filter((arg) => arg.startsWith('dist/')).sort();
const expectedAssets = (files: string[]) => [...files.map((file) => `dist/${file}`), 'dist/SHA256SUMS.txt'].sort();

afterEach(() => {
  for (const dir of workspaces.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('Release workflow: publish', () => {
  it('downloads only the android and ios build artifacts, never everything in the run', () => {
    const downloads = PUBLISH.filter((lines) => lines.some((line) => /uses: actions\/download-artifact@/.test(line))).map(inputs);

    // With a name, download-artifact fetches that one artifact (or fails) and extracts it straight into `path`.
    expect(downloads.map((download) => download.name).sort()).toEqual(['android', 'ios']);
    for (const download of downloads) expect(download.path).toBe('dist');
  });

  it('fetches the IPA only when there is one', () => {
    expect(step('Download the IPA').some((line) => line.trim() === "if: env.IOS == 'true'")).toBe(true);
  });

  describe.skipIf(!canRunJob).each(RELEASES)('$name', ({ ios, files }) => {
    it('checksums exactly the files of the release, not a build log downloaded alongside', () => {
      const dir = workspace([...files, BUILD_LOG]);

      const result = run(dir, 'Check the files and write checksums', { IOS: ios });

      expect(result.status).toBe(0);
      const sums = fs.readFileSync(path.join(dir, 'dist', 'SHA256SUMS.txt'), 'utf8');
      const listed = sums
        .trim()
        .split('\n')
        .map((line) => line.split(/\s+\*?/));
      expect(Object.fromEntries(listed.map(([hash, file]) => [file, hash]))).toEqual(
        Object.fromEntries(files.map((file) => [file, sha256(`contents of ${file}\n`)])),
      );
    });

    it.each(files)('publishes nothing when %s is missing', (missing) => {
      const dir = workspace([...files.filter((file) => file !== missing), BUILD_LOG]);

      const result = run(dir, 'Check the files and write checksums', { IOS: ios });

      expect(result.status).not.toBe(0);
      expect(result.stdout).toContain(`::error title=Release files missing::Not publishing a partial release. Missing: ${missing}`);
      expect(fs.existsSync(path.join(dir, 'dist', 'SHA256SUMS.txt'))).toBe(false);
    });

    it('treats an empty file as missing', () => {
      const dir = workspace(files);
      const empty = files.at(-1) as string;
      fs.writeFileSync(path.join(dir, 'dist', empty), '');

      const result = run(dir, 'Check the files and write checksums', { IOS: ios });

      expect(result.status).not.toBe(0);
      expect(result.stdout).toContain(`Missing: ${empty}`);
    });

    it('creates a new release from exactly these files and the checksums', () => {
      const dir = workspace([...files, BUILD_LOG]);
      expect(run(dir, 'Check the files and write checksums', { IOS: ios }).status).toBe(0);

      const result = run(dir, 'Create or update the release', { IOS: ios, PRERELEASE: 'true' });

      expect(result.status).toBe(0);
      expect(result.calls.map((args) => args.slice(0, 2).join(' '))).toEqual(['release view', 'release create']);
      const create = result.calls[1];
      expect(assets(create)).toEqual(expectedAssets(files));
      expect(create).toEqual(expect.arrayContaining([`v${VERSION}`, '--verify-tag', '--prerelease=true', '--notes-file', 'notes.md']));
      expect(create[create.indexOf('--title') + 1]).toBe(`X Downloader ${VERSION}`);
    });

    it('replaces the assets of an existing release, or of a draft an interrupted run left, and publishes it', () => {
      const dir = workspace([...files, BUILD_LOG]);
      expect(run(dir, 'Check the files and write checksums', { IOS: ios }).status).toBe(0);

      const result = run(dir, 'Create or update the release', { IOS: ios, GH_VIEW_STATUS: '0' });

      expect(result.status).toBe(0);
      expect(result.calls.map((args) => args.slice(0, 2).join(' '))).toEqual(['release view', 'release upload', 'release edit']);
      const [, upload, edit] = result.calls;
      expect(assets(upload)).toEqual(expectedAssets(files));
      expect(upload).toContain('--clobber');
      expect(edit).toEqual(expect.arrayContaining([`v${VERSION}`, '--draft=false', '--prerelease=false', '--notes-file', 'notes.md']));
    });
  });
});
