/**
 * Web preview stand-in for the library index storage: it stays in AsyncStorage (localStorage), and
 * unreadable data is kept under a second key before the library starts over. The preview's
 * `?mockHydrateMs` and `?mockLoadFail=library` act here (DESIGN.md 16.2).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PersistStorage } from 'zustand/middleware';

import { withStorageAids } from './dev-aids';
import { appStorage } from './persist';

export function createLibraryStorage<S>(onReset: () => void): PersistStorage<S> {
  const storage = appStorage<S>({
    onCorrupt: async (key, text) => {
      await AsyncStorage.setItem(`${key}.corrupt`, text);
      onReset();
    },
  });
  return withStorageAids(storage, 'library');
}
