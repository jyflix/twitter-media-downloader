/**
 * In-memory stand-in for expo-file-system (SDK 58) in unit tests, with the parts of it the app uses and the native
 * behaviors it relies on (read from node_modules/expo-file-system 58.0.18):
 * - delete() throws for a missing file or folder, and Directory.delete() is recursive;
 * - a download needs the folder of its destination;
 * - URIs join percent-encoded segments; directory URIs end in "/" on iOS.
 * Download tasks are driven by the test (progress, finish, fail), see `DownloadTask`. A cancel rejects like iOS, or
 * never settles like Android's FileSystemDownloadTask when its read loop sees the cancel flag.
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
  downloads: DownloadTask[];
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
    downloads: [],
    cancelMode: 'reject',
  };
  return shared.__fakeDisk;
}

export function disk(): Disk {
  return shared.__fakeDisk ?? resetDisk();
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

  delete(): void {
    if (!disk().files.delete(this.uri)) throw new Error(`File '${this.uri}' does not exist`);
  }

  static createDownloadTask(url: string, target: File, options?: DownloadTaskOptions): DownloadTask {
    return new DownloadTask(url, target, options);
  }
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

  get name(): string {
    return nameOf(this.path);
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
  }

  list(): (File | Directory)[] {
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
  deferBackgroundSessionCompletion?: boolean;
  headers?: Record<string, string>;
}

type TaskState = 'idle' | 'active' | 'paused' | 'completed' | 'cancelled' | 'error';

interface PauseState {
  url: string;
  fileUri: string;
  isDirectory: boolean;
  headers?: Record<string, string>;
  resumeData?: string;
}

/**
 * expo-file-system's `DownloadTask` (build/NetworkTasks.js, 58.0.18) over a native side the test drives with
 * `progress`, `finish` and `fail`. The JS contract is kept: the states, `null` from a paused operation, resume data
 * only while paused, `fromSavable`, the abort signal wired per operation, and a synthetic final progress event.
 * The native sides differ the way FileSystemDownloadTask.kt and .swift do: Android writes bytes to the destination
 * as they arrive, keeps them when the transfer fails, pauses with the file's length as resume data and resumes with
 * a Range request (truncating or zero-extending the file to that offset first); iOS writes the destination only
 * when the transfer finishes, and only a pause after some bytes gives resume data.
 */
export class DownloadTask {
  released = false;
  cancelled = false;
  /** The current operation has settled. */
  settled = false;
  acknowledged = false;
  /** Bytes the native side reported last. */
  bytes = 0;
  /** The operations run on this task: a download from 0, or a resume from an offset. */
  readonly operations: { kind: 'download' | 'resume'; offset: number }[] = [];
  private current: TaskState = 'idle';
  private resumeData?: string;
  /** Where the current operation writes from (the Range offset of a resume, 0 when the server ignores it). */
  private offset = 0;
  private resolveOperation?: (file: File | null) => void;
  private rejectOperation?: (error: unknown) => void;
  private inFlight?: Promise<File | null>;
  private unwire?: () => void;

  constructor(
    readonly url: string,
    readonly target: File,
    private readonly options: DownloadTaskOptions = {},
  ) {}

  get state(): TaskState {
    return this.current;
  }

  static fromSavable(state: PauseState, options?: DownloadTaskOptions): DownloadTask {
    if (!state.resumeData) throw new Error('Cannot restore task: DownloadPauseState has no resumeData');
    const task = new DownloadTask(state.url, new File(state.fileUri), options);
    task.resumeData = state.resumeData;
    task.current = 'paused';
    return task;
  }

  async downloadAsync(): Promise<File | null> {
    this.expectState(['idle'], 'downloadAsync');
    this.current = 'active';
    return this.operate('download', 0);
  }

  async resumeAsync(): Promise<File | null> {
    this.expectState(['paused'], 'resumeAsync');
    if (!this.resumeData) throw new Error('No resume data available. Was the download paused before any data was received?');
    this.current = 'active';
    const data = this.resumeData;
    const offset = disk().platform === 'android' ? Number(data) : Number(/^ios-resume:(\d+)$/.exec(data)?.[1] ?? Number.NaN);
    if (!Number.isInteger(offset) || offset < 0) {
      // Rejected by the native side before any request (InvalidResumeDataException on both platforms).
      return this.operate('resume', 0, new Error('Invalid resume data provided'));
    }
    return this.operate('resume', offset);
  }

