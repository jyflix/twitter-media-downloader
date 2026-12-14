import { beforeEach, describe, expect, it, vi } from 'vitest';

/** AsyncStorage in memory, shared with the store under test. */
const memory = vi.hoisted(() => new Map<string, string>());
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => memory.get(key) ?? null,
    setItem: async (key: string, value: string) => void memory.set(key, value),
    removeItem: async (key: string) => void memory.delete(key),
    multiRemove: async (keys: string[]) => {
      for (const key of keys) memory.delete(key);
    },
  },
}));

/** A fresh store, as at launch, once it has read what is saved. */
async function launch() {
  vi.resetModules();
  const prefs = await import('@/core/prefs');
  await vi.waitFor(() => expect(prefs.usePrefs.getState().hydrated).toBe(true));
  return prefs;
}

const saved = () => JSON.parse(memory.get('xvideo.prefs') ?? 'null');

describe('prefs', () => {
  beforeEach(() => memory.clear());

  it('starts with the how-to not seen', async () => {
    const { usePrefs } = await launch();
    expect(usePrefs.getState().helpSeen).toBe(false);
  });

  it('remembers that the how-to was opened, across launches', async () => {
    const first = await launch();
    first.markHelpSeen();
    await vi.waitFor(() => expect(saved()).toEqual({ state: { helpSeen: true }, version: 1 }));
    const second = await launch();
    expect(second.usePrefs.getState().helpSeen).toBe(true);
  });

  it('leaves prefs saved by a newer version alone, and runs on the defaults', async () => {
    memory.set('xvideo.prefs', JSON.stringify({ state: { helpSeen: true, somethingNew: 1 }, version: 2 }));
    const { usePrefs, markHelpSeen } = await launch();
    expect(usePrefs.getState().helpSeen).toBe(false);
    markHelpSeen();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(saved()).toEqual({ state: { helpSeen: true, somethingNew: 1 }, version: 2 });
  });

  it('starts over from text that is no saved state', async () => {
    memory.set('xvideo.prefs', '{"state":');
    const { usePrefs } = await launch();
    expect(usePrefs.getState().helpSeen).toBe(false);
  });
});

describe('mergePrefs', () => {
  it('takes what is saved, dropping wrongly typed values', async () => {
    const { mergePrefs } = await import('@/core/prefs');
    expect(mergePrefs({ helpSeen: false }, { helpSeen: true })).toEqual({ helpSeen: true });
    expect(mergePrefs({ helpSeen: false }, { helpSeen: 'yes' })).toEqual({ helpSeen: false });
    expect(mergePrefs({ helpSeen: false }, null)).toEqual({ helpSeen: false });
  });

  it('keeps a fact set before the read finished: these facts only ever turn on', async () => {
    const { mergePrefs } = await import('@/core/prefs');
    expect(mergePrefs({ helpSeen: true }, { helpSeen: false })).toEqual({ helpSeen: true });
  });
});
