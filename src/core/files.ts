/**
 * The app's own files on a phone. Downloads happen in caches/downloads, one folder per attempt, which the OS may purge.
 * Nothing records them, so at startup the download manager (./downloads.ts) deletes whatever the last run left there.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { getFreeDiskStorageAsync } from 'expo-file-system/legacy';
import { Networking, Platform } from 'react-native';

function ensure(directory: Directory): Directory {
  if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
  return directory;
}

/** The folder all downloads are in. */
const downloadsFolder = () => new Directory(Paths.cache, 'downloads');

/** Its URI, ending in a slash. */
function downloadsPrefix(): string {
  const { uri } = downloadsFolder();
  return uri.endsWith('/') ? uri : `${uri}/`;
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
  return uri.startsWith(downloadsPrefix());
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
 * Deletes what earlier versions kept in documents: a library of saved files with its index, and the records of
 * downloads. Nothing reads them, and nothing else would ever free that space. Best effort, once per launch.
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
 * iOS keeps the cookies a server sends with a file or a picture, and sends them back with the next one. The app wants
 * none, so they go at launch and each time it's left. Android's clients for files and pictures keep none. Best effort.
 */
export function deleteCookies(): void {
  if (Platform.OS !== 'ios') return;
  try {
    Networking.clearCookies(() => undefined);
  } catch {
    // The next time tries again.
  }
}

/**
 * Free space for a download, in bytes; undefined when unknown. On iOS it includes space the system would free for a
 * save like this. Only the legacy API counts that; `Paths.availableDiskSpace` leaves it out and would refuse saves that
 * fit.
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
  const rest = uri.slice(downloadsPrefix().length);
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
    const directory = downloadsFolder();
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
