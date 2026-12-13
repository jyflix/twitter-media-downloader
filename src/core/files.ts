/**
 * App-private file storage (native). Library copies live in documents/library; in-flight and
 * not-kept downloads live in caches/downloads, which the OS may purge.
 */
import { Directory, File, Paths } from 'expo-file-system';

function ensure(directory: Directory): Directory {
  if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
  return directory;
}

export function libraryDirectory(): Directory {
  return ensure(new Directory(Paths.document, 'library'));
}

export function tempDirectory(): Directory {
  return ensure(new Directory(Paths.cache, 'downloads'));
}

/** Whether a URI points into the temporary downloads folder. */
export function isTempFile(uri: string): boolean {
  const base = new Directory(Paths.cache, 'downloads').uri;
  return uri.startsWith(base.endsWith('/') ? base : `${base}/`);
}

/** A not-yet-existing file in `directory` named `name`, adding " (2)", " (3)"… when taken. */
export function uniqueFile(directory: Directory, name: string): File {
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  let candidate = new File(directory, name);
  for (let n = 2; candidate.exists && n < 1000; n++) candidate = new File(directory, `${base} (${n})${ext}`);
  return candidate;
}

export function fileExists(uri: string | undefined): boolean {
  if (!uri) return false;
  try {
    return new File(uri).exists;
  } catch {
    return false;
  }
}

export function fileSize(uri: string | undefined): number | undefined {
  if (!uri) return undefined;
  try {
    const file = new File(uri);
    return file.exists ? file.size : undefined;
  } catch {
    return undefined;
  }
}

export function deleteFile(uri: string | undefined): void {
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Already gone or not ours: nothing to do.
  }
}

/** Moves a file into the library folder and returns its new URI. */
export async function moveToLibrary(uri: string, name: string): Promise<string> {
  const target = uniqueFile(libraryDirectory(), name);
  await new File(uri).move(target);
  return target.uri;
}

export function availableBytes(): number | undefined {
  try {
    const bytes = Paths.availableDiskSpace;
    return Number.isFinite(bytes) && bytes > 0 ? bytes : undefined;
  } catch {
    return undefined;
  }
}

/** Removes leftovers from downloads that were interrupted by the app being closed. */
export function clearTempDownloads(): void {
  try {
    const directory = new Directory(Paths.cache, 'downloads');
    if (directory.exists) directory.delete();
  } catch {
    // Best effort.
  }
}
