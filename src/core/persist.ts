/**
 * What the app keeps between launches, in AsyncStorage (localStorage on web): the links that the clipboard suggestion
 * doesn't offer again (./clipboard.ts), the History of what was saved (./history.ts), and that the tour was seen
 * (src/features/tour/store.ts). Downloads under way and settings are never stored.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

/** The keys in use. The prefix keeps them apart from those of libraries. */
export const STORAGE_KEYS = {
  clipboard: 'xvideo.clipboard',
  history: 'xvideo.history',
  tour: 'xvideo.tour',
} as const;

/** What earlier versions stored and nothing reads. Their files are deleted in ./files.ts. */
const LEGACY_KEYS = ['xvideo.settings', 'xvideo.library', 'xvideo.library.corrupt', 'xvideo.prefs', 'xvideo.saved'] as const;

/** Deletes LEGACY_KEYS. Best effort: a failure leaves them for the next launch. */
export async function removeLegacyKeys(): Promise<void> {
  try {
    await AsyncStorage.multiRemove([...LEGACY_KEYS]);
  } catch {
    // They hold nothing anyone can reach, so there's nothing to tell.
  }
}
