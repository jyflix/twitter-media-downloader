/**
 * Web preview stand-in for app storage: the demo never writes real files. URIs use a mock scheme so
 * the library can tell "kept" from "removed" exactly like on a device.
 */
const removed = new Set<string>();
let counter = 0;

type MockDirectory = 'library' | 'temp';

export function libraryDirectory(): MockDirectory {
  return 'library';
}

export function tempDirectory(): MockDirectory {
  return 'temp';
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

export async function moveToLibrary(uri: string, _name: string): Promise<string> {
  const moved = uri.replace('mock://temp/', 'mock://library/');
  if (moved !== uri) removed.add(uri);
  return moved;
}

export function availableBytes(): number | undefined {
  return undefined;
}

export function clearTempDownloads(): void {}
