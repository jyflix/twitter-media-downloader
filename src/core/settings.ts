/**
 * User settings (persisted). Defaults follow docs/PRODUCT.md: best quality, save to Photos, keep a
 * copy in the app library, clipboard suggestions and haptics on, follow the system appearance.
 *
 * If the saved settings can't be read, or were saved by a newer version of the app, the app runs on
 * the defaults without saving over them (`loadFailed`); unreadable saved data just means the defaults.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { QualityPreference } from '@/engine';

import { withStorageAids } from './dev-aids';
import { appStorage, guardWrites, type LoadError, loadErrorOf, STORAGE_KEYS } from './persist';

export type AppearancePreference = 'system' | 'light' | 'dark';

export interface Settings {
  quality: QualityPreference;
  saveToPhotos: boolean;
  keepInLibrary: boolean;
  autoSaveOnShare: boolean;
  clipboardSuggestions: boolean;
  haptics: boolean;
  appearance: AppearancePreference;
  /** Set once the welcome flow has been seen. */
  onboarded: boolean;
  /** One-time lines and notices (DESIGN.md 6.17, 7.2), each set once it has been shown: they never show again. */
  shownSharePrivacyLine: boolean;
  shownPasteTip: boolean;
  shownAutoSaveNotice: boolean;
}

/**
 * The version of the saved settings' shape. Raise it only for a change `sanitize` can't absorb (a key that
 * changes meaning), and teach `migrate` the step from the version before.
 */
const VERSION = 1;

export const DEFAULT_SETTINGS: Settings = {
  quality: 'best',
  saveToPhotos: true,
  keepInLibrary: true,
  autoSaveOnShare: false,
  clipboardSuggestions: true,
  haptics: true,
  appearance: 'system',
  onboarded: false,
  shownSharePrivacyLine: false,
  shownPasteTip: false,
  shownAutoSaveNotice: false,
};

interface SettingsStore extends Settings {
  hydrated: boolean;
  /** The saved settings couldn't be read: defaults are in use and changes aren't saved until `retryLoad` works. */
  loadFailed: boolean;
  /** Why, while `loadFailed`: unreadable, or saved by a newer version of the app (8.9). Null otherwise. Not saved. */
  loadError: LoadError | null;
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  /** Back to the defaults. What was shown once (the welcome flow, the one-time lines) stays shown. */
  reset: () => void;
  /** Reads the saved settings again (after `loadFailed`). */
  retryLoad: () => Promise<void>;
}

// Settings saved by a newer version fail to load here: `loadFailed`, and nothing is saved over them.
// `withStorageAids` changes nothing outside the web preview (DESIGN.md 16.2, `?mockLoadFail=settings`).
const storage = guardWrites(withStorageAids(appStorage<Settings>(), 'settings'), VERSION);

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      hydrated: false,
      loadFailed: false,
      loadError: null,
      set: (key, value) => set({ [key]: value } as Partial<Settings>),
      reset: () =>
        set(({ shownSharePrivacyLine, shownPasteTip, shownAutoSaveNotice }) => ({
          ...DEFAULT_SETTINGS,
          onboarded: true,
          shownSharePrivacyLine,
          shownPasteTip,
          shownAutoSaveNotice,
        })),
      retryLoad: (): Promise<void> => useSettings.persist.rehydrate(),
    }),
    {
      name: STORAGE_KEYS.settings,
      storage,
      version: VERSION,
      partialize: ({
        hydrated: _hydrated,
        loadFailed: _loadFailed,
        loadError: _loadError,
        set: _set,
        reset: _reset,
        retryLoad: _retryLoad,
        ...settings
      }) => settings,
      // Settings saved by an older version go through `merge` like current ones, which keeps what is still valid; zustand
      // then saves them at this version. Without `migrate` it would drop them and save the defaults over them.
      migrate: (persisted) => persisted as Settings,
      merge: (persisted, current) => ({ ...current, ...sanitize(persisted) }),
      onRehydrateStorage: () => (state, error) => {
        const failed = error !== undefined || !state;
        // The read itself may have worked (a `migrate` step threw): what is saved must still not be saved over.
        if (failed) storage.block(STORAGE_KEYS.settings);
        // Either way the app opens: the splash screen waits for `hydrated`.
        useSettings.setState({ hydrated: true, loadFailed: failed, loadError: failed ? loadErrorOf(error) : null });
      },
    },
  ),
);

/** Drops unknown keys and wrongly typed values from persisted data. */
function sanitize(value: unknown): Partial<Settings> {
  if (typeof value !== 'object' || value === null) return {};
  const input = value as Record<string, unknown>;
  const output: Partial<Settings> = {};
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const candidate = input[key];
    if (typeof candidate === typeof DEFAULT_SETTINGS[key]) (output as Record<string, unknown>)[key] = candidate;
  }
  if (output.quality && !['best', 'data_saver', 'ask'].includes(output.quality)) delete output.quality;
  if (output.appearance && !['system', 'light', 'dark'].includes(output.appearance)) delete output.appearance;
  return output;
}

/** Non-hook accessor for code outside React. */
export const getSettings = (): Settings => useSettings.getState();
