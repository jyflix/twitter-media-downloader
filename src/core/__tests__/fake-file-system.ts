/**
 * In-memory stand-in for expo-file-system (SDK 58) in unit tests, keeping the native behaviors the app
 * relies on (read from node_modules/expo-file-system 58.0.18):
 * - move/copy refuse an existing destination unless `overwrite`, which deletes it first (both platforms);
 * - write() replaces a file's contents in place (not atomic: a failed write leaves it empty); text() and
 *   delete() throw for missing files;
 * - writing needs the parent folder; Directory.delete() is recursive;
 * - URIs join percent-encoded segments; directory URIs end in "/" on iOS.
 * Download tasks are driven by the test (progress, finish, fail). A cancel rejects like iOS, or never
 * settles like Android's FileSystemDownloadTask when its read loop sees the cancel flag.
 *
 * The disk lives on globalThis, so a test can relaunch the app (vi.resetModules) over the same files.
 */

type Platform = 'ios' | 'android';
type Part = string | { uri: string };

interface Disk {
  platform: Platform;
  root: string;
  files: Map<string, string>;
  dirs: Set<string>;
  freeSpace: number;
  /** File names whose reads fail (an I/O error) while listed. */
  failReads: Set<string>;
  /** File names whose writes fail while listed (writes, and moves or copies onto them). */
  failWrites: Set<string>;
  /** A platform whose move/copy won't replace an existing file even with `overwrite`. */
  refuseOverwrite: boolean;
  /** File operations in order, e.g. "write xvideo-library.json.tmp". */
  log: string[];
  downloads: FakeDownloadTask[];
  /** What a cancelled download does: reject (iOS) or never settle (Android). */
  cancelMode: 'reject' | 'hang';
}

const ROOTS: Record<Platform, string> = {
  android: 'file:///data/user/0/com.example.xvideo',
  ios: 'file:///var/mobile/Containers/Data/Application/0A1B2C3D-OLD',
};
const DOCUMENT: Record<Platform, string> = { android: 'files', ios: 'Documents' };
const CACHE: Record<Platform, string> = { android: 'cache', ios: 'Library/Caches' };

const shared = globalThis as { __fakeDisk?: Disk };

export function resetDisk(platform: Platform = 'android'): Disk {
  const root = ROOTS[platform];
  shared.__fakeDisk = {
    platform,
    root,
    files: new Map(),
    dirs: new Set([`${root}/${DOCUMENT[platform]}`, `${root}/${CACHE[platform]}`]),
    freeSpace: 64 * 1024 ** 3,
    failReads: new Set(),
    failWrites: new Set(),
    refuseOverwrite: false,
    log: [],
    downloads: [],
    cancelMode: 'reject',
  };
  return shared.__fakeDisk;
}

export function disk(): Disk {
  return shared.__fakeDisk ?? resetDisk();
}

/** An app update on iOS: the container gets a new path and everything in it moves along. */
export function moveContainer(root: string): void {
  const d = disk();
  const move = (key: string) => (key.startsWith(`${d.root}/`) ? root + key.slice(d.root.length) : key);
  d.files = new Map([...d.files].map(([key, content]) => [move(key), content]));
  d.dirs = new Set([...d.dirs].map(move));
  d.root = root;
}

const trim = (uri: string) => uri.replace(/\/+$/, '');
const parentOf = (uri: string) => trim(uri).slice(0, trim(uri).lastIndexOf('/'));
const nameOf = (uri: string) => decodeURIComponent(trim(uri).slice(trim(uri).lastIndexOf('/') + 1));

