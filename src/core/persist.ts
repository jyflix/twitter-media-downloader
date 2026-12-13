/**
 * Persistence for zustand stores. AsyncStorage on native, localStorage on web (via AsyncStorage's
 * web implementation). Every store is versioned so its shape can migrate safely.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage } from 'zustand/middleware';

export const appStorage = createJSONStorage(() => AsyncStorage);

/** Storage keys, namespaced so other libraries can't collide with them. */
export const STORAGE_KEYS = {
  settings: 'xvideo.settings',
  library: 'xvideo.library',
  clipboard: 'xvideo.clipboard',
} as const;
