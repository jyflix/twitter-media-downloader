import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Settings } from '@/core/settings';

const stored = new Map<string, string>();
let failReads = false;
const asyncStorage = {
  getItem: vi.fn(async (key: string) => {
    if (failReads) throw new Error('database is locked (code 5 SQLITE_BUSY)');
    return stored.get(key) ?? null;
  }),
  setItem: vi.fn(async (key: string, value: string) => void stored.set(key, value)),
  removeItem: vi.fn(async (key: string) => void stored.delete(key)),
};
vi.mock('@react-native-async-storage/async-storage', () => ({ default: asyncStorage }));

// Loaded once up front (its own store's first save happens now, before any test).
const { DEFAULT_SETTINGS } = await import('@/core/settings');
const KEY = 'xvideo.settings';

/** A cold start of the app: a fresh settings store that loads what was saved. */
async function launch() {
  vi.resetModules();
  const settings = await import('@/core/settings');
  await vi.waitFor(() => expect(settings.useSettings.getState().hydrated).toBe(true));
  return settings;
}

/** Lets pending saves run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const savedState = () => (JSON.parse(stored.get(KEY) ?? 'null') as { state: Settings } | null)?.state;

beforeEach(() => {
  stored.clear();
  failReads = false;
  asyncStorage.setItem.mockClear();
});

describe('settings that fail to load', () => {
  it('fall back to the defaults without saving over the saved ones, until Retry loads them', async () => {
    const original = JSON.stringify({ state: { ...DEFAULT_SETTINGS, quality: 'data_saver', onboarded: true }, version: 1 });
    stored.set(KEY, original);
    failReads = true;
    const { useSettings } = await launch();
    expect(useSettings.getState()).toMatchObject({ ...DEFAULT_SETTINGS, hydrated: true, loadFailed: true, loadError: 'unreadable' });

    useSettings.getState().set('haptics', false);
    useSettings.getState().reset();
    await settle();
    expect(asyncStorage.setItem).not.toHaveBeenCalled();
    expect(stored.get(KEY)).toBe(original);

    // Still unreadable.
    await useSettings.getState().retryLoad();
    expect(useSettings.getState()).toMatchObject({ loadFailed: true, loadError: 'unreadable' });

    failReads = false;
    await useSettings.getState().retryLoad();
    expect(useSettings.getState()).toMatchObject({ quality: 'data_saver', onboarded: true, loadFailed: false, loadError: null });
    useSettings.getState().set('haptics', false);
    await vi.waitFor(() => expect(savedState()).toMatchObject({ quality: 'data_saver', onboarded: true, haptics: false }));
  });
});

describe('settings saved by a newer version of the app', () => {
  it('are left as they are: the defaults are used and nothing is saved over them, even after Retry', async () => {
    const newer = JSON.stringify({ state: { ...DEFAULT_SETTINGS, quality: 'data_saver', onboarded: true, captions: 'on' }, version: 2 });
    stored.set(KEY, newer);
    const { useSettings } = await launch();
    expect(useSettings.getState()).toMatchObject({ ...DEFAULT_SETTINGS, hydrated: true, loadFailed: true, loadError: 'newer' });

    useSettings.getState().set('haptics', false);
    useSettings.getState().reset();
    await useSettings.getState().retryLoad();
    await settle();
    expect(useSettings.getState()).toMatchObject({ hydrated: true, loadFailed: true, loadError: 'newer' });
    expect(asyncStorage.setItem).not.toHaveBeenCalled();
    expect(stored.get(KEY)).toBe(newer);
  });
});

describe('settings saved by an older version of the app', () => {
  it('keep what is still valid, and are saved again at the current version', async () => {
    const older = { quality: 'data_saver', onboarded: true, appearance: 'sepia', theme: 'dark' };
    stored.set(KEY, JSON.stringify({ state: older, version: 0 }));
    const { useSettings } = await launch();
    const expected = { ...DEFAULT_SETTINGS, quality: 'data_saver', onboarded: true };
    expect(useSettings.getState()).toMatchObject({ ...expected, hydrated: true, loadFailed: false, loadError: null });
    await vi.waitFor(() => expect(JSON.parse(stored.get(KEY) ?? 'null')).toEqual({ state: expected, version: 1 }));
  });
});

describe('settings whose load fails after they were read', () => {
  it('are not saved over either (a migration step that throws)', async () => {
    const { useSettings } = await launch();
    // The launch saves the defaults first; the older settings must land after that save.
    await vi.waitFor(() => expect(savedState()).toEqual(DEFAULT_SETTINGS));
    const older = JSON.stringify({ state: { ...DEFAULT_SETTINGS, quality: 'data_saver' }, version: 0 });
    stored.set(KEY, older);
    useSettings.persist.setOptions({
      migrate: () => {
        throw new Error('unknown shape');
      },
    });
    await useSettings.getState().retryLoad();
    expect(useSettings.getState()).toMatchObject({ hydrated: true, loadFailed: true, loadError: 'unreadable' });

    useSettings.getState().set('haptics', false);
    await settle();
    expect(stored.get(KEY)).toBe(older);
  });
});

describe('unreadable saved settings', () => {
  it('mean the defaults, which are then saved normally', async () => {
    stored.set(KEY, '{"state":{"quality":"data_sa');
    const { useSettings } = await launch();
    expect(useSettings.getState()).toMatchObject({ ...DEFAULT_SETTINGS, hydrated: true, loadFailed: false, loadError: null });

    useSettings.getState().set('quality', 'data_saver');
    await vi.waitFor(() => expect(savedState()).toEqual({ ...DEFAULT_SETTINGS, quality: 'data_saver' }));
  });
});

describe('saved settings', () => {
  it('hold only the settings, not the loading flags', async () => {
    const { useSettings } = await launch();
    useSettings.getState().set('appearance', 'dark');
    await vi.waitFor(() => expect(savedState()?.appearance).toBe('dark'));
    expect(Object.keys(savedState() ?? {}).sort()).toEqual(Object.keys(DEFAULT_SETTINGS).sort());
  });
});

describe('the one-time flags (DESIGN.md 14.5)', () => {
  it('start unset', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ shownSharePrivacyLine: false, shownPasteTip: false, shownAutoSaveNotice: false });
  });

  it('are saved, so what was shown once never shows again', async () => {
    let { useSettings } = await launch();
    useSettings.getState().set('shownPasteTip', true);
    useSettings.getState().set('shownAutoSaveNotice', true);
    await vi.waitFor(() => expect(savedState()).toMatchObject({ shownPasteTip: true, shownAutoSaveNotice: true }));

    ({ useSettings } = await launch());
    expect(useSettings.getState()).toMatchObject({ shownSharePrivacyLine: false, shownPasteTip: true, shownAutoSaveNotice: true });
  });

  it('survive a reset to the defaults, like onboarded', async () => {
    const { useSettings } = await launch();
    useSettings.getState().set('quality', 'data_saver');
    useSettings.getState().set('shownSharePrivacyLine', true);
    useSettings.getState().set('shownPasteTip', true);
    useSettings.getState().set('shownAutoSaveNotice', true);

    useSettings.getState().reset();
    const expected = { ...DEFAULT_SETTINGS, onboarded: true, shownSharePrivacyLine: true, shownPasteTip: true, shownAutoSaveNotice: true };
    expect(useSettings.getState()).toMatchObject(expected);
    await vi.waitFor(() => expect(savedState()).toEqual(expected));
  });

  it('are dropped when saved with the wrong type', async () => {
    stored.set(KEY, JSON.stringify({ state: { ...DEFAULT_SETTINGS, shownPasteTip: 'yes', shownAutoSaveNotice: true }, version: 1 }));
    const { useSettings } = await launch();
    expect(useSettings.getState()).toMatchObject({ shownPasteTip: false, shownAutoSaveNotice: true });
  });
});
