/**
 * Saving in the web preview: there is no photo library, so a save succeeds after a moment, except where a mark on the
 * demo URL scripts a failure (src/engine/mock-marks.ts).
 */
import { mockSaveFailure } from '@/engine/mock-marks';

import type { PhotosAccess, SaveOptions } from './saver';

export type { PhotosAccess, SaveOptions } from './saver';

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
