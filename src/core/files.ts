/**
 * App-private file storage (native). Downloads happen in caches/downloads, one folder per attempt, which the OS may
 * purge. A finished file stays in its folder only while its save can still be shared, retried or saved, and never
 * longer than the app's process (DESIGN.md 9.7): nothing records the downloads, so at startup the download manager
 * deletes whatever the last run left there (`clearTempDownloads`).
 */
import { Directory, File, Paths } from 'expo-file-system';
import { getFreeDiskStorageAsync } from 'expo-file-system/legacy';
import { Platform } from 'react-native';

function ensure(directory: Directory): Directory {
  if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
  return directory;
}

const withSlash = (uri: string) => (uri.endsWith('/') ? uri : `${uri}/`);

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
 * Deletes what earlier versions kept in documents: the Library's copies (documents/library) and its index
 * (xvideo-library.json, with its temporary and backup files), and the downloads' job records (transfers.json, with
 * its temporary file). Nothing reads them any more, and nothing else would ever free that space. Best effort, once
 * per launch.
 */
export function removeLegacyFiles(): void {
  const entries = [
    new Directory(Paths.document, 'library'),
    new File(Paths.document, 'xvideo-library.json'),
    new File(Paths.document, 'xvideo-library.json.tmp'),
    new File(Paths.document, 'xvideo-library.corrupt.json'),
    new File(Paths.document, 'transfers.json'),
    new File(Paths.document, 'transfers.json.tmp'),
  ];
  for (const entry of entries) {
    try {
      if (entry.exists) entry.delete();
    } catch {
      // The next launch tries again.
    }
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

/** The download folder a temporary file is in (`<job>-<attempt>`), or undefined for other files. */
export function tempFolderOf(uri: string | undefined): string | undefined {
  if (!uri || !isTempFile(uri)) return undefined;
  const rest = uri.slice(withSlash(new Directory(Paths.cache, 'downloads').uri).length);
  const folder = rest.slice(0, rest.indexOf('/'));
  return folder ? decodeURIComponent(folder) : undefined;
}

/** Deletes one download folder and whatever is in it. */
export function deleteTempFolder(folder: string): void {
  try {
    const directory = new Directory(Paths.cache, 'downloads', folder);
    if (directory.exists) directory.delete();
  } catch {
    // Best effort: the next startup tries again.
  }
}

/**
 * Deletes everything in the downloads folder but the folders in `keep` (this run's downloads): what an earlier run
 * left there, folders and loose files alike. Best effort, once per launch.
 */
export function clearTempDownloads(keep: ReadonlySet<string>): void {
  let entries: (File | Directory)[];
  try {
    const directory = new Directory(Paths.cache, 'downloads');
    if (!directory.exists) return;
    entries = directory.list();
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry instanceof Directory && keep.has(entry.name)) continue;
    try {
      entry.delete();
    } catch {
      // The next launch tries again.
    }
  }
}
