/**
 * App-private file storage (native). Downloads happen in caches/downloads, one folder per attempt, which the OS may
 * purge. A finished file stays in its folder only while its save can still be shared, retried or saved (DESIGN.md
 * 9.7): the download manager keeps its job records in documents/transfers.json and deletes, at startup, the
 * download folders no record refers to.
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
 * (xvideo-library.json, with its temporary and backup files). Nothing reads them any more, and nothing else would
 * ever free that space. Best effort, once per launch.
 */
export function removeLegacyLibrary(): void {
  const entries = [
    new Directory(Paths.document, 'library'),
    new File(Paths.document, 'xvideo-library.json'),
    new File(Paths.document, 'xvideo-library.json.tmp'),
    new File(Paths.document, 'xvideo-library.corrupt.json'),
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

/** The URI `tempDownloadUri(folder, name)` gives, without creating the folder: for files that may be gone. */
export function tempFileUri(folder: string, name: string): string {
  return new File(Paths.cache, 'downloads', folder, name).uri;
}

/** The download folder a temporary file is in (`<job>-<attempt>`), or undefined for other files. */
export function tempFolderOf(uri: string | undefined): string | undefined {
  if (!uri || !isTempFile(uri)) return undefined;
  const rest = uri.slice(withSlash(new Directory(Paths.cache, 'downloads').uri).length);
  const folder = rest.slice(0, rest.indexOf('/'));
  return folder ? decodeURIComponent(folder) : undefined;
}

/** The names of the download folders on disk. */
export function tempFolders(): string[] {
  try {
    const directory = new Directory(Paths.cache, 'downloads');
    if (!directory.exists) return [];
    return directory
      .list()
      .filter((entry): entry is Directory => entry instanceof Directory)
      .map((entry) => entry.name);
  } catch {
    return [];
  }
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

const RECORDS = 'transfers.json';
const RECORDS_TEMP = 'transfers.json.tmp';

/**
 * The saved job records, or undefined when there are none or they can't be read. A save that stopped after
 * deleting the old records left only the complete temporary file, which takes their place first.
 */
export function readTransferRecords(): string | undefined {
  try {
    recoverTransferRecords();
    const records = new File(Paths.document, RECORDS);
    return records.exists ? records.textSync() : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Saves the job records without ever leaving half a file: the text goes to a temporary file, which then replaces
 * the records. Throws when the save fails; the records on disk are then the previous ones.
 */
export function writeTransferRecords(text: string): void {
  recoverTransferRecords();
  new File(Paths.document, RECORDS_TEMP).writeSync(text);
  const records = new File(Paths.document, RECORDS);
  try {
    new File(Paths.document, RECORDS_TEMP).moveSync(records, { overwrite: true });
  } catch (error) {
    // A platform that won't overwrite: delete the old records first. The temporary file is complete by now.
    if (!records.exists) throw error;
    records.delete();
    new File(Paths.document, RECORDS_TEMP).moveSync(new File(Paths.document, RECORDS));
  }
}

function recoverTransferRecords(): void {
  const records = new File(Paths.document, RECORDS);
  const temp = new File(Paths.document, RECORDS_TEMP);
  if (!records.exists && temp.exists) temp.moveSync(records);
}