  pause(): void {
    this.expectState(['active'], 'pause');
    const d = disk();
    if (d.platform === 'android') {
      // FileSystemDownloadTask.kt: the file's length on disk, else the bytes counted so far.
      const size = d.files.get(this.target.uri)?.length ?? 0;
      this.resumeData = String(size > 0 ? size : this.bytes);
    } else {
      // cancelByProducingResumeData gives nothing before the first byte.
      this.resumeData = this.bytes > 0 ? `ios-resume:${this.bytes}` : undefined;
    }
    this.settle(() => this.resolveOperation?.(null));
  }

  async pauseAsync(): Promise<void> {
    this.pause();
    await this.inFlight;
  }

  savable(): PauseState {
    this.expectState(['paused'], 'savable');
    return { url: this.url, fileUri: this.target.uri, isDirectory: false, headers: this.options.headers, resumeData: this.resumeData };
  }

  async acknowledgeBackgroundCompletionAsync(): Promise<void> {
    if (disk().platform !== 'ios' || !this.options.deferBackgroundSessionCompletion) return;
    if (this.current !== 'completed') throw new Error('Background completion can only be acknowledged after a successful download');
    this.acknowledged = true;
  }

  cancel(): void {
    if (this.current === 'completed' || this.current === 'cancelled' || this.current === 'error') return;
    this.current = 'cancelled';
    this.cancelled = true;
    this.unwire?.();
    // With no operation running there is nothing to settle; otherwise iOS rejects, Android may never settle.
    if (disk().cancelMode === 'reject') this.settle(() => this.rejectOperation?.(abortError()));
  }

  /** `bytes` of the file have arrived (counted from the file's start). Android writes them as they come. */
  progress(bytes: number, total = -1): void {
    if (this.settled) return;
    this.bytes = bytes;
    if (disk().platform === 'android') this.write(bytes);
    this.options.onProgress?.({ bytesWritten: bytes, totalBytes: total });
  }

  /** The server ignored the Range request and answered 200: the file is written again from 0 (9.6). */
  ignoreRange(): void {
    this.offset = 0;
  }

  /** The transfer completes with a `bytes`-long file at the destination. */
  finish(bytes: number): void {
    if (this.settled) return;
    requireParent(this.target.uri);
    this.bytes = bytes;
    this.write(bytes);
    this.current = 'completed';
    this.resumeData = undefined;
    // NetworkTasks.js reports 100% itself once the file is there.
    if (bytes > 0) this.options.onProgress?.({ bytesWritten: bytes, totalBytes: bytes });
    this.settle(() => this.resolveOperation?.(new File(this.target.uri)));
  }

  /** The transfer fails with the native `message` (Android keeps what it wrote; iOS never wrote anything). */
  fail(message: string): void {
    if (this.settled) return;
    this.current = 'error';
    this.settle(() => this.rejectOperation?.(new Error(message)));
  }

  release(): void {
    if (this.released) throw new Error('Already released');
    this.released = true;
  }

  private operate(kind: 'download' | 'resume', offset: number, refusal?: Error): Promise<File | null> {
    const { signal } = this.options;
    if (signal?.aborted) {
      this.current = 'cancelled';
      return Promise.reject(abortError());
    }
    this.operations.push({ kind, offset });
    this.offset = offset;
    this.settled = false;
    if (!disk().downloads.includes(this)) disk().downloads.push(this);
    const onAbort = () => this.cancel();
    signal?.addEventListener('abort', onAbort, { once: true });
    this.unwire = () => signal?.removeEventListener('abort', onAbort);
    const operation = new Promise<File | null>((resolve, reject) => {
      this.resolveOperation = (file) => {
        this.unwire?.();
        if (file === null) this.current = 'paused';
        resolve(file);
      };
      this.rejectOperation = (error) => {
        this.unwire?.();
        if (signal?.aborted) {
          this.current = 'cancelled';
          reject(abortError());
          return;
        }
        if (this.current !== 'cancelled') this.current = 'error';
        reject(error);
      };
    });
    this.inFlight = operation.catch(() => null);
    if (refusal) this.fail(refusal.message);
    return operation;
  }

  /** Android's file after `bytes` have arrived: the resume offset first (setLength), then the new bytes. */
  private write(bytes: number): void {
    requireParent(this.target.uri);
    const d = disk();
    const before = d.files.get(this.target.uri) ?? '';
    const kept = before.slice(0, this.offset).padEnd(this.offset, '0');
    d.files.set(this.target.uri, kept + 'x'.repeat(Math.max(0, bytes - this.offset)));
  }

  private expectState(allowed: TaskState[], method: string): void {
    if (!allowed.includes(this.current)) throw new Error(`Cannot call ${method}() in state "${this.current}"`);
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