function encode(segment: string): string {
  return segment.replace(/%/g, '%25').replace(/ /g, '%20').replace(/\?/g, '%3F').replace(/#/g, '%23');
}

function join(parts: Part[]): string {
  const [first = '', ...rest] = parts.map((part) => (typeof part === 'string' ? part : part.uri));
  return rest.reduce((path, segment) => `${path}/${encode(segment).replace(/^\/+|\/+$/g, '')}`, trim(first));
}

function requireParent(uri: string): void {
  if (!disk().dirs.has(parentOf(uri))) throw new Error(`Folder '${parentOf(uri)}' does not exist`);
}

function abortError(): Error {
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  return error;
}

export class File {
  readonly kind = 'file';
  uri: string;

  constructor(...parts: Part[]) {
    this.uri = join(parts);
  }

  get exists(): boolean {
    return disk().files.has(this.uri);
  }

  get size(): number {
    return disk().files.get(this.uri)?.length ?? 0;
  }

  get name(): string {
    return nameOf(this.uri);
  }

  get parentDirectory(): Directory {
    return new Directory(parentOf(this.uri));
  }

  async text(): Promise<string> {
    return this.textSync();
  }

  textSync(): string {
    if (disk().failReads.has(this.name)) throw new Error(`Unable to read file '${this.uri}': I/O error`);
    const content = disk().files.get(this.uri);
    if (content === undefined) throw new Error(`File '${this.uri}' does not exist`);
    return content;
  }

  async write(content: string): Promise<void> {
    this.writeSync(content);
  }

  writeSync(content: string): void {
    requireParent(this.uri);
    if (disk().failWrites.has(this.name)) {
      // Opening the file for writing has already emptied it (FileOutputStream, String.write(atomically: false)).
      disk().files.set(this.uri, '');
      throw new Error(`Unable to write file '${this.uri}': No space left on device`);
    }
    disk().files.set(this.uri, content);
    disk().log.push(`write ${this.name}`);
  }

  delete(): void {
    if (!disk().files.delete(this.uri)) throw new Error(`File '${this.uri}' does not exist`);
    disk().log.push(`delete ${this.name}`);
  }

  async move(destination: File | Directory, options?: { overwrite?: boolean }): Promise<void> {
    this.moveSync(destination, options);
  }

  moveSync(destination: File | Directory, options?: { overwrite?: boolean }): void {
    const target = relocate(this, destination, options);
    disk().files.delete(this.uri);
    disk().log.push(`move ${this.name} -> ${nameOf(target)}`);
    this.uri = target;
  }

  async copy(destination: File | Directory, options?: { overwrite?: boolean }): Promise<void> {
    this.copySync(destination, options);
  }

  copySync(destination: File | Directory, options?: { overwrite?: boolean }): void {
    const target = relocate(this, destination, options);
    disk().log.push(`copy ${this.name} -> ${nameOf(target)}`);
  }

  static createDownloadTask(url: string, target: File, options?: DownloadTaskOptions): FakeDownloadTask {
    return new FakeDownloadTask(url, target, options);
  }
}

/** Copies `source` to `destination` (a file, or a folder to put it in) and returns the new URI. */
function relocate(source: File, destination: File | Directory, options?: { overwrite?: boolean }): string {
  const d = disk();
  const content = d.files.get(source.uri);
  if (content === undefined) throw new Error(`File '${source.uri}' does not exist`);
  const target = destination.kind === 'directory' ? `${trim(destination.uri)}/${encode(source.name)}` : destination.uri;
  requireParent(target);
  if (d.failWrites.has(nameOf(target))) throw new Error(`Unable to write file '${target}': No space left on device`);
  if (d.files.has(target)) {
    if (!options?.overwrite || d.refuseOverwrite) throw new Error(`Destination '${target}' already exists`);
    // What expo-file-system does to overwrite: delete first, then move or copy.
    d.files.delete(target);
    d.log.push(`delete ${nameOf(target)}`);
  }
  d.files.set(target, content);
  return target;
}

export class Directory {
  readonly kind = 'directory';
  private readonly path: string;

  constructor(...parts: Part[]) {
    this.path = trim(join(parts));
  }

  get uri(): string {
    return disk().platform === 'ios' ? `${this.path}/` : this.path;
  }

  get exists(): boolean {
    return disk().dirs.has(this.path);
  }

  create(options?: { intermediates?: boolean; idempotent?: boolean }): void {
    const d = disk();
    if (d.dirs.has(this.path)) {
      if (options?.idempotent) return;
      throw new Error(`Folder '${this.path}' already exists`);
    }
    if (!d.dirs.has(parentOf(this.path)) && !options?.intermediates) throw new Error(`Folder '${parentOf(this.path)}' does not exist`);
    for (let path = this.path; path.startsWith(d.root) && !d.dirs.has(path); path = parentOf(path)) d.dirs.add(path);
  }

  delete(): void {
    const d = disk();
    if (!d.dirs.has(this.path)) throw new Error(`Folder '${this.path}' does not exist`);
    const inside = (key: string) => key === this.path || key.startsWith(`${this.path}/`);
    for (const key of [...d.files.keys()]) if (inside(key)) d.files.delete(key);
    for (const key of [...d.dirs]) if (inside(key)) d.dirs.delete(key);
    d.log.push(`delete ${nameOf(this.path)}/`);
  }

  list(): Array<File | Directory> {
    const d = disk();
    const children = (keys: Iterable<string>) => [...keys].filter((key) => parentOf(key) === this.path);
    return [...children(d.dirs).map((key) => new Directory(key)), ...children(d.files.keys()).map((key) => new File(key))];
  }
}

export const Paths = {
  get document(): Directory {
    return new Directory(`${disk().root}/${DOCUMENT[disk().platform]}`);
  },
  get cache(): Directory {
    return new Directory(`${disk().root}/${CACHE[disk().platform]}`);
  },
  get availableDiskSpace(): number {
    return disk().freeSpace;
  },
};

interface DownloadTaskOptions {
  signal?: AbortSignal;
  onProgress?: (progress: { bytesWritten: number; totalBytes: number }) => void;
}

export class FakeDownloadTask {
  released = false;
  cancelled = false;
  settled = false;
  private resolve?: (file: File | null) => void;
  private reject?: (error: unknown) => void;

  constructor(
    readonly url: string,
    readonly target: File,
    private readonly options: DownloadTaskOptions = {},
  ) {}

  downloadAsync(): Promise<File | null> {
    const { signal } = this.options;
    if (signal?.aborted) return Promise.reject(abortError());
    disk().downloads.push(this);
    signal?.addEventListener('abort', () => this.cancel(), { once: true });
    return new Promise((resolve, reject) => {
      this.resolve = resolve;
      this.reject = reject;
    });
  }

  cancel(): void {
    this.cancelled = true;
    if (disk().cancelMode === 'reject') this.settle(() => this.reject?.(abortError()));
  }

  /** `bytes` have arrived; Android writes them to the destination as they come. */
  progress(bytes: number, total = -1): void {
    requireParent(this.target.uri);
    disk().files.set(this.target.uri, 'x'.repeat(bytes));
    this.options.onProgress?.({ bytesWritten: bytes, totalBytes: total });
  }

  finish(bytes: number): void {
    requireParent(this.target.uri);
    disk().files.set(this.target.uri, 'x'.repeat(bytes));
    this.settle(() => this.resolve?.(new File(this.target.uri)));
  }

  fail(message: string): void {
    this.settle(() => this.reject?.(new Error(message)));
  }

  release(): void {
    if (this.released) throw new Error('Already released');
    this.released = true;
  }

  private settle(action: () => void): void {
    if (this.settled) return;
    this.settled = true;
    action();
  }
}

/** Contents of the file at `uri`, or undefined. */
export function readFile(uri: string): string | undefined {
  return disk().files.get(uri);
}

/** Puts a file on the disk directly (creating its folders), as an earlier session would have. */
export function writeFile(uri: string, content: string): void {
  new Directory(parentOf(uri)).create({ intermediates: true, idempotent: true });
  disk().files.set(uri, content);
}

/** URIs of the files under a folder. */
export function filesIn(directory: Directory | string): string[] {
  const prefix = `${trim(typeof directory === 'string' ? directory : directory.uri)}/`;
  return [...disk().files.keys()].filter((key) => key.startsWith(prefix));
}
