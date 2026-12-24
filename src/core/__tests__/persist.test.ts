import { describe, expect, it, vi } from 'vitest';

const multiRemove = vi.hoisted(() => vi.fn<(keys: string[]) => Promise<void>>());
vi.mock('@react-native-async-storage/async-storage', () => ({ default: { multiRemove } }));

const { removeLegacyKeys } = await import('@/core/persist');

describe('removeLegacyKeys', () => {
  it("deletes what earlier versions saved that this one doesn't read: the settings, the web Library's index, the list", async () => {
    multiRemove.mockResolvedValueOnce(undefined);
    await removeLegacyKeys();
    expect(multiRemove).toHaveBeenLastCalledWith([
      'xvideo.settings',
      'xvideo.library',
      'xvideo.library.corrupt',
      'xvideo.prefs',
      'xvideo.saved',
    ]);
  });

  it('leaves them for the next launch when the storage fails', async () => {
    multiRemove.mockRejectedValueOnce(new Error('database is locked (code 5 SQLITE_BUSY)'));
    await expect(removeLegacyKeys()).resolves.toBeUndefined();
  });
});
