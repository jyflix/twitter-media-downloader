/**
 * User settings (persisted). Defaults follow docs/PRODUCT.md: best quality, save to Photos, keep a
 * copy in the app library, clipboard suggestions and haptics on, follow the system appearance.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { QualityPreference } from '@/engine';

import { appStorage, STORAGE_KEYS } from './persist';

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
}

export const DEFAULT_SETTINGS: Settings = {
  quality: 'best',
  saveToPhotos: true,
  keepInLibrary: true,
  autoSaveOnShare: false,
  clipboardSuggestions: true,
  haptics: true,
  appearance: 'system',
  onboarded: false,
};

interface SettingsStore extends Settings {
  hydrated: boolean;
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  reset: () => void;
}

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      hydrated: false,
      set: (key, value) => set({ [key]: value } as Partial<Settings>),
      reset: () => set({ ...DEFAULT_SETTINGS, onboarded: true }),
    }),
    {
      name: STORAGE_KEYS.settings,
      storage: appStorage,
      version: 1,
      partialize: ({ hydrated: _hydrated, set: _set, reset: _reset, ...settings }) => settings,
      merge: (persisted, current) => ({ ...current, ...sanitize(persisted) }),
      onRehydrateStorage: () => () => {
        useSettings.setState({ hydrated: true });
      },
    },
  ),
);

/** Drops unknown keys and wrongly typed values from persisted data. */
function sanitize(value: unknown): Partial<Settings> {
  if (typeof value !== 'object' || value === null) return {};
  const input = value as Record<string, unknown>;
  const output: Partial<Settings> = {};
  for (const key of Object.keys(DEFAULT_SETTINGS) as Array<keyof Settings>) {
    const candidate = input[key];
    if (typeof candidate === typeof DEFAULT_SETTINGS[key]) (output as Record<string, unknown>)[key] = candidate;
  }
  if (output.quality && !['best', 'data_saver', 'ask'].includes(output.quality)) delete output.quality;
  if (output.appearance && !['system', 'light', 'dark'].includes(output.appearance)) delete output.appearance;
  return output;
}

/** Non-hook accessor for code outside React. */
export const getSettings = (): Settings => useSettings.getState();
