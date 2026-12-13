/** Web preview: saving always "succeeds" instantly (there is no photo library). */
import type { PhotosAccess } from './saver';

export type { PhotosAccess } from './saver';

export const ALBUM_NAME = 'X Video';

export async function getPhotosAccess(): Promise<PhotosAccess> {
  return 'granted';
}

export async function saveToPhotos(_uri: string): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 450));
}

export async function openAppSettings(): Promise<void> {}
