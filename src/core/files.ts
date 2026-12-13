/**
 * App-private file storage (native). Library copies live in documents/library. Downloads happen in
 * caches/downloads, one folder per attempt, which the OS may purge and the app clears at startup:
 * only finished files ever move into the library.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { getFreeDiskStorageAsync } from 'expo-file-system/legacy';
import { Platform } from 'react-native';

function ensure(directory: Directory): Directory {
  if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
  return directory;
}

const withSlash = (uri: string) => (uri.endsWith('/') ? uri : `${uri}/`);

export function libraryDirectory(): Directory {
  return ensure(new Directory(Paths.document, 'library'));
}

export function tempDirectory(): Directory {
  return ensure(new Directory(Paths.cache, 'downloads'));
}

/**
 * Where one download attempt writes: `name` in a folder of its own, so two downloads (or a retry and a
 * cancelled attempt that is still winding down) never share a file. The name itself is kept because
 * Android's gallery names a saved file after it.
 */
export function tempDownloadUri(folder: string, name: string): string {
  return new File(ensure(new Directory(Paths.cache, 'downloads', folder)), name).uri;
}

/** Whether a URI points into the temporary downloads folder. */
export function isTempFile(uri: string): boolean {
  return uri.startsWith(withSlash(new Directory(Paths.cache, 'downloads').uri));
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

/**
 * Moves a finished download into the library as `name` (" (2)"… when taken) and returns its new URI.
 * Picking the name and moving happen in one synchronous step, so downloads finishing together can't
 * pick the same name.
 */
export function moveToLibrary(uri: string, name: string): string {
  const file = new File(uri);
  file.moveSync(uniqueFile(libraryDirectory(), name));
  return file.uri;
}

/**
 * Points saved file URIs at the library folder as it is now, by file name. iOS moves the app's
 * container when the app is updated (sideloaded apps on every refresh), which breaks absolute URIs
 * saved before. Other URIs (the web preview's mock:// ones) are left alone.
 */
export function rebaseLibraryUris<T extends { fileUri?: string }>(items: T[]): T[] {
  if (!items.some((item) => item.fileUri?.startsWith('file://'))) return items;
  let base: string;
  try {
    base = withSlash(new Directory(Paths.document, 'library').uri);
  } catch {
    // Never fail loading over this: reconcile() drops references that don't resolve.
    return items;
  }
  return items.map((item) => {
    const uri = item.fileUri;
    if (!uri?.startsWith('file://')) return item;
    const name = uri.slice(uri.lastIndexOf('/') + 1);
    return name && `${base}${name}` !== uri ? { ...item, fileUri: `${base}${name}` } : item;
  });
}

/** Deletes every file in the library folder, including copies no library entry points to. */
export function clearLibraryFiles(): void {
  try {
    const directory = new Directory(Paths.document, 'library');
    if (directory.exists) directory.delete();
  } catch {
    // Best effort.
  }
}

/**
 * Free space for a download, in bytes; undefined when unknown. On iOS it includes purgeable space, which
 * the system frees for a save like this (volumeAvailableCapacityForImportantUsage, only offered by the
 * legacy API): `Paths.availableDiskSpace` leaves it out there and would refuse saves that fit.
 */
export async function availableBytes(): Promise<number | undefined> {
  try {
    const bytes = Platform.OS === 'ios' ? await getFreeDiskStorageAsync() : Paths.availableDiskSpace;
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
