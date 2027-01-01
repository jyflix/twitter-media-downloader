/**
 * Saving to the phone's photo library (Photos on iOS, Gallery on Android).
 *
 * iOS: the app asks to add items only, never to see the library. Items land in Recents, because that access can't create
 * albums. Android: files go to Pictures/X Downloader, which needs no permission on Android 11 and later; older versions
 * ask for storage access.
 *
 * A save returns the new asset's id, so that on Android the downloads list can share the file later (`savedFileUri()`).
 */
import * as MediaLibrary from 'expo-media-library';
import { Linking, Platform } from 'react-native';

import { EngineError } from '@/engine';
import { mockSaveFailure } from '@/engine/mock-marks';

import { isMockEngine } from './client';

const ALBUM_NAME = 'X Downloader';
/** A file in the album, by its address, which spells the space either way. */
const IN_ALBUM = new RegExp(`/${ALBUM_NAME.replace(' ', '(?: |%20)')}/(?!\\.)[^/]+$`);

// iOS names what went wrong in Photos only by number: 3310 and 3311 are access refused, 3305 is no space.
const NO_ACCESS = /permission|not authori[sz]ed|denied|PHPhotosErrorDomain\D*331[01]\b/i;
const NO_SPACE = /no space|out of space|not enough (?:free )?(?:space|storage)|ENOSPC|disk full|PHPhotosErrorDomain\D*3305\b/i;

export type PhotosAccess = 'granted' | 'denied' | 'blocked' | 'undetermined';

export interface SaveOptions {
  /** The media URL the file came from. Mock builds read its marks (src/engine/mock-marks.ts). */
  sourceUrl?: string;
}

/** Whether the app may add to Photos (Gallery). `sourceUrl` counts in mock builds only, like in `SaveOptions`. */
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

/** Saves the file to Photos (Gallery); resolves the new asset's id, when it is known. */
export async function saveToPhotos(uri: string, options: SaveOptions = {}): Promise<string | undefined> {
  const scripted = isMockEngine ? mockSaveFailure(options.sourceUrl) : undefined;
  if (scripted) throw scripted;
  await ensureAccess();
  try {
    if (Platform.OS !== 'android') return (await MediaLibrary.Asset.create(uri)).id;
    // Into the X Downloader album when it exists; else the album is made with the file, its only asset.
    const album = await MediaLibrary.Album.get(ALBUM_NAME).catch(() => null);
    if (album) return (await MediaLibrary.Asset.create(uri, album)).id;
    const created = await MediaLibrary.Album.create(ALBUM_NAME, [uri]);
    const assets = await created.getAssets().catch(() => []);
    return assets.length === 1 ? assets[0]?.id : undefined;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (NO_ACCESS.test(message)) {
      throw new EngineError('permission_denied', 'Photos access is off', { detail: message, cause: error });
    }
    if (NO_SPACE.test(message)) {
      throw new EngineError('storage_full', 'Not enough storage', { detail: message, cause: error });
    }
    throw new EngineError('save_failed', "Couldn't save to Photos", { detail: message, cause: error });
  }
}

/**
 * A saved item's file in the Gallery, to share it again. Undefined when it is gone, and always on iOS: the app may only
 * add to Photos, and iOS can end an app that looks into Photos without having asked to.
 *
 * Android can give an asset's id to another file, if it ever has to index the phone's media anew. So the file also has to
 * be in the app's album, or if someone moved it, still have the name it was saved with: never a photo of someone's own.
 */
export async function savedFileUri(assetId: string, fileName: string): Promise<string | undefined> {
  if (Platform.OS === 'ios') return undefined;
  try {
    const uri = await new MediaLibrary.Asset(assetId).getUri();
    // Android adds a number to a name that is taken: "nasa_100 (1).mp4".
    const named = uri.slice(uri.lastIndexOf('/') + 1).startsWith(fileName.replace(/\.\w+$/, ''));
    return uri.startsWith('file:') && (named || IN_ALBUM.test(uri)) ? uri : undefined;
  } catch {
    return undefined;
  }
}

export function openAppSettings(): Promise<void> {
  return Linking.openSettings();
}
