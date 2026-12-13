/**
 * Web preview stand-in for the library index storage: it stays in AsyncStorage (localStorage), and
 * unreadable data is kept under a second key before the library starts over.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PersistStorage } from 'zustand/middleware';

import { appStorage } from './persist';

export function createLibraryStorage<S>(onReset: () => void): PersistStorage<S> {
  return appStorage<S>({
    onCorrupt: async (key, text) => {
      await AsyncStorage.setItem(`${key}.corrupt`, text);
      onReset();
    },
  });
}
