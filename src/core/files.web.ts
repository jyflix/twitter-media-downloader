/**
 * Web preview stand-in for app storage: the demo never writes real files. URIs use a mock scheme so
 * the library can tell "kept" from "removed" exactly like on a device.
 */
const removed = new Set<string>();
/** Library copies handed out in this session, so "Clear library files" can remove them all. */
const kept = new Set<string>();
let counter = 0;

type MockDirectory = 'library' | 'temp';

export function libraryDirectory(): MockDirectory {
  return 'library';
}

export function tempDirectory(): MockDirectory {
  return 'temp';
}

export function tempDownloadUri(folder: string, name: string): string {
  return `mock://temp/${encodeURIComponent(folder)}/${encodeURIComponent(name)}`;
}

export function isTempFile(uri: string): boolean {
  return uri.startsWith('mock://temp/');
}

export function uniqueFile(directory: MockDirectory, name: string): { uri: string } {
  counter += 1;
  return { uri: `mock://${directory}/${counter}/${encodeURIComponent(name)}` };
}

export function fileExists(uri: string | undefined): boolean {
  return !!uri && uri.startsWith('mock://') && !removed.has(uri);
}

export function fileSize(_uri: string | undefined): number | undefined {
  return undefined;
}

export function deleteFile(uri: string | undefined): void {
  if (uri) removed.add(uri);
}

export function moveToLibrary(uri: string, _name: string): string {
  const moved = uri.replace('mock://temp/', 'mock://library/');
  if (moved !== uri) removed.add(uri);
  kept.add(moved);
  return moved;
}

/** Mock URIs don't depend on where the app is installed. */
export function rebaseLibraryUris<T extends { fileUri?: string }>(items: T[]): T[] {
  return items;
}

export function clearLibraryFiles(): void {
  for (const uri of kept) removed.add(uri);
}

/** Plenty of room: the preview never runs out of space. */
export async function availableBytes(): Promise<number | undefined> {
  return 64 * 1024 ** 3;
}

export function tempFileUri(folder: string, name: string): string {
  return tempDownloadUri(folder, name);
}

export function libraryFileUri(name: string): string {
  return `mock://library/${encodeURIComponent(name)}`;
}

/** The download folder of a mock temporary file. */
export function tempFolderOf(uri: string | undefined): string | undefined {
  const folder = uri?.startsWith('mock://temp/') ? uri.slice('mock://temp/'.length).split('/')[0] : undefined;
  return folder ? decodeURIComponent(folder) : undefined;
}

/** The preview keeps no download folders. */
export function tempFolders(): string[] {
  return [];
}

export function deleteTempFolder(_folder: string): void {}

/** The job records of this page load: a reload starts the preview over, like a fresh install. */
let records: string | undefined;

export function readTransferRecords(): string | undefined {
  return records;
}

export function writeTransferRecords(text: string): void {
  records = text;
}
