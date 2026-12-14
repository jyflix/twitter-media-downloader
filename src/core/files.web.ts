/**
 * Web preview stand-in for app storage: the demo never writes real files. URIs use a mock scheme, so a deleted
 * file is gone exactly like on a device.
 */
const removed = new Set<string>();

export function tempDownloadUri(folder: string, name: string): string {
  return `mock://temp/${encodeURIComponent(folder)}/${encodeURIComponent(name)}`;
}

export function isTempFile(uri: string): boolean {
  return uri.startsWith('mock://temp/');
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

/** The preview never had a Library. */
export function removeLegacyLibrary(): void {}

/** Plenty of room: the preview never runs out of space. */
export async function availableBytes(): Promise<number | undefined> {
  return 64 * 1024 ** 3;
}

export function tempFileUri(folder: string, name: string): string {
  return tempDownloadUri(folder, name);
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
