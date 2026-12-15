/**
 * Web preview: there is no photo library, so saving "succeeds" after a short beat, except where a transfer mark
 * scripts a failure (DESIGN.md 8.12: 5007 access off, 5008 Photos refuses the file).
 */
import { mockSaveFailure } from '@/engine/mock';

import type { PhotosAccess, SaveOptions } from './saver';

export type { PhotosAccess, SaveOptions } from './saver';

export const ALBUM_NAME = 'Downloader';

/** How long a simulated save takes. */
const SAVE_MS = 450;

export async function getPhotosAccess(sourceUrl?: string): Promise<PhotosAccess> {
  return mockSaveFailure(sourceUrl)?.code === 'permission_denied' ? 'blocked' : 'granted';
}

export async function saveToPhotos(_uri: string, options: SaveOptions = {}): Promise<string | undefined> {
  const scripted = mockSaveFailure(options.sourceUrl);
  // Access is checked before anything is saved; a refused file fails once the save was tried.
  if (scripted?.code === 'permission_denied') throw scripted;
  await new Promise((resolve) => setTimeout(resolve, SAVE_MS));
  if (scripted) throw scripted;
  return undefined;
}

/** There is no photo library to read a file back from. */
export async function savedFileUri(_assetId: string): Promise<string | undefined> {
  return undefined;
}

export async function openAppSettings(): Promise<void> {}
