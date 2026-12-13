/**
 * Saving into the system photo library (native).
 *
 * iOS: add-only access (never full library access); items land in Recents because add-only access
 * cannot create albums. Android: files go to Pictures/X Video through MediaStore, which needs no
 * permission on Android 11+; Android 10 and older ask for storage access.
 */
import * as MediaLibrary from 'expo-media-library';
import { Linking, Platform } from 'react-native';

import { EngineError } from '@/engine';
import { mockSaveFailure } from '@/engine/mock';

import { isMockEngine } from './client';

export const ALBUM_NAME = 'X Video';

export type PhotosAccess = 'granted' | 'denied' | 'blocked' | 'undetermined';

export interface SaveOptions {
  /** The media URL the file came from. Mock builds read its transfer marks (DESIGN.md 8.12). */
  sourceUrl?: string;
}

/** Access to add to Photos (Gallery). `sourceUrl`: in mock builds, a save of it marked "denied" reads as blocked. */
export async function getPhotosAccess(sourceUrl?: string): Promise<PhotosAccess> {
  if (isMockEngine && mockSaveFailure(sourceUrl)?.code === 'permission_denied') return 'blocked';
  try {
    const response = await MediaLibrary.getPermissionsAsync(true);
    if (response.granted) return 'granted';
    if (response.status === 'undetermined') return 'undetermined';
    return response.canAskAgain ? 'denied' : 'blocked';
  } catch {
    return 'undetermined';
  }
}

async function ensureAccess(): Promise<void> {
  const current = await MediaLibrary.getPermissionsAsync(true);
  if (current.granted) return;
  if (current.status !== 'undetermined' && !current.canAskAgain) {
    throw new EngineError('permission_denied', 'Photos access is off', { detail: 'blocked' });
  }
  const requested = await MediaLibrary.requestPermissionsAsync(true);
  if (!requested.granted) {
    throw new EngineError('permission_denied', 'Photos access is off', { detail: requested.canAskAgain ? 'denied' : 'blocked' });
  }
}

export async function saveToPhotos(uri: string, options: SaveOptions = {}): Promise<void> {
  const scripted = isMockEngine ? mockSaveFailure(options.sourceUrl) : undefined;
  if (scripted) throw scripted;
  await ensureAccess();
  try {
    if (Platform.OS === 'android') {
      await MediaLibrary.Album.create(ALBUM_NAME, [uri]);
    } else {
      await MediaLibrary.Asset.create(uri);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/permission|not authori[sz]ed|denied/i.test(message)) {
      throw new EngineError('permission_denied', 'Photos access is off', { detail: message, cause: error });
    }
    if (/space|ENOSPC|disk full|storage/i.test(message)) {
      throw new EngineError('storage_full', 'Not enough storage', { detail: message, cause: error });
    }
    throw new EngineError('save_failed', "Couldn't save to Photos", { detail: message, cause: error });
  }
}

export function openAppSettings(): Promise<void> {
  return Linking.openSettings();
}
