/**
 * The few things X Video remembers about the person's use of it, persisted in AsyncStorage (localStorage on web).
 * Today one fact: `helpSeen`, set once the how-to sheet (/share-help) has been opened, which quiets the Save
 * header's help cue (DESIGN.md 6.30).
 *
 * Built like every store on src/core/persist.ts: versioned, never written before a successful read (`guardWrites`),
 * and left alone when a newer version of the app saved it. A load that fails just means the defaults.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { appStorage, guardWrites } from './persist';

export interface Prefs {
  /** The how-to sheet has been opened at least once. */
  readonly helpSeen: boolean;
}

export const PREFS_KEY = 'xvideo.prefs';

/** The saved shape's version. Raise it only for a change `mergePrefs` can't absorb. */
const VERSION = 1;

export const DEFAULT_PREFS: Prefs = { helpSeen: false };

interface PrefsStore extends Prefs {
  /** The saved prefs were read (or failed to be): `helpSeen` is final. Not saved. */
  readonly hydrated: boolean;
  markHelpSeen(): void;
}

const storage = guardWrites(appStorage<Prefs>(), VERSION);

export const usePrefs = create<PrefsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_PREFS,
      hydrated: false,
      markHelpSeen: () => set({ helpSeen: true }),
    }),
    {
      name: PREFS_KEY,
      storage,
      version: VERSION,
      partialize: ({ helpSeen }) => ({ helpSeen }),
      migrate: (persisted) => persisted as Prefs,
      merge: (persisted, current) => ({ ...current, ...mergePrefs(current, persisted) }),
      onRehydrateStorage: () => (state, error) => {
        if (error !== undefined || !state) storage.block(PREFS_KEY);
        usePrefs.setState({ hydrated: true });
        // Opened before the read finished: that save was held back by `guardWrites`, so make it now.
        if (state?.helpSeen) usePrefs.getState().markHelpSeen();
      },
    },
  ),
);

/**
 * The prefs after a read: what is saved, with wrongly typed values dropped. A fact set before the read finished (the
 * sheet opened at once) stays set: these facts only ever turn on.
 */
export function mergePrefs(current: Prefs, persisted: unknown): Prefs {
  const saved = typeof persisted === 'object' && persisted !== null ? (persisted as Record<string, unknown>) : {};
  const helpSeen = typeof saved.helpSeen === 'boolean' ? saved.helpSeen : DEFAULT_PREFS.helpSeen;
  return { helpSeen: current.helpSeen || helpSeen };
}

/** Marks the how-to as opened. Outside React: the help button and the error card's How to save from X call it. */
export function markHelpSeen(): void {
  if (!usePrefs.getState().helpSeen) usePrefs.getState().markHelpSeen();
}
